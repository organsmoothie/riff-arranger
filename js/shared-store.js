/* Shared store (Apps Script): songs, likes and playlists for the band, offline sync.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- shared store: songs, likes and playlists for everyone with the link ---------- */
/* A Google Apps Script web app (tools/shared-store.gs) keeps one JSON file in organ's Drive. The app sends
   only what changed since the last copy it saw (SH.base, kept in localStorage), then takes the store's copy
   and re-applies anything edited meanwhile. Pulls on open, after each change, and on a Drive button click. */
var SH_URL =
  'https://script.google.com/macros/s/AKfycbyN4ZyEXd1F7-NYfBqi7IRyxvVKSklCBi7mF6aEb7Zuj-pXFr9m6upRMZBmWDAQeif_/exec';
const SH_LS = 'riffArranger.shared',
  SH = { base: null, busy: false, again: false, t: null };

const shJ = x => JSON.stringify(x);
const shAt = l => +l.at || parseInt(String(l.id).slice(1), 36) || 0;
function shSnap() {
  return {
    songs: JSON.parse(shJ(songs)),
    likes: [...favs.liked],
    lists: Object.fromEntries(
      favs.lists.map(l => [l.id, { id: l.id, name: l.name, keys: [...l.keys], at: shAt(l) }])
    )
  };
}
const SH_EMPTY = { songs: {}, likes: [], lists: {} };
function shDiff(a, b) {
  const ops = [];
  for (const id of new Set([...Object.keys(a.songs), ...Object.keys(b.songs)]))
    if (shJ(a.songs[id]) !== shJ(b.songs[id])) ops.push({ t: 'song', id, v: b.songs[id] || null });
  for (const id of new Set([...Object.keys(a.lists), ...Object.keys(b.lists)]))
    if (shJ(a.lists[id]) !== shJ(b.lists[id])) ops.push({ t: 'list', id, v: b.lists[id] || null });
  const la = new Set(a.likes),
    lb = new Set(b.likes);
  for (const k of lb) if (!la.has(k)) ops.push({ t: 'like', k, on: true });
  for (const k of la) if (!lb.has(k)) ops.push({ t: 'like', k, on: false });
  return ops;
}
function shPatch(st, ops) {
  const o = { songs: { ...st.songs }, lists: { ...st.lists }, likes: [...st.likes] };
  for (const x of ops) {
    if (x.t === 'song') {
      if (x.v) o.songs[x.id] = x.v;
      else delete o.songs[x.id];
    } else if (x.t === 'list') {
      if (x.v) o.lists[x.id] = x.v;
      else delete o.lists[x.id];
    } else if (x.t === 'like') {
      const i = o.likes.indexOf(x.k);
      if (x.on && i < 0) o.likes.push(x.k);
      else if (!x.on && i >= 0) o.likes.splice(i, 1);
    }
  }
  return o;
}
let shSaving = false;
function shUse(st) {
  songs = {};
  for (const id in st.songs) songs[id] = JSON.parse(shJ(st.songs[id]));
  favs.liked = st.likes.map(String);
  favs.lists = Object.values(st.lists)
    .sort((a, b) => a.at - b.at)
    .map(l => ({ ...l, keys: [...l.keys] }));
  if (loadedId && !songs[loadedId]) loadedId = null;
  shSaving = true;
  try {
    save();
  } finally {
    shSaving = false;
  }
  try {
    renderSongs();
    renderLists();
    renderBin();
    renderSel();
  } catch (e) {}
}
async function shCall(ops) {
  const r = ops.length
    ? await fetch(SH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: shJ({ ops, who: me || '' })
      })
    : await fetch(SH_URL, { cache: 'no-store' });
  if (!r.ok) throw new Error('store ' + r.status);
  const j = await r.json();
  if (!j || typeof j.songs !== 'object') throw new Error('store reply');
  return shNorm(j);
}
function shNorm(j) {
  const songs = {},
    lists = {};
  for (const id in j.songs || {})
    try {
      songs[id] = clean(j.songs[id]);
    } catch (e) {}
  for (const l of Object.values(j.lists || {}))
    if (l && l.id)
      lists[l.id] = {
        id: String(l.id),
        name: String(l.name || 'Playlist'),
        keys: (l.keys || []).map(String),
        at: shAt(l)
      };
  return { songs: JSON.parse(shJ(songs)), likes: (j.likes || []).map(String), lists };
}
async function shSync() {
  if (!SH_URL || !gdWeb) return;
  if (SH.busy) {
    SH.again = true;
    return;
  }
  SH.busy = true;
  try {
    if (SH.pend) shClash(await shCall([]));
    const sent = shSnap(),
      ops = shDiff(SH.base || SH_EMPTY, sent),
      R = await shCall(ops);
    const late = shDiff(sent, shSnap());
    SH.base = R;
    try {
      localStorage.setItem(SH_LS, shJ(R));
    } catch (e) {}
    shUse(shPatch(R, late));
    if (late.length) SH.again = true;
    if (SH.pend) {
      SH.pend = false;
      localStorage.removeItem(SH_LS + '.pend');
      if (SH.warned) toast('Back online. Songs you saved offline are shared again');
    }
  } catch (e) {
    SH.pend = true;
    try {
      localStorage.setItem(SH_LS + '.pend', '1');
    } catch (e2) {}
    if (SH.warned !== true) {
      SH.warned = true;
      toast(
        navigator.onLine === false
          ? "Offline. Songs save on this device and share when you're back online"
          : 'Could not reach the shared songs. Changes stay on this device and share when it connects'
      );
    }
  } finally {
    SH.busy = false;
    if (SH.again) {
      SH.again = false;
      clearTimeout(SH.t);
      SH.t = setTimeout(shSync, 800);
    }
  }
}
{
  const _save = save;
  save = function () {
    _save.apply(this, arguments);
    if (SH_URL && !shSaving) {
      clearTimeout(SH.t);
      SH.t = setTimeout(shSync, 1200);
    }
  };
}
/* After changes made offline: someone may have edited the same song meanwhile. Keep theirs under the song,
   and yours as "<name> (offline copy)", so nothing is lost either way. */
function shClash(R) {
  const b0 = SH.base || SH_EMPTY,
    names = [];
  for (const id of Object.keys(songs)) {
    const mine = songs[id],
      was = b0.songs[id],
      now = R.songs[id];
    if (!was || !now || shJ(mine) === shJ(was) || shJ(now) === shJ(was) || shJ(now) === shJ(mine)) continue;
    const nid = 'l' + Date.now().toString(36) + names.length;
    songs[nid] = { ...JSON.parse(shJ(mine)), name: mine.name + ' (offline copy)' };
    songs[id] = JSON.parse(shJ(now));
    if (loadedId === id) {
      loadedId = nid;
      $('#songName').value = songs[nid].name;
    }
    names.push(mine.name);
  }
  SH.base = R;
  try {
    localStorage.setItem(SH_LS, shJ(R));
  } catch (e) {}
  if (names.length) {
    shSaving = true;
    try {
      save();
    } finally {
      shSaving = false;
    }
    setTimeout(
      () =>
        toast(
          (names.length > 1 ? names.length + ' songs were' : '"' + names[0] + '" was') +
            ' changed by someone else while you were offline. Your version is kept as an offline copy'
        ),
      2800
    );
  }
}
function shStart() {
  if (!SH_URL || !gdWeb) return;
  try {
    const b = JSON.parse(localStorage.getItem(SH_LS));
    if (b) SH.base = shNorm(b);
  } catch (e) {}
  SH.pend = !!localStorage.getItem(SH_LS + '.pend');
  addEventListener('online', () => {
    gdNeed.off?.clear();
    shSync();
    try {
      all();
    } catch (e) {}
  });
  gdBtn.addEventListener('click', () => shSync());
  shSync();
}
