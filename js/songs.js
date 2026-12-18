/* Songs list and folders, share codes.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- band songs (shared) ---------- */
let me = null,
  loadedId = null,
  delArm = null;
const ago = t => {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1
    ? 'just now'
    : m < 60
      ? m + ' min ago'
      : m < 1440
        ? Math.round(m / 60) + ' h ago'
        : Math.round(m / 1440) + ' d ago';
};
function songMetadata(d) {
  return Object.fromEntries(['st', 'ex', 'seed'].filter(k => d && k in d).map(k => [k, d[k]]));
}
function clean(d) {
  const num = (v, lo, hi, df) => {
    v = +v;
    return v >= lo && v <= hi ? v : df;
  };
  const cb = b => {
    const o = {
      key: String(b?.key || ''),
      reps: Math.round(num(b?.reps, 1 / 256, 64, 1) * 1e4) / 1e4,
      locked: !!b?.locked
    };
    const of = num(b?.off, 0, 4096, 0);
    if (of) o.off = of;
    const cl = num(b?.cl, 0, 4096, 0);
    if (cl) o.cl = cl;
    const ph = num(b?.ph, 0, 4096, 0);
    if (ph) o.ph = ph;
    const sr = num(b?.src, 20, 400, 0);
    if (sr) o.src = sr;
    if (b?.muted) o.muted = true;
    const bp = num(b?.bpm, 20, 400, 0);
    if (bp) o.bpm = bp;
    if (b?.sec) o.sec = String(b.sec).slice(0, 40);
    if (b?.note) o.note = String(b.note).slice(0, 2000);
    if (b?.sn && o.sec) o.sn = String(b.sn).slice(0, 2000);
    if (Array.isArray(b?.sx)) {
      const sx = b.sx
        .filter(x => x && x.sec)
        .slice(0, 32)
        .map(x => {
          const q = { sec: String(x.sec).slice(0, 40) };
          if (x.sn) q.sn = String(x.sn).slice(0, 2000);
          const so = num(x.so, -4096, 4096, 0);
          if (so) q.so = so;
          const sl = num(x.sl, 0, 4096, 0);
          if (sl) q.sl = sl;
          return q;
        });
      if (sx.length) o.sx = sx;
    }
    const gp = num(b?.gap, 0, 4096, 0);
    if (gp) o.gap = gp;
    return o;
  };
  return {
    name: String(d?.name || 'Untitled'),
    by: d?.by ? String(d.by) : null,
    at: +d?.at || 0,
    ...songMetadata(d),
    ...(d?.fd ? { fd: String(d.fd).slice(0, 40) } : {}),
    notes: String(d?.notes || '').slice(0, 5000),
    blocks: (Array.isArray(d?.blocks) ? d.blocks : []).map(cb).filter(b => b.key),
    riffs: (Array.isArray(d?.riffs) ? d.riffs : [])
      .map(r => ({
        key: String(r?.key || ''),
        file: String(r?.file || r?.key || ''),
        label: String(r?.label || r?.key || ''),
        num: r?.num == null ? null : +r.num,
        bpm: num(r?.bpm, 20, 400, 120),
        bars: Math.round(num(r?.bars, 1 / 16, 256, 1) * 1e4) / 1e4,
        note: String(r?.note || '').slice(0, 2000),
        ...(Array.isArray(r?.tmap)
          ? {
              tmap: r.tmap
                .filter(Array.isArray)
                .slice(0, 256)
                .map(a => [num(a[0], 0, 1e5, 0), num(a[1], 20, 400, 120)])
            }
          : {}),
        ...(Array.isArray(r?.rec?.b)
          ? {
              rec: {
                b: r.rec.b
                  .slice(0, 256)
                  .map(cb)
                  .filter(b => b.key)
              }
            }
          : {})
      }))
      .filter(r => r.key)
  };
}
/* folders: each song has fd (folder name); songs saved before folders existed belong to Nic */
const FOLDERS = ['Nic', 'Matt', 'Jack', 'Dane'];
const fdOf = s => s?.fd || 'Nic';
const folders = () => {
  const a = [...FOLDERS];
  for (const id in songs) {
    const f = fdOf(songs[id]);
    if (!a.includes(f)) a.push(f);
  }
  return a;
};
const curFolder = () => (folders().includes(opt.songFolder) ? opt.songFolder : 'Nic');
function moveSong(id, f) {
  const s = songs[id];
  if (!s || fdOf(s) === f) return;
  s.fd = f;
  save();
  renderSongs();
  toast('Moved "' + s.name + '" to ' + f);
}
function listSongs() {
  const a = [];
  for (const id in songs) a.push({ id, s: songs[id] });
  return a.sort((x, y) => (y.s.at || 0) - (x.s.at || 0));
}
function payload(name) {
  const keys = [...new Set(blocks.map(b => b.key))];
  for (let i = 0; i < keys.length; i++)
    for (const x of riffs.get(keys[i])?.rec?.b || [])
      if (riffs.has(x.key) && !keys.includes(x.key)) keys.push(x.key);
  return {
    name,
    by: me,
    at: Date.now(),
    fd: curFolder(),
    notes: songNotes,
    blocks: blocks.map(bdata),
    riffs: keys.map(k => {
      const r = riffs.get(k);
      return {
        key: r.key,
        file: r.file,
        label: r.label,
        num: r.num,
        bpm: r.bpm,
        bars: r.bars,
        ...(r.tmap ? { tmap: r.tmap } : {}),
        ...(r.rec ? { rec: r.rec } : {})
      };
    })
  };
}
// a saved song's whole timeline as one waveform, each riff in its tempo colour (for the song list rows), kept per song
function songWave(id, s) {
  const bs = s.blocks.filter(b => riffs.has(b.key)).map((b, i) => ({ ...b, id: -1 - i })),
    sig = (s.at || 0) + '|' + bs.length + '|' + bs.filter(b => peaks(riffs.get(b.key))).length,
    c = (songWave.c ||= new Map()),
    o = c.get(id);
  if (o && o[0] === sig) return o[1];
  const sv = blocks,
    N = 200;
  let h = '';
  blocks = bs;
  try {
    const { L, end } = layout();
    if (end > 0) {
      const P = new Map();
      bs.forEach((b, i) => {
        const r = riffs.get(b.key),
          pk = peaks(r),
          c = col(eb(b)),
          x0 = Math.floor((L[i].t / end) * N),
          x1 = Math.max(x0 + 1, Math.ceil(((L[i].t + L[i].len) / end) * N)),
          D = r.buf?.duration || r.dur || rlen(r) || 1,
          CL = clen(b),
          RB = per(b),
          o0 = boff(b),
          ph = cph(b);
        let d = P.get(c) || '';
        for (let x = x0; x < Math.min(N, x1); x++) {
          const t = Math.min(L[i].len, Math.max(0, ((x + 0.5) / N) * end - L[i].t)),
            p = bBeat(b, t),
            q = (o0 + ((ph + p) % CL)) % RB,
            v = pk
              ? pk[Math.max(0, Math.min(pk.length - 1, Math.floor((osec(b, q) / D) * pk.length)))]
              : 0.08,
            hh = Math.max(0.5, (b.muted ? 0.3 : 1) * v * 9);
          d += `M${x + 0.5} ${(10 - hh).toFixed(1)}v${(2 * hh).toFixed(1)}`;
        }
        P.set(c, d);
      });
      h = `<svg viewBox="0 0 ${N} 20" preserveAspectRatio="none" aria-hidden="true">${[...P].map(([c, d]) => `<path d="${d}" style="stroke:${c}"/>`).join('')}</svg>`;
    }
  } catch (e) {
    h = '';
  } finally {
    blocks = sv;
  }
  c.set(id, [sig, h]);
  return h;
}
function renderSongs() {
  const list = listSongs(),
    cur = loadedId && songs[loadedId];
  tlH();
  if (!songShow.r) {
    $('#songBody').hidden = !opt.songsOpen;
    $('#songBar').hidden = !opt.songsOpen;
  }
  $('#songTog').setAttribute('aria-expanded', !!opt.songsOpen);
  $('#songCount').textContent = list.length ? `${list.length}${cur ? ' · ' + cur.name : ''}` : '';
  $('#songTog').title = cur ? 'Song: ' + cur.name + '. Click for your saved songs' : 'Your saved songs';
  $('#songNote').textContent =
    (SH_URL
      ? 'Songs, likes and playlists are shared with everyone who uses this site. '
      : 'Songs save on this computer. ') +
    'Right-click (or long-press) a song to share, rename, move, duplicate or delete it, or drag it onto a folder.';
  const cf = curFolder(),
    inF = list.filter(x => fdOf(x.s) === cf);
  $('#songFolders').innerHTML = folders()
    .map(f => {
      const n = list.filter(x => fdOf(x.s) === f).length;
      return `<button class="sfd${f === cf ? ' on' : ''}" data-fd="${esc(f)}" title="Songs in ${esc(f)}'s folder. Drop a song here to move it">${esc(f)}${n ? ` <span>${n}</span>` : ''}</button>`;
    })
    .join('');
  $('#songList').innerHTML = inF.length
    ? inF
        .map(
          ({ id, s }) =>
            `<button class="srow song wv${id === loadedId ? ' cur' : ''}" draggable="true" data-load="${esc(id)}">${songWave(id, s)}<b>${esc(s.name)}</b><span>${s.blocks.length} riff${s.blocks.length === 1 ? '' : 's'}${s.at ? ' · ' + ago(s.at) : ''}</span></button>`
        )
        .join('')
    : `<p class="small">${list.length ? 'No songs in ' + esc(cf) + "'s folder yet. Songs you save now go here." : 'No songs saved yet. Build an arrangement and press Save.'}</p>`;
}
function saveSong(named) {
  if (!blocks.length) {
    toast('Nothing on the timeline to save');
    return;
  }
  const cur = loadedId && songs[loadedId];
  if (!cur && !named)
    return askFolder(
      'Save song',
      'Name this song and pick its folder.',
      $('#songName').value.trim() || 'Song ' + (listSongs().length + 1),
      (v, f) => {
        v = v.trim().slice(0, 60);
        if (!v) return;
        opt.songFolder = f;
        $('#songName').value = v;
        saveSong(true);
      }
    );
  const name = cur ? cur.name : $('#songName').value.trim();
  const same = listSongs().find(x => x.s.name.trim().toLowerCase() === name.toLowerCase());
  const put = id => {
    const old = songs[id], f = old?.fd;
    songs[id] = { ...payload(name), ...songMetadata(old), by: old?.by || me };
    if (f) songs[id].fd = f;
    loadedId = id;
    $('#songName').value = name;
    save();
    toast('Saved "' + name + '"');
    renderSongs();
  };
  if (!same) return put('l' + Date.now().toString(36));
  if (same.id === loadedId) return put(same.id);
  confirmBox(
    'Overwrite "' + same.s.name + '"?',
    'A saved song already has this name. Overwrite it with the timeline as it is now, or change the name to save a new song.',
    'Overwrite',
    () => put(same.id)
  );
}
/* ---------- share codes ---------- */
const PFX = 'RIFF1-';
const b64u = u8 => {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = t => {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function zip(u8, dir) {
  const cs = dir ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw');
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(cs)).arrayBuffer());
}
async function makeCode(name, p = payload(name)) {
  const ks = p.riffs.map(r => r.key);
  const o = {
    n: name,
    t: p.notes || undefined,
    r: p.riffs.map(r =>
      r.rec || r.tmap
        ? [r.key, r.file, r.label, r.num, r.bpm, r.bars, '', r.tmap || 0, r.rec || 0]
        : [r.key, r.file, r.label, r.num, r.bpm, r.bars]
    ),
    b: p.blocks.map(b => {
      const a = [
        ks.indexOf(b.key),
        b.reps,
        b.locked ? 1 : 0,
        b.muted ? 1 : 0,
        b.bpm || 0,
        b.sec || '',
        b.note || '',
        b.sn || '',
        b.gap || 0,
        b.off || 0,
        b.cl || 0,
        b.ph || 0,
        b.src || 0,
        b.sx ? b.sx.map(x => [x.sec, x.so || 0, x.sl || 0, x.sn || '']) : 0
      ];
      while (a.length > 3 && !a.at(-1)) a.pop();
      return a;
    })
  };
  const raw = new TextEncoder().encode(JSON.stringify(o));
  if (window.CompressionStream) return PFX + b64u(await zip(raw, true));
  return 'RIFF0-' + b64u(raw);
}
async function readCode(t) {
  t = t.trim().replace(/\s+/g, '');
  const m = t.match(/RIFF([01])-([A-Za-z0-9_-]+)/);
  if (!m) throw new Error('not a code');
  let u8 = unb64u(m[2]);
  if (m[1] === '1') u8 = await zip(u8, false);
  const o = JSON.parse(new TextDecoder().decode(u8));
  const rf = (o.r || []).map(a => ({
    key: a[0],
    file: a[1],
    label: a[2],
    num: a[3],
    bpm: a[4],
    bars: a[5],
    note: a[6] || '',
    ...(a[7] ? { tmap: a[7] } : {}),
    ...(a[8] ? { rec: a[8] } : {})
  }));
  return clean({
    name: o.n,
    notes: o.t || '',
    at: Date.now(),
    riffs: rf,
    blocks: (o.b || []).map(a => ({
      key: rf[a[0]]?.key,
      reps: a[1],
      locked: !!a[2],
      muted: !!a[3],
      bpm: a[4] || 0,
      sec: a[5] || '',
      note: a[6] || '',
      sn: a[7] || '',
      gap: a[8] || 0,
      off: a[9] || 0,
      cl: a[10] || 0,
      ph: a[11] || 0,
      src: a[12] || 0,
      sx: Array.isArray(a[13]) ? a[13].map(q => ({ sec: q[0], so: q[1], sl: q[2], sn: q[3] })) : undefined
    }))
  });
}
function openCode(mode, text) {
  const d = $('#codeDlg');
  d.hidden = false;
  d.dataset.mode = mode;
  $('#codeTitle').textContent = mode === 'out' ? (hosted ? 'Share link' : 'Share code') : 'Import';
  $('#codeHelp').textContent =
    mode === 'out'
      ? (hosted
          ? 'Copied. Send this link to the band: opening it loads the song (order, repeats, locks, tempos, sections and notes). '
          : 'Copied. Send this to the band; they press Import' +
            tapTxt(' (or just Ctrl+V on the page)', '') +
            ' and it opens as a new song. ') +
        ' Audio is not included, so everyone needs the same riff files.'
      : 'Paste a song code from a bandmate.' + tapTxt(' You can also press Ctrl+V anywhere on the page.', '');
  $('#codeTxt').value = text || '';
  $('#codeTxt').readOnly = mode === 'out';
  $('#codeGo').parentNode.style.display = mode === 'out' ? 'none' : '';
  setTimeout(() => {
    $('#codeTxt').focus();
    if (mode === 'out') $('#codeTxt').select();
  }, 0);
}
async function importCode(t) {
  if (/RIFFP1-/.test(t)) {
    try {
      await importList(t);
    } catch (e) {
      toast("That doesn't look like a playlist code");
    }
    return;
  }
  try {
    const s = await readCode(t);
    s.fd = curFolder();
    s.by = me;
    const id = 'l' + Date.now().toString(36);
    songs[id] = s;
    save();
    $('#codeDlg').hidden = true;
    loadSong(s, id);
    renderSongs();
  } catch (e) {
    toast("That doesn't look like a song code");
  }
}
function loadSong(s, id) {
  stop();
  push();
  const keys = new Set(s.riffs.map(r => r.key));
  if (s.riffs.some(r => !riffs.get(r.key)?.demo))
    for (const [k, r] of [...riffs]) if (r.demo && !keys.has(k)) riffs.delete(k);
  for (const m of s.riffs) {
    if (!isCn(m.key)) {
      const v = tmClean((m.tmap || []).slice(1));
      if (v.length) tmfix[m.key] = v;
      else delete tmfix[m.key];
    }
    const r = riffs.get(m.key);
    if (r) {
      r.bpm = m.bpm;
      r.bars = m.bars;
      r.noBpm = false;
    } else
      riffs.set(m.key, {
        ...m,
        noBpm: false,
        buf: null,
        ...(m.key.startsWith('cn:') ? { lazy: m.key } : edBits(m.key))
      });
  }
  songNotes = s.notes || '';
  $('#songNotes').value = songNotes;
  blocks = s.blocks.filter(b => riffs.has(b.key)).map(b => ({ ...b, id: nid++ }));
  loadedId = id;
  $('#songName').value = s.name;
  setSel(null);
  cursor = 0;
  all();
  save();
  fit();
  const miss = new Set(blocks.filter(b => !hasA(riffs.get(b.key))).map(b => b.key)).size;
  toast(
    'Loaded "' +
      s.name +
      '"' +
      (miss ? `. ${miss} riff${miss > 1 ? 's are' : ' is'} not loaded on this computer yet` : '')
  );
}
