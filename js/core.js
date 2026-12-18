/* Shared helpers, app state, icons, tempo and beat maths, undo, locked riffs.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
const $ = s => document.querySelector(s);
/* vendor code (Rubber Band, lamejs) loads on first use as text for a worker. Script tags (not fetch) so it works from file:// too. */
const VENDOR = {};
function vendor(k) {
  return (
    VENDOR[k] ||
    (VENDOR[k] = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'vendor/' + k + '.js';
      s.onload = () => ok(window.VENDOR_TXT[k]);
      s.onerror = () => {
        delete VENDOR[k];
        no(new Error('could not load ' + k));
      };
      document.head.appendChild(s);
    }))
  );
}
const esc = s =>
  String(s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null;
const ac = () => ctx || (ctx = new AC());
const riffs = new Map();
let blocks = [],
  sel = null,
  ms = new Set(),
  anchor = null,
  clip = [],
  pps = 40,
  cursor = 0,
  nid = 1,
  undo = [],
  redo = [],
  songs = {},
  playing = null,
  starts = [];
const opt = {
  mode: 'new',
  len: 8,
  smooth: true,
  reps: false,
  once: true,
  click: false,
  ring: false,
  loop: false,
  countIn: false,
  grid: 1
};
let songNotes = '';
const LS = 'riffArranger.v1';
const noteWrap = document.getElementById('selNoteWrap');
let favs = { liked: [], lists: [] };
const ICONS = {
  filter: '<path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  sliders:
    '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  play: '<path class="f" d="M7 4.5v15l12.5-7.5z"/>',
  pause: '<path class="f" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/>',
  stop: '<path class="f" d="M5.5 5.5h13v13h-13z"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
  metro: '<path d="M9.5 3h5l4 18h-13z"/><path d="M12 16l6.5-10"/><path d="M6 17h12"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  fit: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  tmap: '<path d="M3 19h5v-7h5V7h8"/><path d="M3 4v15"/>',
  keys: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  filePlus:
    '<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M12 12v6M9 15h6"/>',
  folder: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  folderPlus:
    '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M12 11v6M9 14h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  dup: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 011-1h11M14.5 11.5v6M11.5 14.5h6"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 011-1h11"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6"/>',
  save: '<path d="M5 3h11l5 5v11a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M7 3v5h8M7 21v-7h10v7"/>',
  up: '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>',
  move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  sel: '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 3"/>',
  share:
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  swap: '<path d="M4 8h14l-4-4"/><path d="M20 16H6l4 4"/>',
  grid: '<path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle class="f" cx="8" cy="8" r="1.6"/><circle class="f" cx="16" cy="8" r="1.6"/><circle class="f" cx="12" cy="12" r="1.6"/><circle class="f" cx="8" cy="16" r="1.6"/><circle class="f" cx="16" cy="16" r="1.6"/>'
};
ICONS.wave = '<path d="M3 12h2M7 8v8M11 4v16M15 7v10M19 10v4M21 12h0"/>';
const I = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
document.querySelectorAll('[data-ic]').forEach(el => el.insertAdjacentHTML('afterbegin', I(el.dataset.ic)));
let freshId =
  null; /* a clip just added with the + after the last riff: riff changes apply in place while it stays selected */
function setSel(id) {
  if (id !== freshId) freshId = null;
  sel = id;
  anchor = id;
  selSec = null;
  ms = new Set(id != null ? [id] : []);
}
function prune() {
  ms = new Set([...ms].filter(id => blocks.some(b => b.id === id)));
  if (!ms.has(sel)) sel = ms.size ? [...ms].at(-1) : null;
}

const fmt = b => (Number.isInteger(b) ? String(b) : b.toFixed(1));
const TC = [
  [60, [150, 160, 172]],
  [95, [214, 196, 158]],
  [125, [255, 122, 48]],
  [160, [226, 44, 40]],
  [210, [255, 66, 96]]
];
const col = b => {
  let i = 0;
  while (i < TC.length - 2 && b > TC[i + 1][0]) i++;
  const [b0, c0] = TC[i],
    [b1, c1] = TC[i + 1],
    t = Math.min(1, Math.max(0, (b - b0) / (b1 - b0)));
  return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(',')})`;
};
/* tempo maps: [[riff beat, bpm], ...] starting at beat 0 */
function tsec(tm, q) {
  let s = 0;
  for (let i = 0; i < tm.length; i++) {
    const a = tm[i][0],
      z = i + 1 < tm.length ? tm[i + 1][0] : Infinity;
    if (q <= a) break;
    s += ((Math.min(q, z) - a) * 60) / tm[i][1];
  }
  return s;
}
function tbeat(tm, s) {
  let acc = 0;
  for (let i = 0; i < tm.length; i++) {
    const a = tm[i][0],
      z = i + 1 < tm.length ? tm[i + 1][0] : Infinity,
      d = ((z - a) * 60) / tm[i][1];
    if (s <= acc + d + 1e-9 || i === tm.length - 1) return a + ((s - acc) * tm[i][1]) / 60;
    acc += d;
  }
  return 0;
}
const rlen = r => (r.tmap ? tsec(r.tmap, r.bars * 4) : (r.bars * 240) / r.bpm);
const TOUCH = () => matchMedia('(hover:none) and (pointer:coarse)').matches,
  tapTxt = (d, t) => (TOUCH() ? t : d); // phones/tablets: no keyboard, no right-click
const eb = b => b.bpm || b.src || riffs.get(b.key)?.bpm || 120;
const rsrc = b => b.src || riffs.get(b.key)?.bpm || 120;
function cx(r) {
  return !!r?.rec?.b?.length;
} // a container: a consolidated riff or a collection, played from its clips (see leafClips)// a cut clip can carry its own source tempo (b.src)
const boff = b => {
  const RB = rbt(b),
    o = b.off || 0;
  return o >= 0 && o < rab(b) - 1e-4 ? o : ((o % RB) + RB) % RB;
};
/* audio beats: a recording can run past its last whole bar (a tail). A clip that does not wrap can play into it (per = how riff beats wrap for this clip). */
const rab = b => {
  const r = riffs.get(b.key),
    RB = rbt(b);
  if (!r || r.tmap) return RB;
  const d = r.buf?.duration || r.dur;
  if (!d) return RB;
  const A = Math.floor(((d * rsrc(b)) / 60) * 4 + 1e-3) / 4;
  return A >= RB + 1 ? A : RB;
}; // tails under a beat are just ring-out
const per = b => {
  const A = rab(b);
  return boff(b) + clen(b) <= A + 1e-4 ? A : rbt(b);
};
const rbt = b => {
    const r = riffs.get(b.key);
    return r ? r.bars * 4 * (b.src ? b.src / r.bpm : 1) : 4;
  },
  clen = b => b.cl || rbt(b),
  cph = b => {
    const c = clen(b);
    return (((b.ph || 0) % c) + c) % c;
  },
  nbt = b => clen(b) * b.reps;
// tempo changes inside a block, as [beat into the block, bpm]: one entry, or several for a consolidated clip that kept its tempo map (r.tmap, riff beats)
function tchanges(b) {
  const r = riffs.get(b.key),
    bp = eb(b);
  if (!r?.tmap) return [[0, bp]];
  const f = bp / r.bpm,
    tm = r.tmap,
    at = q => {
      let v = tm[0][1];
      for (const [x, t] of tm) if (x <= q + 1e-6) v = t;
      return v;
    },
    out = [],
    add = (p, t) => {
      t = Math.round(t * f * 1000) / 1000;
      if (!out.length || out.at(-1)[1] !== t) out.push([p, t]);
    };
  const RB = rbt(b),
    k = rsrc(b) / r.bpm,
    CL = clen(b),
    NB = nbt(b),
    o0 = boff(b),
    h0 = cph(b);
  let p = 0;
  while (p < NB - 1e-6) {
    const pc = (h0 + p) % CL,
      q = (o0 + pc) % RB,
      len = Math.min(RB - q, CL - pc, NB - p);
    add(p, at(q / k));
    for (const [x0, t] of tm) {
      const x = x0 * k;
      if (x > q + 1e-6 && x < q + len - 1e-6) add(p + x - q, t);
    }
    p += len;
  }
  return out;
}
const segLen = b => {
  const r = riffs.get(b.key);
  return r ? (clen(b) * 60) / eb(b) : 0;
};
const blen = b => (riffs.get(b.key)?.tmap ? bTime(b, nbt(b)) : segLen(b) * b.reps);
/* time inside a block. tchanges() gives its tempo pieces; a consolidated clip (r.tmap) has several, everything else one */
function bTime(b, p) {
  const ch = tchanges(b);
  let s = 0;
  for (let i = 0; i < ch.length; i++) {
    const a = ch[i][0],
      z = i + 1 < ch.length ? ch[i + 1][0] : Infinity;
    if (p <= a) break;
    s += ((Math.min(p, z) - a) * 60) / ch[i][1];
  }
  return s;
}
function bBeat(b, s) {
  const ch = tchanges(b);
  let acc = 0;
  for (let i = 0; i < ch.length; i++) {
    const a = ch[i][0],
      z = i + 1 < ch.length ? ch[i + 1][0] : Infinity,
      d = ((z - a) * 60) / ch[i][1];
    if (s <= acc + d + 1e-9 || i === ch.length - 1) return a + ((s - acc) * ch[i][1]) / 60;
    acc += d;
  }
  return 0;
}
function bTempoAt(b, p) {
  const ch = tchanges(b);
  let v = ch[0][1];
  for (const [a, t] of ch) if (a <= p + 1e-9) v = t;
  return v;
}
function osec(b, q) {
  const r = riffs.get(b.key),
    src = rsrc(b);
  if (!r?.tmap) return (q * 60) / src;
  const k = src / r.bpm,
    tm = r.tmap;
  let s = 0;
  for (let i = 0; i < tm.length; i++) {
    const a = tm[i][0] * k,
      z = i + 1 < tm.length ? tm[i + 1][0] * k : Infinity;
    if (q <= a) break;
    s += ((Math.min(q, z) - a) * 60) / (tm[i][1] * k);
  }
  return s;
} // riff audio seconds at riff beat q
const tlist = b => {
    const ch = tchanges(b);
    return ch.length > 1 ? [...new Set(ch.map(c => c[1]))] : [eb(b)];
  },
  tstr = b => tlist(b).map(fmt).join(' → '),
  rtstr = r => (r.tmap ? [...new Set(r.tmap.map(c => c[1]))].map(fmt).join(' → ') : fmt(r.bpm));
const bdata = b => {
  if (audOn(b)) {
    b = { ...b };
    audPut(b, aud.o);
  }
  const o = { key: b.key, reps: b.reps, locked: !!b.locked };
  if (b.off) o.off = b.off;
  if (b.cl) o.cl = b.cl;
  if (b.ph) o.ph = b.ph;
  if (b.src) o.src = b.src;
  if (b.muted) o.muted = true;
  if (b.bpm) o.bpm = b.bpm;
  if (b.sx?.length) o.sx = b.sx.map(x => ({ ...x }));
  if (b.sec) o.sec = b.sec;
  if (b.sn) o.sn = b.sn;
  if (b.note) o.note = b.note;
  if (b.gap) o.gap = b.gap;
  return o;
};
const bpmOf = k => riffs.get(k)?.bpm ?? 120;
const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
const guessBars = (dur, bpm) => Math.max(1, Math.floor((dur * bpm) / 240 + 0.1));
/* gaps: b.gap = silent beats before a part, counted at the tempo that is running (the part before it, or its own for the first) */
const gapTempo = i => eb(blocks[i - 1] || blocks[i]);
function layout() {
  let t = 0,
    bt = 0;
  const L = [];
  blocks.forEach((b, i) => {
    const g = b.gap || 0;
    t += (g * 60) / gapTempo(i);
    bt += g;
    const r = riffs.get(b.key),
      nb = nbt(b),
      len = blen(b);
    L.push({ t, bt, len, beats: nb, bpm: eb(b) });
    t += len;
    bt += nb;
  });
  return { L, end: t, endBeat: bt };
}
const songLen = () => layout().end;
function beatAt(s) {
  const { L } = layout();
  let pe = 0,
    pb = 0,
    bpm = L[0]?.bpm || 120;
  for (let i = 0; i < L.length; i++) {
    const x = L[i],
      gt = gapTempo(i);
    if (s < x.t) return { beat: pb + ((s - pe) * gt) / 60, bpm: gt, i };
    if (s < x.t + x.len) {
      const p = bBeat(blocks[i], s - x.t);
      return { beat: x.bt + p, bpm: bTempoAt(blocks[i], p), i };
    }
    pe = x.t + x.len;
    pb = x.bt + x.beats;
    bpm = x.bpm;
  }
  return { beat: pb + ((s - pe) * bpm) / 60, bpm, i: -1 };
}
const bbs = (B, len) => {
  B = Math.round(Math.max(0, B) * 1000) / 1000;
  const br = Math.floor(B / 4),
    bt = Math.floor(B % 4),
    sx = Math.floor((B % 1) * 4);
  return len ? `${br}. ${bt}. ${sx}` : `${br + 1}. ${bt + 1}. ${sx + 1}`;
};
const barLbl = B => {
  const br = Math.floor(B / 4 + 1e-6) + 1,
    rem = B - (br - 1) * 4;
  return rem > 1e-3 ? br + '.' + (Math.round(rem * 4) / 4 + 1) : String(br);
};
function setGap(x, g) {
  g = Math.round(g * 1000) / 1000;
  if (g > 1e-3) x.gap = g;
  else delete x.gap;
}

function parse(fname) {
  const base = fname.replace(/\.[^.]+$/, '').trim();
  const b = base.match(/(\d+(?:\.\d+)?)\s*bpm/i);
  const n = base.match(/riff\s*#?\s*(\d+)/i);
  const rest = base.replace(/(\d+(?:\.\d+)?)\s*bpm/i, '').trim();
  return {
    key: base.toLowerCase().replace(/\s+/g, ' '),
    file: fname,
    label: n ? 'Riff ' + n[1] : rest || base,
    num: n ? +n[1] : null,
    bpm: b ? +b[1] : null
  };
}

function save() {
  try {
    localStorage.setItem(
      LS,
      JSON.stringify({
        riffs: [...riffs.values()].map(r => ({
          key: r.key,
          file: r.file,
          label: r.label,
          num: r.num,
          bpm: r.bpm,
          bars: r.bars,
          demo: !!r.demo,
          noBpm: !!r.noBpm,
          note: r.note || '',
          ...(r.tmap ? { tmap: r.tmap } : {}),
          ...(r.rec ? { rec: r.rec } : {}),
          ...(r.ts ? { ts: r.ts } : {})
        })),
        blocks: blocks.map(bdata),
        opt,
        songs,
        favs,
        tfix,
        bfix,
        tmfix,
        pps,
        songNotes,
        songName: $('#songName')?.value || '',
        loadedId
      })
    );
  } catch (e) {}
}

function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.style.display = 'block';
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (el.style.display = 'none'), 2600);
}

/* ---------- undo ---------- */
const snap = () => {
  const b = aud && blocks.find(x => x.id === aud.id),
    n = b && audGet(b);
  if (b) audPut(b, aud.o);
  try {
    return snap0();
  } finally {
    if (b) audPut(b, n);
  }
}; // a riff being tried isn't kept
const snap0 = () =>
  JSON.stringify({
    b: blocks,
    r: [...riffs.values()].map(r => [r.key, r.bpm, r.bars]),
    s: [...ms],
    sel,
    anchor
  });
/* locked riffs: nothing edits them (tempo, length, trims, swaps, splits, moves, deletes); mute, notes and unlock still work. push() notes each locked riff's clip, all() puts back anything an edit changed */
const LKF = ['key', 'reps', 'off', 'cl', 'ph', 'bpm', 'src'];
let lkSnap = null;
function lkMsg() {
  const n = performance.now();
  if (n - (lkMsg.t || 0) < 1500) return;
  lkMsg.t = n;
  toast('Locked. Unlock it to change it.');
}
function lkAny(bs) {
  if (bs.some(b => b?.locked)) {
    lkMsg();
    return true;
  }
  return false;
}
function lkGuard() {
  const S = lkSnap;
  lkSnap = null;
  if (!S) return;
  let n = 0;
  blocks.forEach(b => {
    const o = S.get(b.id);
    if (!o || !b.locked) return;
    if (LKF.some(f => (b[f] ?? null) !== (o[f] ?? null))) {
      LKF.forEach(f => {
        if (o[f] == null) delete b[f];
        else b[f] = o[f];
      });
      n++;
    }
  });
  if (n) lkMsg();
}
function push() {
  lkSnap = new Map(
    blocks.filter(b => b.locked).map(b => [b.id, Object.fromEntries(LKF.map(f => [f, b[f] ?? null]))])
  );
  undo.push(snap());
  aud = null;
  if (undo.length > 150) undo.shift();
  redo = [];
}
function restore(s) {
  const o = JSON.parse(s);
  blocks = o.b;
  for (const [k, bpm, bars] of o.r) {
    const r = riffs.get(k);
    if (r) {
      r.bpm = bpm;
      r.bars = bars;
    }
  }
  blocks = blocks.filter(b => riffs.has(b.key));
  if (o.s) {
    ms = new Set(o.s);
    sel = o.sel;
    anchor = o.anchor;
  }
  prune();
  if (!playing && ms.size) cursor = startOf(firstSel());
  all();
}
function doUndo() {
  lkSnap = null;
  if (aud) return audUndo();
  if (!undo.length) return;
  redo.push(snap());
  restore(undo.pop());
}
function doRedo() {
  lkSnap = null;
  audRevert();
  if (!redo.length) return;
  undo.push(snap());
  restore(redo.pop());
}
