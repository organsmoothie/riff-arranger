/**
 * Riff Arranger shared store (Google Apps Script web app).
 * Keeps songs, personal votes and shared playlists in one JSON file in your Google Drive.
 * Listener names are chosen on trust. Older clients retain their separate legacy likes list.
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
  return f ? audio_(String(f)) : sync_({ who: e?.parameter?.who, ops: [] });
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

const MEMBERS = ['Nic', 'Matt', 'Jack', 'Dane'];
const record_ = x => x && typeof x === 'object' && !Array.isArray(x);
const key_ = k => typeof k === 'string' && k.length && !(k in Object.prototype);
const value_ = v => v === 1 || v === -1 || v === 0;
const token_ = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); }
  catch (err) { return out_({ error: 'invalid request' }); }
  return sync_(body);
}

// A name is a trusted selection, not authentication. Never serialize the private store.
function reply_(st, who, ack, stale) {
  const r = { schema: st.schema, rev: st.rev, at: st.at, songs: st.songs, lists: st.lists, ack, stale };
  if (!who) return { ...r, likes: st.likes }; // legacy clients have their own shared list
  const votes = {}, versions = {}, totals = {};
  for (const [k, row] of Object.entries(st.votes)) {
    const own = row[who];
    if (!own) continue;
    versions[k] = own.id;
    if (!own.v) continue;
    votes[k] = own.v;
    const all = Object.values(row);
    const likes = all.filter(x => x.v === 1).length, dislikes = all.filter(x => x.v === -1).length;
    totals[k] = { likes, dislikes, pending: MEMBERS.length - likes - dislikes };
  }
  return { ...r, likes: [], votes, versions, totals };
}

function validOp_(o, who) {
  if (!record_(o)) return false;
  if (o.t === 'vote') return MEMBERS.includes(who) && o.who === who && key_(o.k) &&
    value_(o.v) && token_(o.id) && (o.prev === null || token_(o.prev));
  if (o.t === 'like') return !who && key_(o.k) && typeof o.on === 'boolean';
  return key_(o.id) && (o.t === 'song' || o.t === 'list') &&
    (o.v === null || (record_(o.v) && (o.t === 'song' || Array.isArray(o.v.keys))));
}

function sync_(body) {
  const who = body?.who ?? '', ops = body?.ops;
  if ((who !== '' && !MEMBERS.includes(who)) || !Array.isArray(ops) || ops.length > 2000 ||
      !ops.every(o => validOp_(o, who))) return out_({ error: 'invalid request' });
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const st = read_(), log = [], ack = [], stale = [];
    if (!st.likesMigrated) {
      for (const k of st.likes) {
        const row = st.votes[k] || (st.votes[k] = {});
        if (!row.Nic) row.Nic = { v: 1, id: null };
      }
      st.likesMigrated = true;
      st.schema = 2;
      log.push({ t: 'migrateLikes' });
    }
    for (const o of ops) {
      if (o.t === 'vote') {
        // Keep the latest token even for clear. Replays and stale devices cannot resurrect a vote.
        const row = st.votes[o.k] || (st.votes[o.k] = {}), prev = row[who];
        ack.push(o.id);
        if (prev?.id === o.id) continue;
        if ((prev?.id ?? null) !== o.prev) {
          stale.push(o.id);
          continue;
        }
        row[who] = { v: o.v, id: o.id };
        log.push({ t: 'vote', k: o.k, prev: prev || null, v: o.v });
      } else if (o.t === 'like') {
        const i = st.likes.indexOf(o.k);
        if (o.on && i < 0) st.likes.push(o.k);
        else if (!o.on && i >= 0) st.likes.splice(i, 1);
        log.push({ t: 'like', id: o.k, on: o.on });
      } else {
        const id = o.id, group = o.t === 'song' ? st.songs : st.lists;
        const prev = group[id] || null;
        if (!o.v) delete group[id];
        else if (o.t === 'song') {
          group[id] = { ...o.v, by: prev?.by || o.v.by || who || null };
          for (const field of ['st', 'ex', 'seed'])
            if (prev && field in prev && !(field in o.v)) group[id][field] = prev[field];
        } else group[id] = { id, name: String(o.v.name || 'Playlist').slice(0, 60),
          keys: o.v.keys.map(String).slice(0, 2000), at: +o.v.at || Date.now() };
        log.push({ t: o.t, id, prev });
      }
    }
    if (log.length) {
      st.rev++; st.at = Date.now();
      const txt = JSON.stringify(st);
      if (txt.length > MAX_BYTES) return out_({ error: 'too big' });
      const history = file_(HIST), h = JSON.parse(history.getBlob().getDataAsString());
      h.push({ at: st.at, who, rev: st.rev, ops: log });
      backup_();
      file_(FILE).setContent(txt);
      history.setContent(JSON.stringify(h.slice(-MAX_HIST)));
    }
    return out_(reply_(st, who, ack, stale));
  } catch (err) {
    return out_({ error: 'store unavailable' });
  } finally { lock.releaseLock(); }
}

function read_() {
  // Only setup may initialise an absent store. Never treat a read failure as an empty band.
  const files = DriveApp.getFilesByName(FILE);
  if (!files.hasNext()) throw new Error('Missing store');
  const st = JSON.parse(files.next().getBlob().getDataAsString());
  if (!record_(st) || !record_(st.songs) || !record_(st.lists) ||
      !Array.isArray(st.likes) || !st.likes.every(key_) ||
      !Number.isSafeInteger(st.rev) || st.rev < 0 ||
      !Object.entries(st.songs).every(([id, s]) => key_(id) && record_(s)) ||
      !Object.entries(st.lists).every(([id, l]) => key_(id) && l?.id === id && Array.isArray(l.keys)))
    throw new Error('Invalid store');
  if (st.schema === undefined && st.likesMigrated === undefined && st.votes === undefined) st.votes = {};
  else if (st.schema !== 2 || st.likesMigrated !== true || !record_(st.votes))
    throw new Error('Invalid schema');
  for (const [k, row] of Object.entries(st.votes)) {
    if (!key_(k) || !record_(row) || !Object.entries(row).every(([who, x]) =>
      MEMBERS.includes(who) && record_(x) && value_(x.v) && (token_(x.id) || (x.id === null && who === 'Nic' && x.v === 1))))
      throw new Error('Invalid vote');
  }
  return st;
}
function file_(name) {
  const it = DriveApp.getFilesByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFile(name, name === HIST ? '[]' :
    JSON.stringify({ rev: 0, at: 0, songs: {}, lists: {}, likes: [] }), 'application/json');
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
