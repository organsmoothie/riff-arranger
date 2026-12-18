/* Shared store (Apps Script): songs, votes and playlists for the band, offline sync.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- shared store: songs, votes and playlists for everyone with the link ---------- */
/* A Google Apps Script web app (tools/shared-store.gs) keeps one JSON file in organ's Drive. The app sends
   only what changed since the last copy it saw (SH.base, kept in localStorage), then takes the store's copy
   and re-applies anything edited meanwhile. Pulls on open, after each change, and on a Drive button click. */
var SH_URL =
  'https://script.google.com/macros/s/AKfycbyN4ZyEXd1F7-NYfBqi7IRyxvVKSklCBi7mF6aEb7Zuj-pXFr9m6upRMZBmWDAQeif_/exec';
const SH_LS = 'riffArranger.shared',
  SH = { base: null, busy: false, again: false, t: null };

const shJ = x => JSON.stringify(x);
const shAt = l => +l.at || parseInt(String(l.id).slice(1), 36) || 0;
// Keep the queue and each listener's last acknowledged choices in one durable write.
// Totals live only in memory and are invalidated on edits and listener changes.
const BALLOT_LS = SH_LS + '.ballot';
let ballot = { queue: [], users: {} }, myVotes = {}, voteTotals = {};
function loadBallot() {
  try {
    const saved = JSON.parse(localStorage.getItem(BALLOT_LS));
    if (saved?.users && Array.isArray(saved.queue)) ballot = saved;
    if (FOLDERS.includes(saved?.me)) me = saved.me;
  } catch (e) {}
  showVotes();
}
function storeBallot(next) {
  try {
    localStorage.setItem(BALLOT_LS, shJ({ ...next, me }));
    ballot = next;
    return true;
  } catch (e) {
    toast('Device storage full. Could not save voting changes');
    return false;
  }
}
function showVotes(totals = {}) {
  myVotes = { ...ballot.users[me]?.votes };
  voteTotals = { ...totals };
  for (const op of ballot.queue) {
    delete voteTotals[op.k];
    if (op.who !== me) continue;
    if (op.v) myVotes[op.k] = op.v;
    else delete myVotes[op.k];
  }
  favs.liked = Object.keys(myVotes).filter(k => myVotes[k] === 1);
}
function selectMember(name) {
  if (!FOLDERS.includes(name)) return;
  me = name;
  storeBallot(ballot);
  showVotes();
  favChanged();
  return shSync();
}
function setVote(k, v) {
  if (!me || typeof k !== 'string' || !k || k in Object.prototype) return;
  if (![1, -1, 0].includes(v) || (myVotes[k] || 0) === v) return;
  const last = ballot.queue.findLast(op => op.who === me && op.k === k);
  const prev = last?.id ?? ballot.users[me]?.versions[k] ?? null;
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-');
  const op = { t: 'vote', who: me, k, v, id, prev };
  if (!storeBallot({ ...ballot, queue: [...ballot.queue, op] })) return;
  if (v === 1) edNew(k);
  showVotes(voteTotals);
  favChanged();
}
function acceptVotes(j, who, ops) {
  if (!j.votes || !j.versions) return; // An older server cannot acknowledge votes.
  const ack = new Set(ops.filter(o => o.t === 'vote' && j.ack?.includes(o.id)).map(o => o.id));
  const users = { ...ballot.users, [who]: { votes: j.votes, versions: j.versions } };
  const queue = ballot.queue.filter(o => !ack.has(o.id));
  if (!storeBallot({ users, queue })) return;
  showVotes(who === me ? j.totals : {});
  if (j.stale?.length) toast('A newer vote on another device was kept');
  if (ack.size && queue.length) SH.again = true;
}

function shSnap() {
  return {
    songs: JSON.parse(shJ(songs)),
    lists: Object.fromEntries(
      favs.lists.map(l => [l.id, { id: l.id, name: l.name, keys: [...l.keys], at: shAt(l) }])
    )
  };
}
const SH_EMPTY = { songs: {}, lists: {} };
function shDiff(a, b) {
  const ops = [];
  for (const id of new Set([...Object.keys(a.songs), ...Object.keys(b.songs)]))
    if (shJ(a.songs[id]) !== shJ(b.songs[id])) ops.push({ t: 'song', id, v: b.songs[id] || null });
  for (const id of new Set([...Object.keys(a.lists), ...Object.keys(b.lists)]))
    if (shJ(a.lists[id]) !== shJ(b.lists[id])) ops.push({ t: 'list', id, v: b.lists[id] || null });
  return ops;
}
function shPatch(st, ops) {
  const o = { songs: { ...st.songs }, lists: { ...st.lists } };
  for (const x of ops) {
    if (x.t === 'song') {
      if (x.v) o.songs[x.id] = x.v;
      else delete o.songs[x.id];
    } else if (x.t === 'list') {
      if (x.v) o.lists[x.id] = x.v;
      else delete o.lists[x.id];
    }
  }
  return o;
}
let shSaving = false;
function shUse(st) {
  songs = {};
  for (const id in st.songs) songs[id] = JSON.parse(shJ(st.songs[id]));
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
async function shCall(ops, who = me) {
  const r = ops.length
    ? await fetch(SH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: shJ({ ops, who })
      })
    : await fetch(SH_URL + '?who=' + encodeURIComponent(who), { cache: 'no-store' });
  if (!r.ok) throw new Error('store ' + r.status);
  const j = await r.json();
  if (j?.error || j?.refused?.length) throw new Error('store refused');
  if (!j?.songs || typeof j.songs !== 'object' || Array.isArray(j.songs) ||
      !j.lists || typeof j.lists !== 'object' || Array.isArray(j.lists) || !Array.isArray(j.likes))
    throw new Error('store reply');
  const state = shNorm(j);
  acceptVotes(j, who, ops);
  return state;
}
function shNorm(j) {
  const songs = {},
    lists = {};
  for (const id in j.songs || {}) songs[id] = clean(j.songs[id]);
  for (const l of Object.values(j.lists || {}))
    if (l && l.id)
      lists[l.id] = {
        id: String(l.id),
        name: String(l.name || 'Playlist'),
        keys: (l.keys || []).map(String),
        at: shAt(l)
      };
  return { songs: JSON.parse(shJ(songs)), lists };
}
async function shSync() {
  if (!SH_URL || !gdWeb || !me) return;
  if (SH.busy) {
    SH.again = true;
    return;
  }
  SH.busy = true;
  try {
    if (SH.pend) {
      const fresh = await shCall([]);
      // Include edits made during the fetch, still against the last acknowledged copy.
      const local = shDiff(SH.base || SH_EMPTY, shSnap());
      shClash(fresh, local);
    }
    // A pending vote never borrows the current listener's identity.
    for (const who of new Set(ballot.queue.map(o => o.who))) {
      if (who !== me) await shCall(ballot.queue.filter(o => o.who === who).slice(0, 2000), who);
    }
    const sent = shSnap(), ops = shDiff(SH.base || SH_EMPTY, sent);
    const pending = ballot.queue.filter(o => o.who === me).slice(0, Math.max(0, 2000 - ops.length));
    const R = await shCall([...ops, ...pending]);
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
    if (e.message === 'store refused') {
      toast('Shared store refused the update. Changes are still on this device');
    } else if (SH.warned !== true) {
      SH.warned = true;
      toast(
        navigator.onLine === false
          ? "Offline. Changes save on this device and share when you're back online"
          : 'Could not reach the shared store. Changes stay on this device until it connects'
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
function shClash(R, local) {
  const b0 = SH.base || SH_EMPTY,
    names = [];
  for (const op of local) {
    if (op.t !== 'song' || !op.v) continue;
    const id = op.id,
      mine = op.v,
      was = b0.songs[id],
      now = R.songs[id];
    if (!was || shJ(now) === shJ(was) || shJ(now) === shJ(mine)) continue;
    const nid = 'l' + Date.now().toString(36) + names.length;
    op.id = nid;
    op.v = { ...mine, name: mine.name + ' (offline copy)' };
    if (loadedId === id) {
      loadedId = nid;
      $('#songName').value = op.v.name;
    }
    names.push(mine.name);
  }
  shUse(shPatch(R, local));
  SH.base = R;
  try {
    localStorage.setItem(SH_LS, shJ(R));
  } catch (e) {}
  if (names.length) {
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
  SH.pend = !!localStorage.getItem(SH_LS + '.pend') || !!shDiff(SH.base || SH_EMPTY, shSnap()).length;
  addEventListener('online', () => {
    gdNeed.off?.clear();
    shSync();
    try {
      all();
    } catch (e) {}
  });
  gdBtn.addEventListener('click', () => shSync());
  return shSync();
}
