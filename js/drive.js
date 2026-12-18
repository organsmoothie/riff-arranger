/* Google Drive riff folders: sync, sign-in, lazy audio.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- Google Drive riff folders ---------- */
/* Folders shared as "anyone with the link" are read with the API key, no sign-in.
   Private folders need Google sign-in (Identity Services token, read-only Drive; test users only). Link one or more folders,
   download new or changed recordings into IndexedDB ('gd:'+fileId) and feed them to addFiles().
   Re-checks every minute and when the window comes back into focus (private folders only while the 1-hour sign-in is fresh). */
const GD_API_KEY = 'AIzaSyAnvFGgSZ3lhK3C6s6O_wb1vbnmS-sbheg'; // browser API key, restricted to the Drive API and organsmoothie.github.io
const GD_CLIENT_ID = '1014728472289-vhor2k7qo5o1pes7knrj623csdd0i0u0.apps.googleusercontent.com'; // fill in once the Google Cloud OAuth client exists (or paste it in the app)
const GD_SCOPE = 'https://www.googleapis.com/auth/drive.readonly',
  GD_LS = 'riffArranger.gdrive',
  GD_AUD = /\.(wav|mp3|flac|ogg|aif|aiff|m4a)$/i;
const GD = {
  cfg: { clientId: '', apiKey: '', folders: [], seen: {}, last: 0 },
  rk: {},
  tok: null,
  exp: 0,
  busy: false,
  gsi: null
};
try {
  Object.assign(GD.cfg, JSON.parse(localStorage.getItem(GD_LS)) || {});
} catch (e) {}
if (!GD.cfg.clientId) GD.cfg.clientId = GD_CLIENT_ID;
if (!GD.cfg.apiKey) GD.cfg.apiKey = GD_API_KEY;
const GD_FOLDERS = [
  { id: '1hi2NC8YXo6EnL585jwE8t5nQjqjzp8EQ', name: 'round 1 and 2 exports' },
  { id: '1RLsnvrWtqzYR-uQMeoIESAmtW_D3YubN', name: 'round 3' },
  { id: '1BJTsb3xHz2IifkkXQEbwIwbb0Nb4I5v0', name: 'RIFF PARTS' }
]; // band folders every device loads with no sign-in: {id,name,rk?} of "anyone with the link" folders
for (const d of GD_FOLDERS)
  if (!GD.cfg.folders.some(f => f.id === d.id) && !(GD.cfg.off || []).includes(d.id))
    GD.cfg.folders.push({ ...d });
for (const f of GD.cfg.folders) if (f.rk) GD.rk[f.id] = f.rk;
const GD_DIR = 'application/vnd.google-apps.folder',
  GD_SC = 'application/vnd.google-apps.shortcut';
try {
  const t = JSON.parse(sessionStorage.getItem(GD_LS + '.tok'));
  if (t && t[1] > Date.now()) {
    GD.tok = t[0];
    GD.exp = t[1];
  }
} catch (e) {}
const gdSave = () => {
  try {
    localStorage.setItem(GD_LS, JSON.stringify(GD.cfg));
  } catch (e) {}
};
const gdWeb = /^https?:$/.test(location.protocol);
const gdLive = () => !!GD.tok && Date.now() < GD.exp - 60e3;
const gdKey = () => !!GD.cfg.apiKey;
const gdNeedSign = () => !gdLive() && GD.cfg.folders.some(f => f.priv || !gdKey());
ICONS.cloud = '<path d="M7 18.5a4.5 4.5 0 01-.6-8.96 6 6 0 0111.6-1 4.75 4.75 0 01-.5 9.96z"/>';
const gdBtn = $('#gdBtn');
gdBtn.insertAdjacentHTML('afterbegin', I('cloud'));
function gdShow(t) {
  const f = GD.cfg.folders;
  $('#gdName').textContent =
    t ||
    (!gdWeb
      ? dirH
        ? dirH.name
        : 'Riff folder'
      : f.length === 1
        ? f[0].name
        : f.length
          ? 'Drive · ' + f.length
          : 'Google Drive');
  gdBtn.classList.toggle('stale', gdNeedSign() && !t);
  gdBtn.title = !f.length
    ? 'Load riffs from Google Drive folders'
    : !gdNeedSign()
      ? 'Synced with Drive' +
        (GD.cfg.last
          ? ' at ' + new Date(GD.cfg.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
          : '') +
        '. Checks Drive when the app opens; click to check again. Right-click for folders'
      : 'Click to sign in and check Drive for new riffs. Right-click for folders';
}
function gdLoadGsi() {
  if (GD.gsi || !gdWeb || !GD.cfg.clientId) return GD.gsi;
  return (GD.gsi = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = ok;
    s.onerror = () => {
      GD.gsi = null;
      no();
    };
    document.head.appendChild(s);
  }));
}
function gdToken(interactive) {
  if (gdLive()) return Promise.resolve(GD.tok);
  if (!interactive) return Promise.resolve(null);
  if (!window.google?.accounts?.oauth2) {
    gdLoadGsi();
    toast('Google sign-in is still loading. Try again in a moment');
    return Promise.resolve(null);
  }
  return new Promise(ok => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: GD.cfg.clientId,
      scope: GD_SCOPE,
      callback: r => {
        if (r && r.access_token) {
          GD.tok = r.access_token;
          GD.exp = Date.now() + (+r.expires_in || 3600) * 1000;
          try {
            sessionStorage.setItem(GD_LS + '.tok', JSON.stringify([GD.tok, GD.exp]));
          } catch (e) {}
          ok(GD.tok);
        } else {
          toast('Google sign-in was not completed');
          ok(null);
        }
      },
      error_callback: e => {
        toast(
          e && e.type === 'popup_closed'
            ? 'Google sign-in was closed'
            : 'Google sign-in did not open. Check the client ID and that this site is allowed'
        );
        ok(null);
      }
    });
    tc.requestAccessToken({ prompt: '' });
  });
}
async function gdApi(path, blob) {
  const h = {},
    rks = Object.entries(GD.rk)
      .map(([i, k]) => i + '/' + k)
      .join(',');
  if (rks) h['X-Goog-Drive-Resource-Keys'] = rks;
  if (gdLive()) h.Authorization = 'Bearer ' + GD.tok;
  else if (gdKey()) path += (path.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(GD.cfg.apiKey);
  const r = await fetch('https://www.googleapis.com/drive/v3/' + path, { headers: h });
  if (r.status === 401) {
    GD.tok = null;
    try {
      sessionStorage.removeItem(GD_LS + '.tok');
    } catch (e) {}
    throw Object.assign(new Error('auth'), { code: 401 });
  }
  if (!r.ok) throw Object.assign(new Error('drive ' + r.status), { code: r.status });
  return blob ? r.blob() : r.json();
}
const gdQ = q =>
  'files?q=' +
  encodeURIComponent(q) +
  '&fields=nextPageToken,files(id,name,mimeType,modifiedTime,md5Checksum,size,shortcutDetails,resourceKey)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true';
async function gdList(fid, depth = 0, out = []) {
  let pt = '';
  do {
    const j = await gdApi(
      gdQ(`'${fid}' in parents and trashed=false`) + (pt ? '&pageToken=' + encodeURIComponent(pt) : '')
    );
    for (let f of j.files || []) {
      if (f.resourceKey) GD.rk[f.id] = f.resourceKey;
      if (f.mimeType === GD_SC && f.shortcutDetails) {
        const sd = f.shortcutDetails;
        if (sd.targetMimeType === GD_DIR) {
          if (depth < 3) await gdList(sd.targetId, depth + 1, out);
          continue;
        }
        try {
          f = await gdApi(
            'files/' +
              sd.targetId +
              '?fields=id,name,mimeType,modifiedTime,md5Checksum,size&supportsAllDrives=true'
          );
        } catch (e) {
          if (e.code === 401) throw e;
          continue;
        }
      }
      if (f.mimeType === GD_DIR) {
        if (depth < 3) await gdList(f.id, depth + 1, out);
      } else if (/^audio\//.test(f.mimeType) || GD_AUD.test(f.name)) out.push(f);
    }
    pt = j.nextPageToken;
  } while (pt);
  return out;
}
const gdStamp = f => '2:' + (f.md5Checksum || f.modifiedTime),
  gdSame = f => {
    const s = GD.cfg.seen[f.id]?.s;
    return s === gdStamp(f) || s === (f.md5Checksum || f.modifiedTime);
  }; // '2:' = waveforms read from both channels: re-checks every riff once
async function gdDel(key) {
  try {
    const d = await idb(),
      st = d.transaction('kv', 'readwrite').objectStore('kv');
    st.delete(key);
    if (key.startsWith('gd:')) st.delete('gda:' + key.slice(3));
  } catch (e) {}
}
/* Drive riffs are lazy: the mp3 stays in IndexedDB, length and waveform are kept as meta, and audio is
   decoded only for riffs on the timeline or being previewed (the last GD_KEEP others stay decoded). */
const GD_KEEP = (m => (m >= 8 ? 48 : m && m <= 3 ? 16 : 24))(navigator.deviceMemory),
  gdRecent = [],
  gdPin = new Set(); // decoded riffs kept: more on big-memory devices, fewer on small ones (iPhones don't say: 24)
const gdDecode = x =>
  (x instanceof ArrayBuffer ? Promise.resolve(x) : x.arrayBuffer()).then(
    ab =>
      new Promise((ok, no) => {
        const r = ac().decodeAudioData(ab, ok, no);
        if (r && r.then) r.then(ok, no);
      })
  );
/* Audio is cached as an ArrayBuffer, not a Blob: iOS Safari can lose Blobs kept in IndexedDB. A cached copy
   that won't decode is fetched again; downloads run 3 at a time and retry once. */
const gdQ3 = { n: 0, w: [] };
async function gdSlot(f) {
  while (gdQ3.n >= 3) await new Promise(r => gdQ3.w.push(r));
  gdQ3.n++;
  try {
    return await f();
  } finally {
    gdQ3.n--;
    gdQ3.w.shift()?.();
  }
}
/* Browsers can't download Drive files with an API key (no CORS on alt=media), so without a sign-in the
   audio comes through the shared store's Apps Script (?f=<fileId>), which only serves band riffs. */
async function gdViaStore(id) {
  const r = await fetch(SH_URL + '?f=' + encodeURIComponent(id));
  if (!r.ok) throw Object.assign(new Error('store'), { code: r.status });
  const j = await r.json();
  if (!j.b64)
    throw Object.assign(new Error(j.error || 'store'), { code: 'store: ' + (j.error || 'no data') });
  const t = atob(j.b64),
    u = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
  return u.buffer;
}
async function gdFetchAudio(id) {
  let last;
  for (let a = 0; a < 2; a++) {
    try {
      return await gdSlot(() =>
        !gdLive() && SH_URL
          ? gdViaStore(id)
          : gdApi('files/' + id + '?alt=media&supportsAllDrives=true', true).then(b => b.arrayBuffer())
      );
    } catch (e) {
      last = e;
      if (e.code === 401 || e.code === 404) break;
      await new Promise(r => setTimeout(r, 800 * (a + 1)));
    }
  }
  throw Object.assign(new Error('download'), { why: 'download ' + (last?.code || 'failed') });
}
async function gdAudio(r) {
  if (r.lazy.startsWith('ed:')) return edAudio(r);
  if (isCn(r.lazy)) {
    let c = null;
    try {
      c = await kv(r.lazy);
    } catch (e) {}
    if (!c?.ab) {
      throw Object.assign(new Error('missing'), {
        why: 'it was consolidated before riffs kept their recipe, so its audio is only on the device that made it'
      });
    }
    return gdDecode(c.ab.slice(0));
  }
  const id = r.lazy.slice(3);
  let c = null;
  try {
    c = await kv(r.lazy);
  } catch (e) {}
  let ab = null;
  try {
    ab = c?.ab || (c?.blob ? await c.blob.arrayBuffer() : null) || (c?.a ? await kv('gda:' + id) : null);
  } catch (e) {
    ab = null;
  }
  if (ab) {
    try {
      return await gdDecode(ab.slice(0));
    } catch (e) {}
  }
  gdShow('Loading ' + r.label + '…');
  try {
    ab = await gdFetchAudio(id);
  } finally {
    gdShow();
  }
  if (c) {
    try {
      await gdKeep(id, c, ab);
    } catch (e) {}
  }
  try {
    return await gdDecode(ab.slice(0));
  } catch (e) {
    throw Object.assign(new Error('decode'), { why: 'could not decode' });
  }
}
function gdNeed(r, quiet) {
  if (cx(r)) return cxNeed(r, quiet);
  if (r.buf || !r.lazy) return Promise.resolve(r.buf || null);
  if (!offOk(r)) {
    if (!quiet && !gdNeed.off?.has(r.key)) {
      (gdNeed.off ||= new Set()).add(r.key);
      toast(r.label + " isn't saved on this device. It loads when you're back online");
    }
    return Promise.resolve(null);
  }
  return (
    r._ld ||
    (r._ld = gdAudio(r).then(
      b => {
        r._ld = null;
        if (b && riffs.get(r.key) === r) {
          r.buf = b;
          gdTouch(r.key);
          headSave(r, b);
          if (r.pv !== 2) gdRepeak(r);
          if (!quiet || gdShows(r.key)) all();
        }
        return b || null;
      },
      e => {
        r._ld = null;
        if (quiet) return null;
        toast(
          'Could not load ' + r.label + ' from Drive (' + ((e && e.why) || (e && e.message) || 'error') + ')'
        );
        return null;
      }
    ))
  );
}
const gdShows = k =>
  blocks.some(b => b.key === k) || pv?.k === k || pvWant === k || bk === k || aud?.o.key === k; // a preload of a riff nobody is looking at doesn't redraw the app
const gdLocal = r => !!r?.lazy?.startsWith('gd:') && gdHave.has(r.lazy.slice(3));
