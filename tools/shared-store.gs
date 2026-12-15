/**
 * Riff Arranger shared store (Google Apps Script web app).
 * Keeps the band's songs, liked riffs and playlists in one JSON file in your Google Drive,
 * so everyone who opens the site sees the same ones. No sign-in for users.
 *
 * Deploy: Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone.
 * Backups: a copy is made once a day in the "Riff Arranger backups" folder (kept 90 days),
 * and every change is logged with its old value in "Riff Arranger history.json".
 * Riff audio: GET ?f=<fileId> returns the file as base64, only for files in RIFF_FOLDERS.
 * To roll back, run restoreFrom('2026-12-15') from the editor (pick a date from the backups folder).
 */
const FILE = 'Riff Arranger shared.json', HIST = 'Riff Arranger history.json', BACKUPS = 'Riff Arranger backups';
const MAX_HIST = 3000, KEEP_DAYS = 90, MAX_BYTES = 8e6;

// Band riff folders the app may load audio from (browsers can't download Drive files with an API key).
const RIFF_FOLDERS = ['1hi2NC8YXo6EnL585jwE8t5nQjqjzp8EQ', '1RLsnvrWtqzYR-uQMeoIESAmtW_D3YubN', '1BJTsb3xHz2IifkkXQEbwIwbb0Nb4I5v0'];

function doGet(e) {
  const f = e && e.parameter && e.parameter.f;
  return f ? audio_(String(f)) : out_(read_());
}

/** Returns a riff's audio as base64, only for files inside RIFF_FOLDERS (up to 3 subfolders deep). */
function audio_(id) {
  try {
    const cache = CacheService.getScriptCache(), ok = cache.get('ok:' + id);
    const file = DriveApp.getFileById(id);
    if (!ok) {
      if (indexIds_().indexOf(id) < 0 && !inBand_(file.getParents(), 0)) return out_({ error: 'not a band riff' });
      cache.put('ok:' + id, '1', 21600);
    }
    const blob = file.getBlob();
    return out_({ type: blob.getContentType(), b64: Utilities.base64Encode(blob.getBytes()) });
  } catch (err) { return out_({ error: String(err).slice(0, 200) }); }
}
function indexIds_() {
  const c = CacheService.getScriptCache(), hit = c.get('ids');
  if (hit) return hit.split(',');
  try {
    const j = JSON.parse(UrlFetchApp.fetch('https://raw.githubusercontent.com/organsmoothie/riff-arranger/main/riffs-index.json').getContentText());
    const ids = Object.keys(j.files || {}); c.put('ids', ids.join(','), 1800); return ids;
  } catch (e) { return []; }
}
function inBand_(parents, depth) {
  while (parents.hasNext()) {
    const p = parents.next();
    if (RIFF_FOLDERS.indexOf(p.getId()) >= 0) return true;
    if (depth < 3 && inBand_(p.getParents(), depth + 1)) return true;
  }
  return false;
}

function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const ops = Array.isArray(body.ops) ? body.ops.slice(0, 2000) : [];
    const who = String(body.who || '').slice(0, 40);
    const st = read_(), log = [];
    for (const o of ops) {
      if (!o || typeof o !== 'object') continue;
      const id = String(o.id || o.k || '').slice(0, 200); if (!id) continue;
      if (o.t === 'song') {
        const prev = st.songs[id] || null;
        if (o.v && typeof o.v === 'object') st.songs[id] = o.v; else delete st.songs[id];
        log.push({ t: 'song', id, prev });
      } else if (o.t === 'list') {
        const prev = st.lists[id] || null;
        if (o.v && typeof o.v === 'object') st.lists[id] = { id, name: String(o.v.name || 'Playlist').slice(0, 60), keys: (o.v.keys || []).map(String).slice(0, 2000), at: +o.v.at || Date.now() };
        else delete st.lists[id];
        log.push({ t: 'list', id, prev });
      } else if (o.t === 'like') {
        const has = st.likes.indexOf(id) >= 0;
        if (o.on && !has) st.likes.push(id); else if (!o.on && has) st.likes.splice(st.likes.indexOf(id), 1);
        log.push({ t: 'like', id, on: !!o.on });
      }
    }
    if (log.length) {
      const txt = JSON.stringify(st);
      if (txt.length > MAX_BYTES) return out_({ error: 'too big', ...read_() });
      st.rev = (st.rev || 0) + 1; st.at = Date.now();
      backup_();
      file_(FILE).setContent(JSON.stringify(st));
      const h = JSON.parse(file_(HIST).getBlob().getDataAsString() || '[]');
      h.push({ at: st.at, who, rev: st.rev, ops: log });
      file_(HIST).setContent(JSON.stringify(h.slice(-MAX_HIST)));
    }
    return out_(st);
  } finally { lock.releaseLock(); }
}

function read_() {
  try {
    const st = JSON.parse(file_(FILE).getBlob().getDataAsString() || '{}');
    return { rev: st.rev || 0, at: st.at || 0, songs: st.songs || {}, likes: st.likes || [], lists: st.lists || {} };
  } catch (e) { return { rev: 0, at: 0, songs: {}, likes: [], lists: {} }; }
}
function file_(name) {
  const it = DriveApp.getFilesByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFile(name, name === HIST ? '[]' : '{}', 'application/json');
}
function folder_() { const it = DriveApp.getFoldersByName(BACKUPS); return it.hasNext() ? it.next() : DriveApp.createFolder(BACKUPS); }
function backup_() {
  const day = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), f = folder_();
  if (f.getFilesByName(day + '.json').hasNext()) return;
  f.createFile(day + '.json', file_(FILE).getBlob().getDataAsString(), 'application/json');
  const cut = Date.now() - KEEP_DAYS * 864e5, old = f.getFiles();
  while (old.hasNext()) { const x = old.next(); if (x.getDateCreated().getTime() < cut) x.setTrashed(true); }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Run from the editor to roll everything back to a daily backup, e.g. restoreFrom('2026-12-15'). */
function restoreFrom(day) {
  const it = folder_().getFilesByName(day + '.json');
  if (!it.hasNext()) throw new Error('No backup for ' + day);
  const st = JSON.parse(it.next().getBlob().getDataAsString());
  st.rev = (read_().rev || 0) + 1; st.at = Date.now();
  file_(FILE).setContent(JSON.stringify(st));
  Logger.log('Restored ' + day + ': ' + Object.keys(st.songs || {}).length + ' songs');
}
/** Run once from the editor before deploying, so Google asks for Drive permission. */
function setup() { file_(FILE); file_(HIST); folder_(); Logger.log(JSON.stringify(read_()).slice(0, 200)); }
