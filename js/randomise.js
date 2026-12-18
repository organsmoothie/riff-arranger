/* The dice and Randomise.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* the dice remember what they rolled lately (this device): a riff rolled in the last ~half of the library comes up much less, fading back in */
let rolled = [];
try {
  rolled = JSON.parse(localStorage.getItem('riffArranger.recent') || '[]').map(String);
} catch (e) {}
function recW(k) {
  const i = rolled.lastIndexOf(k);
  if (i < 0) return 1;
  const age = rolled.length - 1 - i,
    R = Math.max(4, Math.min(80, Math.round(riffs.size * 0.5)));
  return age >= R ? 1 : 0.04 + 0.96 * (age / R) ** 2;
}
function recAdd(ks) {
  for (const k of [].concat(ks)) {
    if (!k) continue;
    const i = rolled.indexOf(k);
    if (i >= 0) rolled.splice(i, 1);
    rolled.push(k);
  }
  if (rolled.length > 200) rolled = rolled.slice(-200);
  try {
    localStorage.setItem('riffArranger.recent', JSON.stringify(rolled));
  } catch (e) {}
}
function wpick(arr, prev, f, g) {
  const w = arr.map(
    x => (opt.smooth && prev != null ? Math.exp(-Math.abs(f(x) - prev) / 12) : 1) * (g ? g(x) : 1)
  );
  let s = w.reduce((a, b) => a + b, 0) * Math.random();
  for (let i = 0; i < arr.length; i++) if ((s -= w[i]) <= 0) return i;
  return arr.length - 1;
}
const shuf = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const wrand = (arr, w) => {
  const ws = arr.map(w);
  let t = ws.reduce((a, b) => a + b, 0) * Math.random();
  for (let i = 0; i < arr.length; i++) if ((t -= ws[i]) <= 0) return arr[i];
  return arr.at(-1);
};
const newReps = () => (opt.reps ? [1, 2, 2, 4][Math.floor(Math.random() * 4)] : 1);
// roll only the selected run (a section from the Riffs box dice): same options, same number of riffs, section name kept
let rLen = null; // riff count while the prompt rolls just the selection
function randomiseSel() {
  const sb = selBlocks();
  if (!sb.length) return;
  const i0 = blocks.indexOf(sb[0]),
    i1 = blocks.indexOf(sb.at(-1)),
    full = blocks,
    h = full[i0],
    len = opt.len,
    LL = layout().L,
    b0 = LL[i0].bt,
    keep = [];
  for (let j = i0; j <= i1; j++) (full[j].sx || []).forEach(x => keep.push([x, LL[j].bt + (x.so || 0) - b0]));
  push();
  blocks = full.slice(i0, i1 + 1).map(b => b);
  opt.len = rLen ?? blocks.length;
  try {
    randomise(true);
  } finally {
    opt.len = len;
  }
  const out = blocks;
  blocks = full;
  out.forEach(b => delete b.sx);
  keep.forEach(([x, o]) => {
    if (o) x.so = r4(o);
    else delete x.so;
    (out[0].sx ||= []).push(x);
  });
  if (out[0] !== h) {
    if (h.gap) {
      out[0].gap = h.gap;
      if (out.includes(h)) delete h.gap;
    }
  }
  blocks.splice(i0, i1 - i0 + 1, ...out);
  ms = new Set(out.map(b => b.id));
  sel = out.at(-1).id;
  anchor = out[0].id;
  prune();
  all();
  save();
}
/* starter sections for a song that has none: Intro = the first 4 bars, Verse = from bar 5 on */
function defSecs() {
  if (!blocks.length) return;
  const S = secSpans(),
    { L, endBeat } = layout();
  if (S.length === 1 && S[0].s < 1e-6 && S[0].b.sec === 'Intro' && S[0].b.sl === 16) {
    if (endBeat > 16 + 1e-6) secPut({ sec: 'Verse' }, 16, L);
    return;
  } // a roll kept the Intro (on a locked riff) but lost the Verse
  if (S.length) return;
  if (endBeat > 16 + 1e-6) {
    secPut({ sec: 'Intro', sl: 16 }, 0, L);
    secPut({ sec: 'Verse' }, 16, L);
  } else secPut({ sec: 'Intro' }, 0, L);
}
function randomise(scope) {
  const keys = [...riffs.keys()].filter(diceOk);
  if (!keys.length) return;
  const G = tempoGroups(1),
    gi = new Map();
  G.forEach((g, i) => g.keys.forEach(k => gi.set(k, i)));
  if (!scope) {
    push();
    autoZoom.hard = 1;
  }
  if (!scope && opt.mode === 'new' && loadedId) {
    loadedId = null;
    $('#songName').value = '';
    renderSongs();
  }
  if (opt.mode === 'shuffle') {
    const bag = blocks.filter(b => !b.locked);
    let order;
    if (opt.smooth) {
      const by = new Map();
      for (const b of shuf(bag.slice())) {
        const g = gi.get(b.key);
        if (!by.has(g)) by.set(g, []);
        by.get(g).push(b);
      }
      let gs = shuf([...by.keys()]);
      const fl = blocks.find(b => b.locked);
      if (fl && by.has(gi.get(fl.key)) && blocks[0] === fl)
        gs = [gi.get(fl.key), ...gs.filter(g => g !== gi.get(fl.key))];
      order = gs.flatMap(g => by.get(g));
    } else order = shuf(bag.slice());
    blocks = blocks.map(b => (b.locked ? b : order.shift()));
  } else {
    let n = opt.len;
    blocks.forEach((b, i) => {
      if (b.locked) n = Math.max(n, i + 1);
    });
    const used = new Set(blocks.filter(b => b.locked).map(b => b.key)),
      out = [];
    const avail = g => G[g].keys.filter(k => !(opt.once && used.has(k)));
    let cur = null,
      left = 0;
    for (let i = 0; i < n; i++) {
      const lb = blocks[i] && blocks[i].locked ? blocks[i] : null;
      if (lb) {
        out.push(lb);
        if (opt.smooth && gi.get(lb.key) !== cur) {
          cur = gi.get(lb.key);
          left = 2;
        } else left--;
        continue;
      }
      let pool;
      if (opt.smooth) {
        const others = G.map((g, j) => j).filter(j => j !== cur && (!opt.once || avail(j).length));
        if (cur == null || left <= 0 || (opt.once && !avail(cur).length && others.length)) {
          // a tempo change: favour bigger and less-visited groups
          const c = others.length ? others : [cur ?? 0];
          cur = wrand(c, j => (opt.once ? avail(j) : G[j].keys).reduce((a, k) => a + recW(k), 0) + 0.5);
          const size = opt.once ? avail(cur).length : G[cur].keys.length;
          left = opt.once
            ? Math.min(5, Math.max(1, size))
            : 2 + Math.floor(Math.random() * Math.max(1, Math.min(4, size + 1)));
        }
        pool = avail(cur);
        if (!pool.length) pool = G[cur].keys;
        left--;
      } else {
        pool = keys.filter(k => !(opt.once && used.has(k)));
        if (!pool.length) pool = keys;
      }
      const last = out[out.length - 1]?.key,
        p2 = pool.filter(k => k !== last);
      if (p2.length) pool = p2;
      const k = wrand(pool, recW);
      used.add(k);
      out.push({ id: nid++, key: k, reps: newReps(), locked: false });
    }
    blocks = out;
    recAdd(out.filter(b => !b.locked).map(b => b.key));
  }
  if (opt.smooth) {
    // inside each tempo section, keep exact tempos together (110,110,115 not 110,115,110)
    let i = 0;
    while (i < blocks.length) {
      let j = i;
      while (
        j + 1 < blocks.length &&
        !blocks[j + 1].locked &&
        !blocks[i].locked &&
        gi.get(blocks[j + 1].key) === gi.get(blocks[i].key)
      )
        j++;
      if (j > i) {
        const dir = i > 0 && bpmOf(blocks[i - 1].key) > bpmOf(blocks[i].key) ? -1 : 1;
        const run = blocks.slice(i, j + 1).sort((a, b) => dir * (bpmOf(a.key) - bpmOf(b.key)));
        blocks.splice(i, run.length, ...run);
      }
      i = j + 1;
    }
  }
  if (scope) return;
  /* no starter sections: the section lane starts blank with a + Section button (the user asked) */
  prune();
  all();
  save();
  const ch = tempoChanges();
  toast(ch ? ch + ' tempo change' + (ch > 1 ? 's' : '') : 'One tempo all the way');
}
function tempoChanges() {
  let c = 0;
  for (let i = 1; i < blocks.length; i++) if (eb(blocks[i]) !== eb(blocks[i - 1])) c++;
  return c;
}
function swap() {
  const i = blocks.findIndex(b => b.id === sel);
  if (i < 0) return;
  const b = blocks[i];
  const pool = swapPool(b);
  if (!pool.length) {
    toast(fAct() ? 'No other riffs match the filters' : 'Add another riff to swap with');
    return;
  }
  const k = diceTake(b.id, pool, swapPick(b));
  recAdd(k);
  audSet(b, k); // the next pick was chosen (and loaded) ahead, see pfRun
}
