/* Preloading riffs onto the device (queue, tiers, download prompts), ghost and old consolidated riffs.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* preload queue: two decodes at a time, so a tap on another riff never waits behind a long line of them */
const pfL = { q: [], n: 0 };
function pfLoad(rs) {
  pfL.q = rs.filter(r => !r.buf && !r._ld);
  pfPump();
}
function pfPump() {
  while (pfL.n < 2 && pfL.q.length) {
    const r = pfL.q.shift();
    if (r.buf || r._ld) continue;
    pfL.n++;
    gdNeed(r, true).finally(() => {
      pfL.n--;
      pfPump();
    });
  }
}
function gdWarm(k) {
  const r = riffs.get(k);
  if (r?.lazy && !r.buf && offOk(r)) gdNeed(r, true);
} // a finger or the mouse is on its way: start decoding before the tap lands
async function gdRepeak(r) {
  // old one-channel waveform: redo it from the audio and keep it
  r.peaks = null;
  r._pl = null;
  peaks(r);
  r.pv = 2;
  try {
    const c = await kv(r.lazy);
    if (c) {
      c.meta = { ...c.meta, peaks: r.peaks, pv: 2 };
      await kv(r.lazy, c);
    }
  } catch (e) {}
}
function gdTouch(k) {
  const i = gdRecent.indexOf(k);
  if (i >= 0) gdRecent.splice(i, 1);
  gdRecent.push(k);
}
function gdTrim() {
  const used = usedKeys();
  if (pv) for (const k of leafKeys(pv.k)) used.add(k);
  if (pvWant) for (const k of leafKeys(pvWant)) used.add(k);
  if (bk) used.add(bk);
  for (const k of gdPin) used.add(k);
  if (aud) {
    used.add(aud.o.key);
    for (const h of aud.h) used.add(h.key);
  } /* the original being tried against stays loaded, so ✕ plays it straight away */
  for (const b of blocks) {
    const r = riffs.get(b.key);
    if (r && r.lazy && !r.buf) gdNeed(r);
  }
  let extra = gdRecent.filter(k => !used.has(k));
  while (extra.length > GD_KEEP) {
    const k = extra.shift(),
      r = riffs.get(k);
    gdRecent.splice(gdRecent.indexOf(k), 1);
    if (r && r.lazy && r.buf) {
      r.buf = null;
      r._pl = null;
    }
  }
}
/* Riffs with no audio anywhere (no recording loaded, not on Drive, not a cut or a consolidated riff): leftovers from songs or
   saves made with files this device doesn't have. Once Drive has synced, they're dropped from the library unless the timeline
   uses them, so they stop showing up blank in Browse and in the dice. Only this app's own data; recordings are never touched. */
/* old consolidated riffs (cn:, made before riffs kept their recipe) whose audio isn't on this device can't play
   anywhere: drop them from the library, Liked and playlists, unless the timeline uses them */
/* the dice and Randomise: no saved collections (co:), and a consolidated riff (cn:) only once it can play here */
const cnOk = new Set();
function diceOk(k) {
  if (k.startsWith('co:')) return false;
  if (!k.startsWith('cn:')) return true;
  const r = riffs.get(k);
  return !!(r && (r.rec || r.buf || cnOk.has(k)));
}
function cnPurge(used) {
  if (cnPurge.t) return;
  cnPurge.t = 1;
  const ks = [...riffs]
    .filter(([k, r]) => k.startsWith('cn:') && !r.rec && !r.buf && !used.has(k))
    .map(([k]) => k);
  (async () => {
    let n = 0;
    for (const k of ks) {
      let c = null;
      try {
        c = await kv(k);
      } catch (e) {}
      if (c?.ab) {
        cnOk.add(k);
        continue;
      }
      if (!riffs.has(k) || blocks.some(b => b.key === k)) continue;
      riffs.delete(k);
      favs.liked = favs.liked.filter(x => x !== k);
      for (const l of favs.lists) l.keys = l.keys.filter(x => x !== k);
      n++;
    }
    if (n) {
      save();
      try {
        favChanged();
      } catch (e) {}
      all();
    }
  })();
}
function ghostPurge() {
  if (!GD.synced || GD.busy) return;
  const used = usedKeys();
  if (aud) used.add(aud.o.key);
  let n = 0;
  for (const [k, r] of riffs)
    if (!r.buf && !r.lazy && !r.demo && !used.has(k)) {
      riffs.delete(k);
      n++;
    }
  if (n) {
    save();
    if (!ghostPurge.t) {
      ghostPurge.t = 1;
      toast('Removed ' + n + ' riff' + (n > 1 ? 's' : '') + ' with no audio from the library');
    }
  }
}
{
  const _all = all;
  all = function () {
    try {
      edSync();
    } catch (e) {}
    try {
      ghostPurge();
    } catch (e) {}
    try {
      cnPurge(usedKeys());
    } catch (e) {}
    _all.apply(this, arguments);
    try {
      gdTrim();
    } catch (e) {}
    try {
      pfPlan();
    } catch (e) {}
  };
}
/* Preloading. Downloaded audio is kept in IndexedDB for good (meta in gd:<id>, audio in gda:<id>, so opening the app
   doesn't read every recording), and decoding a cached riff takes a blink. So:
   - the dice pick their next riffs ahead (pfQ) and those load, decoded, before you press it (Riffs dice: also time-stretched);
   - Browse loads the riffs either side of the open card;
   - on Wi-Fi or a desktop (netTier 2) it offers to save every band riff to this device (pfAsk, with the size from Drive),
     then saves them one at a time while the app is open. GD.cfg.pre: undefined = not asked, false = no, true = yes;
     GD.cfg.ok[id] = the file version (seen[id].s) the user agreed to, so new or changed riffs on Drive are asked about again.
   Mobile data or Data Saver (netTier 0): nothing loads until it's played. iPhones can't tell Wi-Fi from mobile data,
   so they get tier 1: dice picks and one riff either side, no full download. */
const gdHave = new Set(),
  pfQ = {},
  pfF = { on: false, bad: new Set(), n: 0 };
let pfT = 0;
function netTier() {
  const c = navigator.connection;
  if (c) {
    if (c.saveData || c.type === 'cellular' || /2g/.test(c.effectiveType || '')) return 0;
    if (c.type === 'wifi' || c.type === 'ethernet') return 2;
  }
  return TOUCH() ? 1 : 2;
}
async function gdKeep(id, c, ab) {
  delete c.blob;
  delete c.ab;
  c.a = 1;
  await kv('gda:' + id, ab);
  await kv('gd:' + id, c);
  gdHave.add(id);
}
// next dice picks for a slot ('b' = Browse dice, else a block id): diceTake uses one, diceFill tops the list up
function diceTake(slot, pool, pick) {
  const q = pfQ[slot] || [];
  while (q.length) {
    const k = q.shift();
    if (pool.includes(k)) return k;
  }
  return pick(pool);
}
function diceFill(slot, pool, pick, n) {
  const q = (pfQ[slot] = (pfQ[slot] || []).filter(k => pool.includes(k)));
  for (let t = 0; q.length < n && t < 20; t++) {
    const left = pool.filter(x => !q.includes(x));
    if (!left.length) break;
    q.push(pick(left));
  }
  return q;
}
const swapPool = b => {
    const o = aud && aud.id === b.id ? aud.o.key : null,
      all0 = (fAct() ? shown : [...riffs.keys()]).filter(k => k !== b.key),
      p = all0.filter(k => k !== o);
    return offPool(p.length ? p : all0);
  },
  swapPrev = b => {
    const i = blocks.indexOf(b);
    return i > 0 ? bpmOf(blocks[i - 1].key) : blocks[i + 1] ? bpmOf(blocks[i + 1].key) : null;
  };
const swapPick = b => pool => pool[wpick(pool, swapPrev(b), bpmOf, recW)],
  browsePick = pool => wrand(pool, recW);
function pfPlan() {
  clearTimeout(pfT);
  pfT = setTimeout(pfRun, 350);
}
function pfRun() {
  const t = netTier();
  if (document.hidden) return;
  /* riffs already on the device cost no data, only a quick decode: those load ahead on any connection and further out
     (dice picks, ±4 either side of the card, and the rows showing in the list); riffs still on Drive follow the network tier */
  const want = [],
    lazy = (k, far) => {
      const r = riffs.get(k);
      if (r?.lazy && !r.buf && !want.includes(r) && (gdLocal(r) ? true : !far && t > 0)) want.push(r);
    };
  const st = $('#strip');
  if (st && !st.hidden && st.clientHeight) {
    const R0 = st.getBoundingClientRect();
    for (const el of st.querySelectorAll('.lrow')) {
      const q = el.getBoundingClientRect();
      if (q.bottom < R0.top) continue;
      if (q.top > R0.bottom) break;
      lazy(el.dataset.go, true);
    }
  }
  const b = ms.size === 1 && blocks.find(x => x.id === sel);
  if (b) {
    const q = diceFill(b.id, swapPool(b), swapPick(b), 2);
    q.forEach((k, j) => lazy(k, j >= (t > 1 ? 2 : 1)));
    const r = riffs.get(q[0]);
    if (r?.buf && b.bpm && !RB.busy && !RB.queue.length) stretched(r, b.bpm, rsrc({ ...b, key: q[0] }));
  }
  const bp = shown.filter(k => k !== bk);
  if (bp.length) diceFill('b', bp, browsePick, 2).forEach((k, j) => lazy(k, j >= (t > 1 ? 2 : 1)));
  const i = shown.indexOf(bk),
    w = t > 1 ? 3 : 1;
  if (i >= 0)
    for (let d = 1; d <= 4; d++) {
      lazy(shown[i + d], d > w);
      lazy(shown[i - d], d > w);
    }
  for (const r of want.slice(0, 24)) headGet(r);
  for (const k of usedKeys()) {
    const r = riffs.get(k);
    if (r && !r.buf && !cx(r)) headGet(r);
  }
  const pick = want.slice(0, Math.min(12, GD_KEEP - 4));
  gdPin.clear();
  pick.forEach(r => gdPin.add(r.key));
  pfLoad(pick);
  setTimeout(hdFill, 3000);
  if (!t) return;
  if (t > 1) pfAsk();
  else if (GD.cfg.pre === true) pfFill(); // iPhone: only after a manual yes from the Drive menu
}
async function pfFill() {
  if (pfF.on) return;
  pfF.on = true;
  let fails = 0;
  try {
    while (fails < 3 && netTier() > 0 && GD.cfg.pre === true && !document.hidden && !GD.busy) {
      const est = await navigator.storage?.estimate?.().catch(() => null);
      if (est?.quota && est.usage > est.quota * 0.8) break; // leave room on the device
      let r = null;
      for (const k of [...shown, ...riffs.keys()]) {
        const x = riffs.get(k);
        if (
          x?.lazy?.startsWith('gd:') &&
          !gdHave.has(x.lazy.slice(3)) &&
          pfOkd(x.lazy.slice(3)) &&
          !pfF.bad.has(k) &&
          !x._ld
        ) {
          r = x;
          break;
        }
      }
      if (!r) break;
      const id = r.lazy.slice(3);
      try {
        const c = await kv(r.lazy);
        if (!c) {
          pfF.bad.add(r.key);
          continue;
        }
        if (c.ab || c.blob || c.a) {
          gdHave.add(id);
          continue;
        }
        await gdKeep(id, c, await gdFetchAudio(id));
        pfF.n++;
        fails = 0;
      } catch (e) {
        pfF.bad.add(r.key);
        fails++;
      }
    }
  } finally {
    pfF.on = false;
  }
}
const pfOkd = id => GD.cfg.ok?.[id] != null && GD.cfg.ok[id] === GD.cfg.seen[id]?.s;
function pfMissing() {
  const o = [];
  for (const r of riffs.values())
    if (r.lazy?.startsWith('gd:') && !gdHave.has(r.lazy.slice(3))) o.push(r.lazy.slice(3));
  return o;
}
function pfOk(ids) {
  GD.cfg.ok = GD.cfg.ok || {};
  for (const id of ids) GD.cfg.ok[id] = GD.cfg.seen[id]?.s;
  gdSave();
}
function pfSize(ids) {
  const z = GD.cfg.sz || {},
    k = ids.filter(id => z[id]);
  if (!k.length) return '';
  const t = k.reduce((a, id) => a + z[id], 0),
    b = (t / k.length) * ids.length;
  return 'about ' + (b < 1e9 ? Math.max(1, Math.round(b / 1e6)) + ' MB' : (b / 1e9).toFixed(1) + ' GB');
}
let pfAsked = false;
function pfAsk() {
  if (GD.cfg.pre === false) return;
  const neu = pfMissing().filter(id => !pfOkd(id));
  if (neu.length && !pfAsked && GD.synced && !GD.busy && $('#askDlg').hidden && !$('#tour')) {
    pfAsked = true; // at most once each time the app opens
    const first = GD.cfg.pre !== true,
      n = neu.length,
      sz = pfSize(neu),
      pl = n === 1 ? '' : 's';
    choiceBox(
      first ? 'Download riffs on this device?' : 'New riffs on Drive',
      first
        ? n +
            ' riff' +
            pl +
            (sz ? ', ' + sz : '') +
            '. Saved riffs start instantly, even offline. Downloads only on Wi-Fi, in the background, and you can pause from the Drive menu.'
        : n +
            ' new or changed riff' +
            pl +
            (sz ? ', ' + sz : '') +
            '. Download them so they start instantly?',
      first ? 'Download them' : 'Download',
      'Not now',
      () => {
        GD.cfg.pre = true;
        pfOk(neu);
        pfFill();
      },
      () => {
        if (first) {
          GD.cfg.pre = false;
          gdSave();
          toast('Riffs load when you play them. Drive menu can save them later');
        }
      }
    );
    return;
  }
  if (GD.cfg.pre === true) pfFill();
}
// Drive menu: clear downloaded audio (meta and waveforms stay; riffs on the timeline keep theirs)
function pfClearable() {
  const used = new Set([...usedKeys()].map(k => riffs.get(k)?.lazy).filter(Boolean));
  return [...gdHave].filter(id => !used.has('gd:' + id));
}
async function pfClear() {
  const ids = pfClearable();
  GD.cfg.pre = false;
  GD.cfg.ok = {};
  gdSave();
  let n = 0;
  for (const id of ids) {
    try {
      const c = await kv('gd:' + id);
      if (c && !c.meta) continue; // old entries without meta need their audio to show up
      if (c && (c.ab || c.blob || c.a)) {
        delete c.ab;
        delete c.blob;
        delete c.a;
        await kv('gd:' + id, c);
      }
      await gdDel0('gda:' + id);
      gdHave.delete(id);
      n++;
    } catch (e) {}
  }
  for (const r of riffs.values())
    if (r.lazy && !gdHave.has(r.lazy.slice(3)) && r.buf && !blocks.some(b => b.key === r.key)) {
      r.buf = null;
      r._pl = null;
      const i = gdRecent.indexOf(r.key);
      if (i >= 0) gdRecent.splice(i, 1);
    }
  all();
  toast('Cleared ' + n + ' riff' + (n === 1 ? '' : 's') + ' from this device');
}
async function gdDel0(key) {
  try {
    const d = await idb();
    await new Promise(ok => {
      const t = d.transaction('kv', 'readwrite');
      t.objectStore('kv').delete(key);
      t.oncomplete = t.onerror = ok;
    });
  } catch (e) {}
}
function pfCount() {
  let n = 0,
    m = 0;
  for (const r of riffs.values())
    if (r.lazy?.startsWith('gd:')) {
      m++;
      if (gdHave.has(r.lazy.slice(3))) n++;
    }
  return [n, m];
}
navigator.connection?.addEventListener?.('change', pfPlan);
document.addEventListener('visibilitychange', pfPlan);
async function gdAdd(items, fresh) {
  if (!items.length) return;
  if ([...riffs.values()].some(r => r.demo)) {
    blocks = blocks.filter(b => !riffs.get(b.key)?.demo);
    for (const [k, r] of [...riffs]) if (r.demo) riffs.delete(k);
    undo = [];
    redo = [];
    setSel(null);
  }
  let bad = 0,
    added = 0;
  const used = new Set(blocks.map(b => b.key));
  if (pv) used.add(pv.k);
  for (const { id, c } of items) {
    const p = parse(c.name),
      old = riffs.get(p.key);
    if (c.ab || c.blob || c.a) gdHave.add(id);
    try {
      let buf = null;
      if (!c.meta || ((c.blob || c.ab) && ((fresh && !c.meta.pv) || c.meta.pv !== 2))) {
        buf = await gdDecode(c.ab ? c.ab.slice(0) : c.blob);
        c.meta = { dur: buf.duration, peaks: peaks({ buf }), pv: 2 };
        await kv('gd:' + id, c);
        for (const k of [...RB.cache.keys()]) if (k.startsWith(p.key + '@')) RB.cache.delete(k);
      }
      const bpm = old?.bpm ?? p.bpm ?? 120;
      riffs.set(p.key, {
        ...p,
        bpm,
        noBpm: old ? old.noBpm : !p.bpm,
        note: old?.note || '',
        buf: used.has(p.key) ? buf || (old?.lazy === 'gd:' + id && !fresh ? old.buf : null) : null,
        dur: c.meta.dur,
        peaks: c.meta.peaks,
        pv: c.meta.pv,
        lazy: 'gd:' + id,
        bars: old?.bars ?? guessBars(c.meta.dur, bpm)
      });
      if (buf && used.has(p.key)) gdTouch(p.key);
      added++;
    } catch (e) {
      bad++;
    }
  }
  if (!blocks.length && !sel) cursor = 0;
  all();
  save();
  if (fresh || bad)
    toast(
      added +
        ' riff' +
        (added === 1 ? '' : 's') +
        ' from Drive' +
        (bad ? ', ' + bad + ' could not be read' : '')
    );
}
