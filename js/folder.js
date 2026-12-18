/* Remembered riff folder (File System Access API).
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- remembered riff folder ---------- */
const canDir = !!window.showDirectoryPicker;
function idb() {
  return (
    idb.p ||
    (idb.p = new Promise((ok, no) => {
      const r = indexedDB.open('riffArranger', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => {
        const d = r.result;
        d.onclose = d.onversionchange = () => {
          idb.p = null;
          try {
            d.close();
          } catch (e) {}
        };
        ok(d);
      };
      r.onerror = () => {
        idb.p = null;
        no(r.error);
      };
    }))
  );
} // one connection, kept open (opening it for every read cost a few ms each on phones)
async function idbKeys(pre) {
  const d = await idb();
  return new Promise((ok, no) => {
    const r = d
      .transaction('kv', 'readonly')
      .objectStore('kv')
      .getAllKeys(IDBKeyRange.bound(pre, pre + '\uffff'));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function kv(key, val) {
  const d = await idb();
  return new Promise((ok, no) => {
    const tx = d.transaction('kv', val === undefined ? 'readonly' : 'readwrite'),
      st = tx.objectStore('kv');
    const r = val === undefined ? st.get(key) : st.put(val, key);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function walk(dir, out = [], depth = 0) {
  for await (const h of dir.values()) {
    if (h.kind === 'file' && /\.(wav|mp3|flac|ogg|aif|aiff|m4a)$/i.test(h.name)) out.push(await h.getFile());
    else if (h.kind === 'directory' && depth < 3) await walk(h, out, depth + 1);
  }
  return out;
}
let dirH = null;
async function loadDir(h) {
  try {
    if (
      (await h.queryPermission({ mode: 'read' })) !== 'granted' &&
      (await h.requestPermission({ mode: 'read' })) !== 'granted'
    ) {
      toast('Folder access was not allowed');
      return;
    }
    dirH = h;
    $('#dirName').textContent = h.name;
    gdShow();
    await addFiles(await walk(h));
  } catch (e) {
    toast('Could not read that folder');
  }
}
async function startFolder() {
  if (!canDir) return;

  try {
    const h = await kv('dir');
    if (h) {
      dirH = h;
      $('#dirName').textContent = h.name;
      if ((await h.queryPermission({ mode: 'read' })) === 'granted') await addFiles(await walk(h));
      else $('#binNote').textContent = 'Press "Reload ' + h.name + '" to load your riffs again.';
    }
  } catch (e) {}
}
$('#openDir').onclick = async e => {
  try {
    if (dirH && !e.shiftKey) {
      await loadDir(dirH);
      return;
    }
    const h = await showDirectoryPicker({ id: 'riffs', mode: 'read' });
    await kv('dir', h);
    await loadDir(h);
  } catch (err) {
    if (err?.name !== 'AbortError') toast('Could not open that folder');
  }
};
$('#openDir').addEventListener('contextmenu', e => {
  e.preventDefault();
  openCtx(e.clientX, e.clientY, [
    [
      'Choose a different folder',
      '',
      async () => {
        try {
          const h = await showDirectoryPicker({ id: 'riffs', mode: 'read' });
          await kv('dir', h);
          await loadDir(h);
        } catch (err) {}
      }
    ]
  ]);
});
