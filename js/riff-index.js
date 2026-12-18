/* riffs-index.json: lengths and waveforms of band riffs without downloading them.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* riffs-index.json (built by .github/workflows/riff-index.yml) has each band riff's length and waveform,
   so a first visit fetches ~110 KB instead of every recording. Raw GitHub first: it updates without a Pages build. */
async function gdIndex() {
  for (const u of [
    'https://raw.githubusercontent.com/organsmoothie/riff-arranger/main/riffs-index.json',
    'riffs-index.json'
  ]) {
    try {
      const r = await fetch(u, { cache: 'no-cache' });
      if (r.ok) {
        const j = await r.json();
        if (j && j.files) {
          GD.ixv = j.v;
          return j.files;
        }
      }
    } catch (e) {}
  }
  return {};
}
async function gdFromCache() {
  const out = [];
  for (const id of Object.keys(GD.cfg.seen)) {
    try {
      const c = await kv('gd:' + id);
      if (c && (c.blob || c.ab || c.meta)) out.push({ id, c });
    } catch (e) {}
  }
  await gdAdd(out, false);
}
async function gdSync(interactive) {
  if (GD.busy || !GD.cfg.folders.length) return;
  const priv = GD.cfg.folders.some(f => f.priv || !gdKey());
  if (priv && !gdLive() && GD.cfg.clientId && interactive) await gdToken(true);
  if (!gdLive() && !gdKey()) {
    gdShow();
    return;
  }
  GD.busy = true;
  gdShow('Checking Drive…');
  try {
    const found = {},
      fresh = [];
    for (const fo of GD.cfg.folders) {
      const keep = () => {
        for (const id in GD.cfg.seen) if (GD.cfg.seen[id].f === fo.id) found[id] = null;
      };
      if (!gdLive() && (fo.priv || !gdKey())) {
        keep();
        continue;
      }
      try {
        for (const f of await gdList(fo.id)) found[f.id] = { ...f, fo: fo.id };
      } catch (e) {
        if (e.code === 401) throw e;
        if (interactive)
          toast(
            'Could not read the Drive folder "' +
              fo.name +
              '"' +
              (gdLive() ? '' : '. If it is private, right-click Drive and sign in')
          );
        keep();
      }
    }
    GD.cfg.sz = GD.cfg.sz || {};
    for (const f of Object.values(found)) if (f && f.size) GD.cfg.sz[f.id] = +f.size; // for the save-riffs prompt
    const todo = Object.values(found).filter(f => f && GD.cfg.seen[f.id]?.s !== gdStamp(f));
    let n = 0,
      i = 0,
      authErr = null,
      ix = {};
    if (todo.length) ix = await gdIndex();
    const one = async () => {
      while (i < todo.length && !authErr) {
        const f = todo[i++],
          x = ix[f.id];
        if (x && x.m && x.m === f.md5Checksum && x.p) {
          // index has its length and waveform: no download until it's played or used
          const o = gdSame(f) ? await kv('gd:' + f.id).catch(() => null) : null;
          // unchanged and already known: keep its waveform (often the better two-channel one) and saved audio, and stop
          // re-reading it every open (that re-added all riffs, dropped the song's loaded audio and swapped waveforms)
          if (o?.meta && (o.meta.pv === 2 || x.s !== 2)) {
            GD.cfg.seen[f.id] = { s: gdStamp(f), f: f.fo };
            n++;
            continue;
          }
          const pk = atob(x.p),
            c = {
              ...(o || {}),
              name: f.name,
              type: f.mimeType,
              mod: Date.parse(f.modifiedTime) || 0,
              meta: {
                dur: x.d,
                peaks: [...pk].map(ch => ch.charCodeAt(0) / 255),
                ...(x.s === 2 ? { pv: 2 } : {})
              }
            };
          await kv('gd:' + f.id, c);
          GD.cfg.seen[f.id] = { s: x.s === 2 ? gdStamp(f) : f.md5Checksum || f.modifiedTime, f: f.fo };
          fresh.push({ id: f.id, c });
          n++;
          continue;
        }
        if (gdSame(f)) {
          const o = await kv('gd:' + f.id).catch(() => null);
          if (o && (o.ab || o.blob || o.a)) {
            GD.cfg.seen[f.id] = { s: gdStamp(f), f: f.fo };
            fresh.push({ id: f.id, c: o });
            n++;
            continue;
          }
        } // unchanged and cached: no download, waveform is redone from the cached audio
        try {
          const ab = await gdFetchAudio(f.id);
          const c = { name: f.name, type: f.mimeType, mod: Date.parse(f.modifiedTime) || 0, ab };
          await kv('gd:' + f.id, c);
          GD.cfg.seen[f.id] = { s: gdStamp(f), f: f.fo };
          fresh.push({ id: f.id, c });
        } catch (e) {
          if (e.code === 401) authErr = e;
        }
        gdShow('Downloading ' + ++n + '/' + todo.length);
      }
    };
    await Promise.all([one(), one(), one(), one()]);
    if (authErr) throw authErr;
    if (fresh.length) gdShow('Reading ' + fresh.length + ' riffs…');
    for (const id of Object.keys(GD.cfg.seen))
      if (!(id in found)) {
        delete GD.cfg.seen[id];
        gdDel('gd:' + id);
      }
    GD.cfg.last = Date.now();
    gdSave();
    if (fresh.length) await gdAdd(fresh, true);
    else if (interactive) toast('Drive riffs are up to date');
  } catch (e) {
    if (e.code === 401) {
      if (interactive) toast('Google sign-in ran out. Click Drive to sign in again');
    } else if (interactive) toast('Could not reach Google Drive');
  } finally {
    GD.busy = false;
    GD.synced = true;
    gdShow();
    pfPlan();
  }
}
function gdAsk(title, help, cb) {
  const inp = $('#askIn');
  inp.maxLength = 600;
  const reset = () => {
    inp.maxLength = 40;
    $('#askClose').removeEventListener('click', reset);
  };
  $('#askClose').addEventListener('click', reset);
  ask(title, help, '', v => {
    reset();
    cb(v);
  });
}
function gdSetup(then) {
  if (!gdWeb) {
    toast('Google Drive works on the live site, not when the app is opened from a file');
    return;
  }
  gdAsk(
    'Connect Google Drive',
    'Paste the OAuth client ID from Google Cloud (it ends in .apps.googleusercontent.com).',
    v => {
      v = (v || '').trim();
      if (!/\.apps\.googleusercontent\.com$/.test(v)) {
        if (v) toast('That does not look like a Google client ID');
        return;
      }
      GD.cfg.clientId = v;
      GD.gsi = null;
      gdSave();
      gdLoadGsi()?.then(
        () => then && toast('Google is ready. Click Drive to add a folder'),
        () => toast('Could not load Google sign-in')
      );
    }
  );
}
function gdAddFolder() {
  gdAsk(
    'Add a Drive folder',
    'Paste the folder\'s link from Google Drive. Folders shared as "Anyone with the link" need no sign-in. Subfolders are included.',
    async v => {
      v = (v || '').trim();
      if (!v) return;
      let id =
          (v.match(/folders\/([\w-]{10,})/) || v.match(/[?&]id=([\w-]{10,})/) || [])[1] ||
          (/^[\w-]{25,}$/.test(v) ? v : null),
        rk = (v.match(/resourcekey=([\w-]+)/i) || [])[1],
        priv = false,
        meta;
      if (rk && id) GD.rk[id] = rk;
      const get = () =>
        gdApi('files/' + id + '?fields=id,name,mimeType,shortcutDetails,resourceKey&supportsAllDrives=true');
      try {
        if (id) {
          if (gdLive() || gdKey()) {
            try {
              meta = await get();
            } catch (e) {
              if (gdLive() || !GD.cfg.clientId) throw e;
            }
          }
          if (!meta) {
            if (!(await gdToken(true))) return;
            priv = true;
            meta = await get();
          }
        } else {
          if (!(await gdToken(true))) return;
          priv = true;
          const j = await gdApi(
            gdQ(
              `(mimeType='${GD_DIR}' or mimeType='${GD_SC}') and name='${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' and trashed=false`
            )
          );
          meta = j.files && j.files[0];
          if (!meta) {
            toast('No Drive folder is called "' + v + '"');
            return;
          }
          if (j.files.length > 1)
            toast(
              'Several folders are called "' + v + '". Using the first one; paste its link to pick another'
            );
        }
        if (meta.mimeType === GD_SC && meta.shortcutDetails?.targetMimeType === GD_DIR)
          meta = { id: meta.shortcutDetails.targetId, name: meta.name, mimeType: GD_DIR };
        if (meta.mimeType !== GD_DIR) {
          toast('That link is a file, not a folder');
          return;
        }
        if (meta.resourceKey) rk = GD.rk[meta.id] = meta.resourceKey;
        if (GD.cfg.folders.some(f => f.id === meta.id)) {
          toast('"' + meta.name + '" is already linked');
          gdSync(true);
          return;
        }
        GD.cfg.folders.push({
          id: meta.id,
          name: meta.name,
          ...(rk ? { rk } : {}),
          ...(priv ? { priv: true } : {})
        });
        gdSave();
        gdShow();
        gdSync(true);
      } catch (e) {
        toast(
          e.code === 404 || e.code === 403
            ? 'That folder was not found. Set it to "Anyone with the link", or sign in with an account that can open it'
            : 'Could not reach Google Drive'
        );
      }
    }
  );
}
function gdRemove(fo) {
  GD.cfg.folders = GD.cfg.folders.filter(f => f.id !== fo.id);
  if (GD_FOLDERS.some(d => d.id === fo.id)) (GD.cfg.off = GD.cfg.off || []).push(fo.id);
  for (const id of Object.keys(GD.cfg.seen))
    if (GD.cfg.seen[id].f === fo.id) {
      delete GD.cfg.seen[id];
      gdDel('gd:' + id);
    }
  gdSave();
  gdShow();
  toast('"' + fo.name + '" unlinked. Its riffs stay until you reload');
}
function gdSignOut() {
  try {
    GD.tok && google.accounts.oauth2.revoke(GD.tok, () => {});
  } catch (e) {}
  GD.tok = null;
  GD.exp = 0;
  try {
    sessionStorage.removeItem(GD_LS + '.tok');
  } catch (e) {}
  gdShow();
  toast('Signed out of Google');
}
gdBtn.onclick = e => {
  const r = gdBtn.getBoundingClientRect();
  gdBtn.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left, clientY: r.bottom + 6 })
  );
  return;
  if (!gdWeb || (!GD.cfg.clientId && !gdKey())) return gdSetup(true);
  if (!GD.cfg.folders.length) return gdAddFolder();
  gdSync(true);
};
gdBtn.addEventListener('contextmenu', e => {
  e.preventDefault();
  const f = GD.cfg.folders,
    items = [];
  if (gdWeb && (GD.cfg.clientId || gdKey())) {
    if (f.length) items.push(['Check Drive now', '', () => gdSync(true)]);
    {
      const [n, m] = pfCount(),
        mi = pfMissing(),
        no = mi.filter(id => !pfOkd(id));
      if (m && netTier() > 0) {
        const wf = netTier() < 2 ? ' on Wi-Fi' : '';
        if (GD.cfg.pre !== true && mi.length)
          items.push([
            'Download riffs on this device' +
              wf +
              ' (' +
              mi.length +
              (pfSize(mi) ? ', ' + pfSize(mi) : '') +
              ')',
            '',
            () => {
              GD.cfg.pre = true;
              pfOk(mi);
              pfFill();
              toast('Saving riffs in the background');
            }
          ]);
        else if (GD.cfg.pre === true && no.length)
          items.push([
            'Download ' +
              no.length +
              ' new riff' +
              (no.length > 1 ? 's' : '') +
              wf +
              (pfSize(no) ? ' (' + pfSize(no) + ')' : ''),
            '',
            () => {
              pfOk(no);
              pfFill();
              toast('Downloading in the background');
            }
          ]);
        if (GD.cfg.pre === true && mi.length > no.length)
          items.push([
            'Pause saving riffs (' + n + '/' + m + ' saved)',
            '',
            () => {
              GD.cfg.pre = false;
              gdSave();
              toast('Paused. Riffs load when you play them');
            }
          ]);
        if (!mi.length) items.push(['All ' + m + ' riffs saved on this device', '', () => {}]);
      }
      const cl = pfClearable();
      if (cl.length)
        items.push([
          'Clear downloaded riffs (' + cl.length + (pfSize(cl) ? ', ' + pfSize(cl) : '') + ')',
          '',
          () =>
            confirmBox(
              'Clear downloaded riffs?',
              cl.length +
                ' riff' +
                (cl.length > 1 ? 's' : '') +
                (pfSize(cl) ? ', ' + pfSize(cl) : '') +
                ' come off this device. They stay in the Browse list and download again when you play them. Riffs in the current song are kept. Saving all riffs is turned off until you turn it on again.',
              'Clear',
              pfClear
            )
        ]);
    }
    items.push(['Add a Drive folder', '', gdAddFolder]);
  }
  if (f.length) {
    items.push(null);
    for (const fo of f) items.push(['Unlink "' + fo.name + '"', '', () => gdRemove(fo)]);
  }
  if (gdLive()) items.push(null, ['Sign out of Google', '', gdSignOut]);
  else if (gdWeb && GD.cfg.clientId)
    items.push(null, ['Sign in for private folders', '', () => gdToken(true).then(t => t && gdSync(true))]);
  if (gdWeb)
    items.push(null, [
      GD.cfg.clientId ? 'Change Google client ID' : 'Set up Google Drive',
      '',
      () => gdSetup(false)
    ]);
  items.push(null);
  if (canDir)
    items.push([dirH ? 'Reload "' + dirH.name + '"' : 'Open riff folder…', '', () => $('#openDir').click()]);
  if (canDir && dirH)
    items.push([
      'Choose a different folder…',
      '',
      () => $('#openDir').dispatchEvent(new MouseEvent('click', { shiftKey: true }))
    ]);
  items.push(
    ['Add a folder of recordings…', '', () => $('#dirIn').click()],
    ['Add recordings…', '', () => $('#fileIn').click()]
  );
  openCtx(
    e.clientX,
    e.clientY,
    items.filter((x, i, a) => x || (i && a[i - 1] && i < a.length - 1))
  );
});
async function gdStart() {
  gdShow();
  if (gdWeb && GD.cfg.clientId) gdLoadGsi()?.catch(() => {});
  if (!GD.cfg.folders.length) return;
  await gdFromCache();
  gdSync(false);
}
