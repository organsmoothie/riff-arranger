/* Timeline editing by pointer: grid placement, clip edges, cut line, drag, pinch state.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* free placement on the grid. Parts snap to the ruler's grid (bar lines for Bar), the other parts keep their bar position,
   and an overlap pushes the parts after it along until a gap takes up the push. A selection moves as one group. */
function planPlace(ids, t, grid, bpm0, len) {
  const lay = layout().L,
    set = new Set(ids),
    others = [];
  blocks.forEach((x, k) => {
    if (!set.has(x.id))
      others.push({ b: x, t: lay[k].t, len: lay[k].len, bt: lay[k].bt, beats: lay[k].beats });
  });
  let j = others.findIndex(o => t < o.t + o.len / 2);
  if (j < 0) j = others.length;
  const pv = others[j - 1],
    pe = pv ? pv.t + pv.len : 0,
    pb = pv ? pv.bt + pv.beats : 0,
    first = blocks.find(x => set.has(x.id));
  const beat = 60 / (pv ? eb(pv.b) : bpm0 || (first ? eb(first) : 120));
  const B = pb + (t - pe) / beat,
    Bs = Math.round(B / grid) * grid;
  let gap = Math.max(0, Bs - pb);
  if (gap < 1e-6) gap = 0;
  const gl = ids.length
    ? (() => {
        const g = blocks.filter(x => set.has(x.id)),
          f = lay[blocks.indexOf(g[0])],
          z = lay[blocks.indexOf(g.at(-1))];
        return z.t + z.len - f.t;
      })()
    : len || 0;
  const nx = others[j],
    t2 = pe + gap * beat,
    touchNext = nx && Math.abs(t2 + gl - nx.t) < 0.02;
  return { j, gap, t: t2, ripple: gap === 0 || touchNext, touchNext: !!touchNext && gap !== 0 };
}
function place(grp, p, isNew) {
  if (!Array.isArray(grp)) grp = [grp];
  const lay = layout().L,
    keep = new Map(blocks.map((x, k) => [x.id, lay[k].bt])),
    before = JSON.stringify(blocks.map(b => [b.id, b.gap || 0]));
  const rel = grp.map((b, k) =>
    k && keep.has(b.id) ? Math.max(0, keep.get(b.id) - (keep.get(grp[k - 1].id) + nbt(grp[k - 1]))) : null
  );
  const old = blocks.slice(),
    oldGaps = blocks.map(b => b.gap);
  blocks = blocks.filter(b => !grp.includes(b));
  blocks.splice(p.j, 0, ...grp);
  setGap(grp[0], p.gap);
  for (let k = 1; k < grp.length; k++) if (rel[k] != null) setGap(grp[k], rel[k]);
  if (p.ripple) {
    // dropped against a clip: insert there, close the hole it left, push what follows
    if (p.touchNext) {
      const nx = blocks[p.j + grp.length];
      if (nx) {
        setGap(grp[0], nx.gap || 0);
        delete nx.gap;
      }
    }
  } else
    for (let k = 0; k < blocks.length; k++) {
      const x = blocks[k];
      if (grp.includes(x) || !keep.has(x.id)) continue;
      const L2 = layout().L,
        pb = k ? L2[k - 1].bt + L2[k - 1].beats : 0,
        g = Math.max(0, keep.get(x.id) - pb);
      if (Math.abs(g - (x.gap || 0)) > 1e-4) setGap(x, g);
    }
  if (!isNew && JSON.stringify(blocks.map(b => [b.id, b.gap || 0])) === before) return false;
  const now = blocks,
    nowGaps = blocks.map(b => b.gap);
  blocks = old;
  blocks.forEach((b, k) => {
    if (oldGaps[k] == null) delete b.gap;
    else b.gap = oldGaps[k];
  });
  push();
  blocks = now;
  blocks.forEach((b, k) => {
    if (nowGaps[k] == null) delete b.gap;
    else b.gap = nowGaps[k];
  });
  return true;
}
const gridOf = e => (e.shiftKey ? 0.25 : opt.grid);
/* clip edges: drag to trim or extend (the audio loops past its end). At an edge two riffs share, the middle moves the boundary; just left or right of it resizes that riff only. */
const r4 = v => Math.round(v * 1e4) / 1e4;
function setOff(b, v) {
  const RB = rbt(b);
  v = r4(v);
  if (!(v >= 0 && v < rab(b) - 1e-4)) v = r4(((v % RB) + RB) % RB);
  if (v > 1e-4 && RB - v > 1e-4) b.off = v;
  else delete b.off;
}
/* clips: a clip plays cl beats of its riff from off, looped reps times, starting ph beats into the loop. clipOf/clipSet keep it in that form. */
const clipOf = b => ({ off: boff(b), cl: clen(b), ph: cph(b), RB: rbt(b), AB: rab(b), reps: b.reps });
function clipSet(b, c) {
  setOff(b, c.off);
  const cl = r4(c.cl);
  if (Math.abs(cl - c.RB) > 1e-4) b.cl = cl;
  else delete b.cl;
  const ph = r4(((c.ph % cl) + cl) % cl);
  if (ph > 1e-4 && cl - ph > 1e-4) b.ph = ph;
  else delete b.ph;
  b.reps = r4(c.reps);
}
// the part of clip o that plays from beat s for len beats, as a clip of its own: one pass (×1) when it is one stretch of the riff
function subClip(o, s, len) {
  const ps = (((o.ph + s) % o.cl) + o.cl) % o.cl,
    m = o.cl % o.RB,
    whole = m < 1e-4 || o.RB - m < 1e-4;
  if (whole || ps + len <= o.cl + 1e-4)
    return { off: o.off + ps, cl: len, ph: 0, RB: o.RB, AB: o.AB, reps: 1 };
  return { off: o.off, cl: o.cl, ph: ps, RB: o.RB, reps: len / o.cl };
}
/* a single stretch of the riff (a cut clip played once) grows back into the recording first, and only loops (the whole riff) past its ends */
const stretch1 = o => o.reps <= 1 + 1e-4 && o.ph < 1e-4 && o.off + o.cl <= (o.AB || o.RB) + 1e-4;
function resizeEnd(o, NB) {
  if (NB > o.cl + 1e-4 && stretch1(o)) {
    if (o.off + NB <= (o.AB || o.RB) + 1e-4) return { ...o, cl: NB, reps: 1 };
    return { off: 0, cl: o.RB, ph: o.off, RB: o.RB, reps: NB / o.RB };
  }
  return NB > o.cl + 1e-4 ? { ...o, reps: NB / o.cl } : subClip(o, 0, NB);
}
function resizeStart(o, D) {
  const NB = o.cl * o.reps - D;
  if (D < 0 && stretch1(o)) {
    if (o.off + D >= -1e-4) return { ...o, off: o.off + D, cl: o.cl - D, reps: 1 };
    return { off: 0, cl: o.RB, ph: (((o.off + D) % o.RB) + o.RB) % o.RB, RB: o.RB, reps: NB / o.RB };
  }
  if (D < 0 && Math.abs(o.reps - 1) < 1e-4 && o.ph < 1e-4)
    return { ...o, off: o.off + D, cl: o.cl - D, reps: 1 };
  return NB > o.cl + 1e-4 || D < 0 ? { ...o, ph: o.ph + D, reps: NB / o.cl } : subClip(o, D, NB);
}
const edg = document.createElement('div');
edg.id = 'edg';
inner.appendChild(edg);
const EDGES = false; // clip-edge trimming on the timeline is off: trim in the Riffs mini timeline
function edgeAt(e) {
  if (!EDGES || !blocks.length || e.pointerType === 'touch') return null;
  /* touch trims in the mini timeline, not on the clip edges */ const tc = e.pointerType === 'touch',
    T = tc ? 16 : 7,
    x = e.clientX - inner.getBoundingClientRect().left,
    { L } = layout(); // on touch: only the edges of selected riffs
  for (let i = 0; i < blocks.length; i++) {
    const S = L[i].t * pps,
      E = S + L[i].len * pps,
      Z = Math.min(T, (E - S) / 4),
      nx = L[i + 1],
      shared = nx && !blocks[i + 1].gap && Math.abs(nx.t * pps - E) < 1;
    if (tc && !ms.has(blocks[i].id) && !(shared && ms.has(blocks[i + 1].id))) continue;
    if (shared && Math.abs(x - E) <= T) {
      const d = x - E;
      return Math.abs(d) <= (tc ? 6 : 2.5) ? { m: 'both', i } : d < 0 ? { m: 'R', i } : { m: 'L', i: i + 1 };
    }
    if (x >= E - Z && x <= E + 3) return { m: 'R', i };
    if (x >= S - 3 && x <= S + Z) return { m: 'L', i };
  }
  return null;
}
function edgeShow(h) {
  lane.classList.toggle('rz', !!h && h.m !== 'both');
  lane.classList.toggle('rzb', h?.m === 'both');
  if (!h) {
    edg.style.display = 'none';
    return;
  }
  const L = layout().L,
    x = (h.m === 'R' ? L[h.i].t + L[h.i].len : h.m === 'L' ? L[h.i].t : L[h.i + 1].t) * pps;
  edg.className = h.m === 'both' ? 'both' : '';
  edg.style.top = lane.offsetTop + 'px';
  edg.style.left = x + 'px';
  edg.style.display = 'block';
}
function edgeGrab(h, e) {
  const L = layout().L,
    a = blocks[h.i],
    c = blocks[h.i + 1];
  return {
    ...h,
    cx: e.clientX,
    on: false,
    bt: L[h.i].bt,
    nb: L[h.i].beats,
    gap: a.gap || 0,
    ca: clipOf(a),
    ngap: c?.gap || 0,
    btc: L[h.i + 1]?.bt,
    nbc: L[h.i + 1]?.beats,
    cc: c ? clipOf(c) : null
  };
}
function edgeMove(eg, e) {
  if (!eg.on) {
    if (Math.abs(e.clientX - eg.cx) < 3) return;
    eg.on = true;
    push();
  }
  const g = gridOf(e),
    sn = v => Math.round(v / g) * g,
    a = blocks[eg.i],
    c = blocks[eg.i + 1],
    dB = (((e.clientX - eg.cx) / pps) * eb(eg.m === 'both' ? c : a)) / 60;
  if (eg.m === 'R') {
    const S = eg.bt;
    let E = sn(S + eg.nb + dB);
    E = Math.max(S + Math.min(g, eg.nb), E);
    const NB = E - S;
    clipSet(a, resizeEnd(eg.ca, NB));
    if (c) setGap(c, Math.max(0, eg.ngap + eg.nb - NB));
  } else if (eg.m === 'L') {
    const S0 = eg.bt;
    let S = sn(S0 + dB);
    S = Math.min(S, S0 + eg.nb - Math.min(g, eg.nb));
    const D = S - S0;
    clipSet(a, resizeStart(eg.ca, D));
    setGap(a, Math.max(0, eg.gap + D));
  } else {
    const X0 = eg.btc;
    let X = sn(X0 + dB);
    X = Math.min(Math.max(X, eg.bt + Math.min(g, eg.nb)), X0 + eg.nbc - Math.min(g, eg.nbc));
    const D = X - X0;
    clipSet(a, resizeEnd(eg.ca, eg.nb + D));
    clipSet(c, resizeStart(eg.cc, D));
  }
  renderTL();
  edgeShow(eg);
}
/* Alt: a grid-snapped cut line follows the cursor; Alt+click splits the riff under it */
const cutEl = document.createElement('div');
cutEl.id = 'cut';
inner.appendChild(cutEl);
let cutPt = null;
function cutAt(cx, g) {
  const t = Math.max(0, (cx - inner.getBoundingClientRect().left) / pps),
    { L } = layout();
  for (let i = 0; i < blocks.length; i++) {
    const x = L[i];
    if (t < x.t || t > x.t + x.len) continue;
    const b = blocks[i],
      X = Math.round((x.bt + bBeat(b, t - x.t)) / g) * g;
    return { i, X, t: x.t + bTime(b, X - x.bt), ok: X > x.bt + 1e-6 && X < x.bt + x.beats - 1e-6 };
  }
  return { i: -1, t };
}
function cutShow(on, shift) {
  inner.classList.toggle('cutting', !!on);
  if (!on || !cutPt) {
    cutEl.style.display = 'none';
    return;
  }
  const c = cutAt(cutPt, shift ? 0.25 : opt.grid);
  cutEl.className = c.ok ? 'on' : '';
  cutEl.style.left = c.t * pps + 'px';
  cutEl.style.display = 'block';
}
function splitAt(cx, g) {
  const c = cutAt(cx, g);
  if (!c.ok) return false;
  return splitBeat(c.i, c.X - layout().L[c.i].bt);
}
function splitBeat(i, D) {
  if (blocks[i]?.locked) {
    lkMsg();
    return false;
  }
  const b = blocks[i],
    L = layout().L[i],
    o = clipOf(b);
  if (!b || !(D > 1e-6 && D < L.beats - 1e-6)) return false;
  push();
  const nb = { ...bdata(b), id: nid++, locked: b.locked };
  delete nb.gap;
  delete nb.sx;
  clipSet(nb, subClip(o, D, L.beats - D));
  clipSet(b, subClip(o, 0, D));
  b.src = nb.src = rsrc(b); // halves of a cut are their own clips
  blocks.splice(i + 1, 0, nb);
  setSel(nb.id);
  all();
  save();
  return true;
}
inner.addEventListener('pointermove', e => {
  cutPt = e.clientX;
  cutShow(e.altKey, e.shiftKey);
});
inner.addEventListener('pointerleave', () => {
  cutPt = null;
  cutShow(false);
});
addEventListener('keydown', e => {
  if (e.key === 'Alt') {
    if (cutPt != null) e.preventDefault();
    cutShow(true, e.shiftKey);
  }
});
addEventListener('keyup', e => {
  if (e.key === 'Alt') {
    if (cutPt != null) e.preventDefault();
    cutShow(false);
  }
});
addEventListener('blur', () => cutShow(false));
const mqEl = document.createElement('div');
mqEl.id = 'mq';
inner.appendChild(mqEl);
let pinchOn = false,
  lastPT = 'mouse';
/* a pinch ends when its last finger lifts, but that touchend can be lost (the riff under the finger gets redrawn), which left drags blocked after zooming: a new first finger always clears it */
addEventListener(
  'pointerdown',
  e => {
    if (e.pointerType === 'touch' && e.isPrimary) pinchOn = false;
  },
  true
);
document.addEventListener(
  'pointerdown',
  e => {
    lastPT = e.pointerType;
  },
  true
);
const buzz = (ms = 8) => {
  if (lastPT === 'mouse') return;
  try {
    navigator.vibrate?.(ms);
  } catch (e) {}
}; // a short tap on phones that can
const tMode = e => (e.pointerType !== 'mouse' ? opt.tmode || 'move' : 'move'); // phone edit mode: move / cut / sel
const dTip = document.createElement('div');
dTip.id = 'dTip';
document.body.appendChild(dTip);
function tipAt(x, y, t) {
  if (t == null) {
    dTip.style.display = 'none';
    return;
  }
  dTip.textContent = t;
  dTip.style.left = x + 'px';
  dTip.style.top = y - (lastPT === 'mouse' ? 34 : 64) + 'px';
  dTip.style.display = 'block';
}
{
  let dg = null,
    moved = false,
    eg = null,
    mq = null,
    asE = null,
    asR = 0;
  const sc = $('#tlScroll');
  /* touch, Move mode: a swipe always scrolls; holding still for a moment picks up the riff (or the selected riff's edge) under the finger */
  let pend = null,
    held = false;
  const unpend = () => {
    if (pend) {
      clearTimeout(pend.h);
      pend = null;
    }
  };
  document.addEventListener(
    'touchmove',
    e => {
      if (held && e.cancelable) e.preventDefault();
    },
    { passive: false, capture: true }
  );
  const lockScroll = on => {
    sc.classList.toggle('held', on);
    document.body.classList.toggle('tl-held', on);
  }; // while a riff is held the timeline only moves by the edge auto-scroll
  /* holding a riff's edge: that riff gets an orange outline, the others dim, and the edge becomes a thick glowing bar that follows the finger */
  const trimLook = () => {
    if (!eg) return;
    edgeShow(eg);
    edg.classList.add('tch');
    lane.classList.add('trimming');
    const ids = eg.m === 'both' ? [blocks[eg.i]?.id, blocks[eg.i + 1]?.id] : [blocks[eg.i]?.id];
    lane.querySelectorAll('.blk').forEach(x => x.classList.toggle('trim', ids.includes(+x.dataset.id)));
  };
  const pickUp = () => {
    const p = pend;
    pend = null;
    if (!p) return;
    zoomFlush();
    held = true;
    lockScroll(true);
    buzz(18);
    if (p.h2) {
      eg = edgeGrab(p.h2, p.ev);
      eg.sl0 = sc.scrollLeft;
      eg.touch = true;
      try {
        lane.setPointerCapture(p.pid);
      } catch (_) {}
      trimLook();
      const b = blocks[eg.m === 'both' ? eg.i + 1 : eg.i];
      if (b) tipAt(p.x, p.y, 'Trim or loop · ' + rx(nbt(b) / 4) + ' bar' + (nbt(b) / 4 === 1 ? '' : 's'));
      return;
    }
    const id = p.id;
    if (!blocks.some(b => b.id === id)) return;
    if (!ms.has(id)) {
      setSel(id);
      if (!playing) cursor = startOf(id);
      sheet.quiet = true;
      try {
        all();
      } finally {
        sheet.quiet = false;
      }
    } // picking up a riff doesn't pop the Riffs sheet open
    const lay = layout().L,
      grp = ms.size > 1 ? blocks.filter(b => ms.has(b.id)) : [blocks.find(b => b.id === id)];
    const els = grp.map(b => ({
      el: lane.querySelector(`.blk[data-id="${b.id}"]`),
      t: lay[blocks.indexOf(b)].t
    }));
    dg = {
      grp,
      els,
      el: els.find(o => o.el)?.el,
      x: p.x,
      sl0: sc.scrollLeft,
      t0: els[0].t,
      on: false,
      pid: p.pid,
      p: null,
      touch: true
    };
    try {
      lane.setPointerCapture(p.pid);
    } catch (_) {}
    els.forEach(o => o.el?.classList.add('held'));
  };
  lane.addEventListener('pointerdown', e => {
    moved = false;
    const md = tMode(e);
    if (e.pointerType === 'touch' && md === 'move' && !e.button) {
      if (held) return;
      if (pend) {
        unpend();
        return;
      } // a second finger is a pinch
      const h = null,
        el = e.target.closest('.blk');
      if (!el) return;
      pend = {
        x: e.clientX,
        y: e.clientY,
        pid: e.pointerId,
        id: el ? +el.dataset.id : null,
        h2: h && h.i >= 0 ? h : null,
        ev: { clientX: e.clientX, clientY: e.clientY, pointerType: 'touch', shiftKey: false },
        h: setTimeout(pickUp, 450)
      };
      return;
    }
    if (((e.altKey && e.pointerType !== 'touch') || md === 'cut') && !e.button) {
      e.preventDefault();
      if (splitAt(e.clientX, gridOf(e))) {
        moved = true;
        buzz(14);
        if (md === 'cut') {
          setTMode('move');
          save();
        }
      }
      if (md !== 'cut') cutShow(true, e.shiftKey);
      return;
    } // the cut tool is one-shot: back to Move after a cut
    if (!e.button && md !== 'sel') {
      const ge = e.target.closest('.eg'),
        h = ge
          ? { m: ge.dataset.eg, i: blocks.findIndex(b => b.id === +ge.parentNode.dataset.id) }
          : edgeAt(e);
      if (h && h.i >= 0) {
        e.preventDefault();
        eg = edgeGrab(h, e);
        eg.sl0 = sc.scrollLeft;
        try {
          lane.setPointerCapture(e.pointerId);
        } catch (_) {}
        return;
      }
    }
    const el = e.target.closest('.blk');
    if ((!el || md === 'sel') && !e.button && (e.pointerType !== 'touch' || md === 'sel')) {
      mq = {
        x: e.clientX - inner.getBoundingClientRect().left,
        cx: e.clientX,
        y: e.clientY,
        base: e.shiftKey || e.ctrlKey || e.metaKey || md === 'sel' ? new Set(ms) : new Set(),
        on: false,
        pid: e.pointerId
      };
      return;
    }
    if (!el || e.button || (e.pointerType === 'touch' && !ms.has(+el.dataset.id))) return; // touch: drag a riff once it is selected
    const id = +el.dataset.id;
    if (!blocks.some(b => b.id === id)) return;
    const lay = layout().L;
    const grp =
      ms.has(id) && ms.size > 1 ? blocks.filter(b => ms.has(b.id)) : [blocks.find(b => b.id === id)];
    const els = grp.map(b => ({
      el: lane.querySelector(`.blk[data-id="${b.id}"]`),
      t: lay[blocks.indexOf(b)].t
    }));
    dg = {
      grp,
      els,
      el,
      x: e.clientX,
      sl0: sc.scrollLeft,
      t0: els[0].t,
      on: false,
      pid: e.pointerId,
      p: null
    };
  });
  /* Ctrl (or Cmd) held while dragging = duplicate; whatever it is when the mouse is released decides */
  const dupB = document.createElement('div');
  dupB.id = 'dupB';
  dupB.textContent = '+';
  document.body.appendChild(dupB);
  const dgUpd = () => {
    const gl = dg.els.at(-1).t + blen(dg.grp.at(-1)) - dg.t0,
      t = Math.max(0, dg.t0 + (dg.cx - dg.x + sc.scrollLeft - dg.sl0) / pps);
    dg.p = dg.ctrl
      ? planPlace([], t, dg.g, eb(dg.grp[0]), gl)
      : planPlace(
          dg.grp.map(b => b.id),
          t,
          dg.g
        );
    const d = dg.p.t - dg.t0;
    dg.els.forEach(o => {
      if (o.el) o.el.style.left = (o.t + d) * pps + 'px';
    });
    if (dg.lt !== dg.p.t) {
      if (dg.lt != null) buzz(4);
      dg.lt = dg.p.t;
    }
    tipAt(dg.cx, dg.cy, 'Bar ' + barLbl(beatAt(dg.p.t).beat));
    dg.gh.forEach(g => (g.style.display = dg.ctrl ? '' : 'none'));
    dupB.style.display = dg.ctrl ? 'block' : 'none';
    dupB.style.left = dg.cx + 'px';
    dupB.style.top = dg.cy + 'px';
    if (dg.p.ripple) {
      ins.style.left = (dg.p.touchNext ? dg.p.t + gl : dg.p.t) * pps + 'px';
      ins.style.display = 'block';
    } else ins.style.display = 'none';
  };
  const egUpd = e => {
    edgeMove(eg, { clientX: e.clientX + sc.scrollLeft - eg.sl0, shiftKey: e.shiftKey });
    const b = blocks[eg.m === 'both' ? eg.i + 1 : eg.i];
    if (!b) return;
    const k = nbt(b) + '|' + (b.gap || 0) + '|' + nbt(blocks[eg.i]);
    if (eg.lk !== k) {
      if (eg.lk != null) buzz(4);
      eg.lk = k;
    }
    if (eg.on || eg.touch)
      tipAt(
        e.clientX,
        e.clientY,
        eg.m === 'both'
          ? rx(nbt(blocks[eg.i]) / 4) + ' | ' + rx(nbt(b) / 4) + ' bars'
          : rx(nbt(b) / 4) + ' bar' + (nbt(b) / 4 === 1 ? '' : 's')
      );
  };
  const mqUpd = e => {
    const ir = inner.getBoundingClientRect(),
      cx = e.clientX - ir.left,
      x0 = Math.min(mq.x, cx),
      x1 = Math.max(mq.x, cx),
      y0 = Math.min(mq.y, e.clientY) - ir.top,
      y1 = Math.max(mq.y, e.clientY) - ir.top;
    Object.assign(mqEl.style, {
      left: x0 + 'px',
      top: y0 + 'px',
      width: x1 - x0 + 'px',
      height: y1 - y0 + 'px',
      display: 'block'
    });
    const L = layout().L,
      n = new Set(mq.base);
    blocks.forEach((b, i) => {
      const a = L[i].t * pps,
        z = (L[i].t + L[i].len) * pps;
      if (z > x0 && a < x1) n.add(b.id);
    }); /* box-select takes locked riffs too, so they can be duplicated; delete and move still leave them alone */
    ms = n;
    const ids = [...n];
    sel = ids.length ? ids.at(-1) : null;
    anchor = ids[0] ?? null;
    lane.querySelectorAll('.blk').forEach(x => x.classList.toggle('on', n.has(+x.dataset.id)));
  };
  /* hold near either side of the timeline while dragging and it keeps scrolling, faster the closer you are */
  const asTick = () => {
    asR = 0;
    const e = asE;
    if (!e || !(dg?.on || eg?.on || mq?.on)) return;
    const r = sc.getBoundingClientRect(),
      z = 48;
    let v = 0;
    if (e.clientX > r.right - z) v = Math.min(1, (e.clientX - (r.right - z)) / z) * 16;
    else if (e.clientX < r.left + z) v = -Math.min(1, (r.left + z - e.clientX) / z) * 16;
    if (v) {
      const s0 = sc.scrollLeft;
      sc.scrollLeft += v;
      if (sc.scrollLeft !== s0) {
        if (dg?.on) dgUpd();
        else if (eg?.on) egUpd(e);
        else if (mq?.on) mqUpd(e);
      }
    }
    asR = requestAnimationFrame(asTick);
  };
  const asGo = e => {
    asE = e;
    if (!asR) asR = requestAnimationFrame(asTick);
  };
  lane.addEventListener('pointermove', e => {
    if (!e.buttons && e.pointerType === 'mouse') zoomFlush();
    if (pend && Math.hypot(e.clientX - pend.x, e.clientY - pend.y) > 12) unpend();
    if (pinchOn) {
      if (dg || eg || mq) {
        if (dg) dg.els.forEach(o => o.el?.classList.remove('mv'));
        dg = eg = mq = null;
        moved = true;
        ins.style.display = 'none';
        dupB.style.display = 'none';
        mqEl.style.display = 'none';
        edgeShow(null);
        tipAt();
        all();
      }
      return;
    }
    if (eg) {
      if (!eg.on && Math.abs(e.clientX - eg.cx) >= 3) lane.classList.add('drg');
      egUpd(e);
      if (eg.touch) trimLook();
      if (eg.on) asGo(e);
      return;
    }
    if (mq) {
      if (!mq.on) {
        if (Math.hypot(e.clientX - mq.cx, e.clientY - mq.y) < 5) return;
        mq.on = true;
        try {
          lane.setPointerCapture(mq.pid);
        } catch (_) {}
      }
      mqUpd(e);
      asGo(e);
      return;
    }
    if (!dg) {
      const ge = e.target.closest?.('.eg');
      edgeShow(
        e.buttons || e.altKey
          ? null
          : ge
            ? { m: ge.dataset.eg, i: blocks.findIndex(b => b.id === +ge.parentNode.dataset.id) }
            : edgeAt(e)
      );
      return;
    }
    const dx = e.clientX - dg.x;
    if (!dg.on && !dg.touch && Math.abs(dx) < 5) return;
    if (!dg.on) {
      dg.on = true;
      try {
        dg.el.setPointerCapture(dg.pid);
      } catch (_) {}
      dg.gh = dg.els
        .filter(o => o.el)
        .map(o => {
          const g = o.el.cloneNode(true);
          g.classList.remove('on', 'mv');
          g.classList.add('ghost');
          g.removeAttribute('data-id');
          g.style.display = 'none';
          lane.appendChild(g);
          return g;
        });
      dg.els.forEach(o => o.el?.classList.add('mv'));
    }
    Object.assign(dg, { cx: e.clientX, cy: e.clientY, g: gridOf(e), ctrl: e.ctrlKey || e.metaKey });
    dgUpd();
    asGo(e);
  });
  const dgKey = e => {
    if (!dg || !dg.on || (e.key !== 'Control' && e.key !== 'Meta')) return;
    e.preventDefault();
    dg.ctrl = e.type === 'keydown';
    dgUpd();
  };
  addEventListener('keydown', dgKey, true);
  addEventListener('keyup', dgKey, true);
  lane.addEventListener('pointerleave', () => {
    if (!eg) edgeShow(null);
  });
  const end = () => {
    unpend();
    if (held) {
      held = false;
      lockScroll(false);
      moved = true;
      lane.querySelectorAll('.blk.held,.blk.trim').forEach(x => x.classList.remove('held', 'trim'));
      lane.classList.remove('trimming');
      edg.classList.remove('tch');
    }
    asE = null;
    tipAt();
    lane.classList.remove('drg');
    if (mq) {
      const m = mq;
      mq = null;
      mqEl.style.display = 'none';
      if (m.on) {
        moved = true;
        all();
      }
      return;
    }
    if (eg) {
      const g = eg;
      eg = null;
      edgeShow(null);
      if (g.on) {
        moved = true;
        all();
        save();
      }
      return;
    }
    if (!dg) return;
    const d = dg;
    dg = null;
    if (!d.on) return;
    moved = true;
    ins.style.display = 'none';
    dupB.style.display = 'none';
    d.els.forEach(o => o.el?.classList.remove('mv'));
    if (d.ctrl && d.p) {
      const cp = d.grp.map((b, k) => {
        const c = { ...bdata(b), id: nid++, locked: false };
        delete c.sx;
        if (!k) delete c.gap;
        return c;
      });
      {
        // insert the copies; whatever they land on moves forward to sit right after them, keeping the gaps after it
        const L0 = layout().L,
          nx = blocks[d.p.j],
          nxStart = nx ? L0[d.p.j].bt : 0;
        push();
        blocks.splice(d.p.j, 0, ...cp);
        setGap(cp[0], d.p.gap);
        if (nx) {
          const L2 = layout().L,
            e = L2[d.p.j + cp.length - 1];
          setGap(nx, Math.max(0, nxStart - (e.bt + e.beats)));
        }
      }
      ms = new Set(cp.map(b => b.id));
      sel = cp.at(-1).id;
      anchor = cp[0].id;
      if (!playing) cursor = startOf(cp[0].id);
      all();
      save();
      toast('Duplicated ' + cp.length + ' riff' + (cp.length > 1 ? 's' : ''));
      return;
    }
    if (d.p && d.grp.some(b => b.locked)) {
      lkMsg();
      renderTL();
      return;
    }
    if (d.p && place(d.grp, d.p, false)) {
      if (d.grp.length === 1 && !ms.has(d.grp[0].id)) setSel(d.grp[0].id);
      if (!playing) cursor = startOf(d.grp[0].id);
      all();
      save();
    } else renderTL();
  };
  lane.addEventListener('pointerup', end);
  lane.addEventListener('pointercancel', end);
  lane.addEventListener(
    'click',
    e => {
      if (moved) {
        moved = false;
        e.stopImmediatePropagation();
      }
    },
    true
  );
}
const tAt = e => Math.max(0, (e.clientX - inner.getBoundingClientRect().left) / pps);
inner.addEventListener('dragover', e => {
  if (e.dataTransfer.types.includes('Files') || !dragKey) return;
  e.preventDefault();
  const r = riffs.get(dragKey);
  const p = planPlace([], tAt(e), gridOf(e), r?.bpm, r ? rlen(r) : 0);
  ins.style.left = p.t * pps + 'px';
  ins.style.display = 'block';
});
inner.addEventListener('dragleave', e => {
  if (!inner.contains(e.relatedTarget)) ins.style.display = 'none';
});
inner.addEventListener('drop', e => {
  if (e.dataTransfer.files.length) return;
  e.preventDefault();
  ins.style.display = 'none';
  const d = e.dataTransfer.getData('text/plain');
  if (!d.startsWith('riff:')) return;
  const k = d.slice(5),
    r = riffs.get(k);
  if (!r) return;
  const on = e.target.closest?.('.blk');
  if (ms.size === 1 && on && on.dataset.id == sel) {
    const b = blocks.find(x => x.id === sel);
    if (b && b.key !== k) pickRiff(k);
    if (aud) audUse();
    all();
    save();
    return;
  } /* dropped on the selected riff: swap it in */
  putRiff(k, tAt(e), gridOf(e));
  all();
  save();
});
