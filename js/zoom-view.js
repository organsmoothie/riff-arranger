/* Zoom view: the waveform cards with ruler and length handles in Browse and Riffs (mini timeline).
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* zoom view: the big Browse and Riffs cards show the recording with a bar ruler under it. Zoom with − + (+ zooms on the end), Ctrl+wheel or pinch;
   drag the waveform (when zoomed) or wheel sideways to scroll; drag the orange end handle, or click the ruler, to set the length (beat grid, Shift = 1/16) */
const ZV = { b: { id: null, z: 1, c: 0.5 }, r: { id: null, z: 1, c: 0.5 } };
let zvEat = false,
  zvDown = false,
  zvHeld = false,
  zvStale = false;
const zvFree = () => {
  if (!zvHeld) return;
  zvHeld = false;
  if (zvStale) {
    zvStale = false;
    requestAnimationFrame(() => {
      if (!zvHeld) {
        renderBin();
        renderSel();
      }
    });
  }
}; // zvHeld: a mini timeline handle is being dragged, so the boxes hold still (a re-render mid-drag made the handle run away)
function peaksH(r) {
  const B = r.buf;
  if (!B) return null;
  if (r._ph && r._phb === B) return r._ph;
  const C = chans(B),
    L = B.length,
    n = Math.max(160, Math.min(6000, Math.round(B.duration * 120))),
    st = L / n,
    out = new Float32Array(n);
  let mx = 1e-6;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const a = Math.floor(i * st),
      z = Math.min(L, Math.floor((i + 1) * st));
    for (let j = a; j < z; j += 2)
      for (const x of C) {
        const v = Math.abs(x[j]);
        if (v > m) m = v;
      }
    out[i] = m;
    if (m > mx) mx = m;
  }
  for (let i = 0; i < n; i++) out[i] /= mx;
  r._phb = B;
  return (r._ph = out);
}
/* waveform for the zoom view: o.at(x) (view units) gives [audio seconds or -1, 0 = the clip, 1 = looped]; without it the view is the recording in seconds */
function zvSvg(r, o, st) {
  const D = r.buf?.duration || r.dur || rlen(r),
    P = peaksH(r) || peaks(r),
    V = o.s1 - o.s0,
    N = P?.length || 0;
  if (!N || !(V > 0))
    return `<svg class="wf zw" viewBox="0 0 160 24" preserveAspectRatio="none" aria-hidden="true"><path class="dash" d="M0 12H160"/></svg>`;
  const span = o.at ? o.secV || V : V,
    W = Math.max(16, Math.min(4000, Math.round((span / D) * N))),
    xe = (W * o.sec(st ? st.end : o.end)) / V,
    C = new Int16Array(W),
    H = new Float32Array(W),
    K = new Set([0]);
  for (let i = 0; i < W; i++) {
    const x = ((i + 0.5) / W) * V;
    let t,
      c = 0;
    if (o.at) {
      [t, c] = o.at(x, st);
    } else t = o.s0 + x;
    const v = t >= 0 && t < D ? P[Math.min(N - 1, Math.floor((t / D) * N))] : 0;
    H[i] = Math.max(0.25, v * 11.5);
    C[i] = c;
    K.add(c);
  }
  const dd = k => {
      const T = [],
        B = [];
      for (let i = 0; i < W; i++) {
        const hh = C[i] === k ? H[i] : 0,
          xs = (i + 0.5).toFixed(1);
        T.push(`L${xs} ${(12 - hh).toFixed(2)}`);
        B.push(`L${xs} ${(12 + hh).toFixed(2)}`);
      }
      return 'M0 12' + T.join('') + `L${W} 12` + B.reverse().join('') + 'Z';
    },
    d = dd(0),
    ex = xe.toFixed(2);
  const SH = [66, 44, 30, 54, 36]; // each loop its own shade of the riff colour, so the repeats can be counted
  const lps = [...K]
    .filter(k => k > 0)
    .sort((a, b) => a - b)
    .map(
      k =>
        `<path class="lp" style="fill:color-mix(in srgb,var(--c) ${SH[(k - 1) % SH.length]}%,#0f0c0b)" d="${dd(k)}"/>`
    )
    .join('');
  return `<svg class="wf zw" viewBox="0 0 ${W} 24" preserveAspectRatio="none" data-w="${W}" data-v="${V}" aria-hidden="true"><path d="${d}"/>${lps}${o.hl ? `<clipPath id="${o.hl}"><rect class="pvr" x="0" y="0" width="0" height="24"/></clipPath><path class="hl" clip-path="url(#${o.hl})" d="${d}"/>` : ''}${(o.marks || []).map(([q, c]) => `<path class="mk" d="M${((W * q) / V).toFixed(2)} 0V24" stroke="${c}"/>`).join('')}<rect class="zd" x="${ex}" y="0" width="${Math.max(0, W - ex)}" height="24"/></svg>`;
}
function zview(bx, r, o) {
  const S = ZV[bx];
  if (S.id !== o.id || (o.fit && Math.abs((S.e ?? -1) - o.end) > 1e-6)) {
    S.id = o.id;
    S.e = o.end;
    S.z = 1;
    S.c = 0.5;
  }
  S.o = o;
  S.r = r;
  return `<div class="zv" data-zv="${bx}" style="--z:${S.z}"><div class="zs"><div class="zi">${zvInner(r, o, o.st)}</div><u class="zb"></u></div><div class="zm" hidden><div class="zmw"><div></div><u></u></div><b></b></div><div class="zc"><button data-zo="-1" aria-label="Zoom out" title="Zoom out">−</button><button data-zo="1" aria-label="Zoom in on the end" title="Zoom in on the end">+</button></div></div>`;
}
function zvInner(r, o, st) {
  const V = o.s1 - o.s0,
    X = q => (o.sec(q) / V) * 100,
    xe = X(st ? st.end : o.end);
  let tk = '';
  for (let q = 0; q <= o.nq + 1e-6; q++) {
    const x = X(q);
    if (x > 100.01) break;
    tk +=
      q % 4
        ? `<i style="left:${x}%"></i>`
        : `<i class="br" style="left:${x}%"></i><b data-n="${q / 4}" style="left:${x}%">${q / 4 + 1}</b>`;
  }
  const tip = o.tap
    ? tapTxt(
        'Click to play from there. Drag the orange line to set the length; hold it at the right edge to keep looping. Ctrl+wheel zooms',
        'Tap to play from there. Drag the orange line to set the length; hold it at the edge to keep looping. Pinch to zoom'
      )
    : tapTxt(
        'Drag the orange line to set the length (snaps to beats, Shift for 1/16). Ctrl+wheel zooms',
        'Drag the orange line to set the length. Pinch to zoom, swipe to scroll'
      );
  return `${zvSvg(r, o, st)}<div class="zr" title="${tip}">${tk}</div><u class="zp" hidden></u>${o.trim ? `<u class="zd0" hidden></u><div class="zst" style="left:0" title="${tapTxt('Drag to trim where the riff starts', 'Drag to trim the start')}"><i></i></div>` : ''}<div class="ze" style="left:${xe}%" title="${tip}"><i></i></div>`;
}
function zvBrowse(r) {
  const D = r.dur || r.buf?.duration || rlen(r),
    sec = q => (r.tmap ? tsec(r.tmap, q) : (q * 60) / r.bpm),
    s1 = Math.max(D, rlen(r)) + 30 / r.bpm,
    beat = s => (r.tmap ? tbeat(r.tmap, s) : (s * r.bpm) / 60),
    nq = beat(s1);
  return zview('b', r, {
    id: r.key,
    s0: 0,
    s1,
    sec,
    nq,
    end: r.bars * 4,
    max: Math.max(r.bars * 4, Math.floor(beat(D) + 0.05)),
    hl: pv?.k === r.key ? 'pvc' : '',
    lab: '#binList .rc.big [data-bars]',
    set: q => {
      const k = r.key,
        full = fullBars(r, D);
      push();
      if (Math.abs(q / 4 - full) < 1e-6) delete bfix[k];
      else bfix[k] = r4(q / 4);
      all();
      save();
    }
  });
}
/* Riffs view: x is in beats from the clip start. The clip plays its audio, then loops (another colour). The end handle sets the riff's whole length:
   inside the audio it trims; past the audio (or past the loop when it already loops) it repeats the loop. Snaps to the loop end and its repeats first. */
let lv = false; // a Riffs handle drag already pushed its undo step
function zvRiffs(r, b) {
  const o0 = boff(b),
    A = rbt(b) - o0,
    L0 = clen(b),
    R0 = b.reps,
    lp0 = R0 > 1 + 1e-6,
    end = nbt(b),
    V = Math.max(end, A) * 1.04,
    c = tmfix[b.key]; // the view is the whole recording, or the riff with its loops if longer; a cut shows the rest faded
  const plan = q =>
    lp0
      ? q <= L0 + 1e-6
        ? { cl: q, reps: 1 }
        : { cl: L0, reps: q / L0 }
      : q <= A + 1e-6
        ? { cl: q, reps: 1 }
        : { cl: A, reps: q / A };
  const at = (x, st) => {
    const cl = st.cl,
      lp = st.reps > 1 + 1e-6;
    if (x < cl) return [osec(b, o0 + x), 0];
    if (!lp && x < A) return [osec(b, o0 + x), 0];
    const L = lp ? cl : A;
    return [osec(b, o0 + (x % L)), Math.max(1, Math.floor(x / L + 1e-9))];
  }; // [audio seconds, which pass: 0 = the clip, 1.. = each loop]
  const st0 = { cl: L0, reps: R0, end };
  const o = {
    fit: true,
    grow: true,
    id: b.id,
    s0: 0,
    s1: V,
    sec: q => q,
    nq: V,
    end,
    max: 1024,
    min: 1,
    lab: '#bLen',
    at,
    st: st0,
    get secV() {
      return (o.s1 * 60) / rsrc(b);
    },
    snaps: () => {
      const L = lp0 ? L0 : A,
        out = [A, L0];
      for (let k = L; k <= o.s1 + L; k += L) out.push(k);
      return out;
    },
    trim: {
      min: -o0,
      max: L0 - 1,
      live: d => {
        if (!lv) {
          push();
          lv = true;
        }
        trimApply(b, o0, L0, d);
        renderTL();
      },
      set: d => {
        if (lv) {
          lv = false;
          trimApply(b, o0, L0, d);
          all();
          save();
        }
      }
    },
    cut: (q, fine) => {
      const gr = fine ? 0.25 : 1,
        i = blocks.indexOf(b);
      return i >= 0 && splitBeat(i, Math.round(q / gr) * gr);
    }, // the cut tool works here too (Alt, or the cut tool on touch)
    tap: q => {
      stopPv();
      play.noCount = true;
      play(startOf(b.id) + bTime(b, Math.min(q, nbt(b) - 0.01)), null, b.id);
    },
    plan: q => {
      const p = plan(q);
      p.end = q;
      return p;
    },
    marks: c?.length && r.tmap && !isCut(b) ? c.map(([q, t]) => [q, col(t)]) : [],
    live: q => {
      const p = plan(q);
      if (!lv) {
        push();
        lv = true;
      }
      clipApply(b, p.cl, p.reps);
      renderTL();
      if (playing && sig() !== playing.sig) replan();
    }, // the timeline follows the handle while dragging (one undo step)
    set: q => {
      const p = plan(q);
      if (lv) {
        lv = false;
        clipApply(b, p.cl, p.reps);
        all();
        save();
      } else setClip(b, p.cl, p.reps);
    }
  };
  return zview('r', r, o);
}
function trimApply(b, o0, L0, d) {
  setOff(b, o0 + d);
  const max = rbt(b) - boff(b),
    cl = r4(Math.max(1, Math.min(max, L0 - d)));
  if (Math.abs(cl - max) < 1e-6 && !b.off) delete b.cl;
  else b.cl = cl;
  delete b.ph;
} // start trim: later start, shorter loop
function clipApply(b, cl, reps) {
  const max = rbt(b) - boff(b);
  cl = Math.min(max, Math.max(1, r4(cl)));
  reps = r4(Math.max(0.0625, reps));
  if (Math.abs(cl - max) < 1e-6 && !b.off) delete b.cl;
  else b.cl = cl;
  delete b.ph;
  b.reps = reps;
}
function setClip(b, cl, reps) {
  const max = rbt(b) - boff(b);
  cl = Math.min(max, Math.max(1, r4(cl)));
  reps = r4(Math.max(0.0625, reps));
  if (Math.abs(cl - clen(b)) < 1e-6 && Math.abs(reps - b.reps) < 1e-6) return;
  push();
  clipApply(b, cl, reps);
  all();
  save();
}
function zvEl(bx) {
  return document.querySelector(`.zv[data-zv="${bx}"]`);
}
function zvSync(bx) {
  if (!bx) {
    zvSync('b');
    zvSync('r');
    return;
  }
  const el = zvEl(bx),
    S = ZV[bx];
  if (!el || !S.o) return;
  const s = el.querySelector('.zs'),
    cw = s.clientWidth;
  if (!cw) return;
  el.style.setProperty('--z', S.z);
  const w = cw * S.z;
  s.scrollLeft = S.c * w - cw / 2;
  const o = S.o,
    pxB = (w * o.sec(4)) / (o.s1 - o.s0) / 4;
  const st = [1, 2, 4, 8, 16, 32, 64].find(n => n * 4 * pxB >= 22) || 128;
  el.querySelectorAll('.zr b').forEach(b => (b.hidden = +b.dataset.n % st !== 0));
  el.classList.toggle('nb', pxB < 6);
  zvBar(el, S);
}
function zvBar(el, S) {
  const s = el.querySelector('.zs'),
    w = s.scrollWidth || 1,
    u = el.querySelector('.zb');
  u.hidden = S.z <= 1.001;
  u.style.left = (s.scrollLeft / w) * 100 + '%';
  u.style.width = (s.clientWidth / w) * 100 + '%';
  S.c = (s.scrollLeft + s.clientWidth / 2) / w;
}
function zvZoom(bx, z, fr, px) {
  const el = zvEl(bx),
    S = ZV[bx];
  if (!el) return;
  const s = el.querySelector('.zs'),
    cw = s.clientWidth;
  if (!cw) return;
  const o = S.o,
    beats = Math.max(4, o.nq),
    zmax = Math.max(8, (beats * 400) / cw);
  z = Math.max(1, Math.min(zmax, z));
  if (fr == null) {
    fr = (s.scrollLeft + cw / 2) / (cw * S.z);
    px = cw / 2;
  }
  S.z = z;
  const w = cw * z;
  S.c = (fr * w - px + cw / 2) / w;
  zvSync(bx);
}
function zvBeat(o, s) {
  let a = 0,
    z = Math.max(o.nq, o.max) + 8;
  for (let i = 0; i < 40; i++) {
    const m = (a + z) / 2;
    if (o.sec(m) < s) a = m;
    else z = m;
  }
  return (a + z) / 2;
}
// pointer handling: end handle / ruler set the length; the waveform pans when zoomed (two fingers pinch)
{
  let g = null,
    zvDn = null,
    zvLast = null,
    zvDbl = 0;
  const pts = new Map();
  /* cut tool on the mini timeline: Alt with a mouse, the cut tool on touch; a dashed line shows where it cuts */
  const zvCutOn = (e, S) => !!S?.o?.cut && (e.pointerType === 'mouse' ? e.altKey : opt.tmode === 'cut');
  const zvCutShow = (el, x, fine) => {
    document.querySelectorAll('.zcl').forEach(c => {
      if (!el || c.parentNode !== el.querySelector('.zi')) c.remove();
    });
    if (!el) return;
    const zi = el.querySelector('.zi'),
      S = ZV[el.dataset.zv],
      o = S.o,
      r = zi.getBoundingClientRect(),
      gr = fine ? 0.25 : 1,
      V = o.s1 - o.s0;
    const q = Math.round((Math.max(0, (x - r.left) / r.width) * V) / gr) * gr,
      ok = q > 1e-6 && q < nbt(blocks.find(b => b.id === o.id) || {}) - 1e-6;
    let c = zi.querySelector('.zcl');
    if (!c) {
      c = document.createElement('i');
      c.className = 'zcl';
      zi.appendChild(c);
    }
    c.style.left = (q / V) * 100 + '%';
    c.classList.toggle('no', !ok);
  };
  let zvHov = null;
  document.addEventListener(
    'pointermove',
    e => {
      const el = e.target.closest?.('.zv[data-zv="r"]');
      zvHov = el ? e : null;
      if (el && zvCutOn(e, ZV.r) && !g) zvCutShow(el, e.clientX, e.shiftKey);
      else zvCutShow(null);
    },
    true
  );
  addEventListener('keydown', e => {
    if (e.key === 'Alt' && zvHov) {
      e.preventDefault();
      const el = zvHov.target.closest?.('.zv');
      if (el) zvCutShow(el, zvHov.clientX, e.shiftKey);
    }
  });
  addEventListener('keyup', e => {
    if (e.key === 'Alt') zvCutShow(null);
  });
  document.addEventListener(
    'pointerdown',
    e => {
      const el = e.target.closest?.('.zv');
      if (!el || e.button) return;
      if (e.target.closest('.zc')) return;
      const bx = el.dataset.zv,
        S = ZV[bx],
        s = el.querySelector('.zs');
      if (zvCutOn(e, S) && !e.target.closest('.zst,.ze')) {
        e.preventDefault();
        e.stopPropagation();
        const zi = el.querySelector('.zi').getBoundingClientRect(),
          o = S.o;
        zvEat = true;
        if (o.cut(Math.max(0, (e.clientX - zi.left) / zi.width) * (o.s1 - o.s0), e.shiftKey)) {
          buzz(14);
          if (e.pointerType !== 'mouse') {
            setTMode('move');
            save();
          }
        }
        return;
      }
      pts.set(e.pointerId, e.clientX);
      zvDn = {
        x: e.clientX,
        y: e.clientY,
        t: performance.now(),
        id: e.pointerId,
        bx,
        touch: e.pointerType !== 'mouse'
      };
      {
        /* the start and end tabs only move after a press-and-hold, so a stray touch or click can't resize the clip */
        const hs = e.target.closest('.zst') && S.o.trim ? '.zst' : e.target.closest('.ze') ? '.ze' : null;
        if (hs) {
          e.preventDefault();
          e.stopPropagation();
          if (bx === 'r' && blocks.find(x => x.id === S.o.id)?.locked) {
            lkMsg();
            zvEat = true;
            return;
          }
          zvDown = true;
          try {
            el.setPointerCapture(e.pointerId);
          } catch {}
          const tb = el.querySelector(hs);
          tb?.classList.add('hold');
          zvHeld = true; /* hold the boxes still while arming too: a re-render in those 350 ms detached the handle */
          g = {
            t: 'arm',
            bx,
            el,
            s,
            x0: e.clientX,
            y0: e.clientY,
            ev: e,
            tb,
            want: hs === '.zst' ? 'start' : 'end',
            touch: e.pointerType !== 'mouse'
          };
          g.tm = setTimeout(() => {
            if (g?.t !== 'arm') return;
            const a = g,
              ev = a.ev;
            a.tb?.classList.remove('hold');
            a.tb?.classList.add('armed');
            zvHeld = true;
            if (playing) stop();
            stopPv();
            buzz(15);
            if (!el.isConnected) {
              g = null;
              zvDown = false;
              zvHeld = false;
              renderBin();
              renderSel();
              return;
            }
            if (a.want === 'start') {
              g = { t: 'start', bx, el, s, d: 0, touch: a.touch, tb: a.tb };
              zvStart(ev);
            } else {
              g = { t: 'end', bx, el, s, q: S.o.end, gq: S.o.end, touch: a.touch, tb: a.tb };
              zvEnd(ev);
            }
          }, 350);
          return;
        }
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        zvDown = true;
        g = {
          t: 'pin',
          bx,
          el,
          s,
          d0: Math.abs(a - b) || 1,
          z0: S.z,
          mid: (a + b) / 2,
          fr: (s.scrollLeft + (a + b) / 2 - s.getBoundingClientRect().left) / s.scrollWidth
        };
        return;
      }
      if (S.z <= 1.001 && !S.o.tap) {
        g = null;
        return;
      }
      zvDown = true;
      g = { t: 'pan', bx, el, s, x0: e.clientX, sl: s.scrollLeft, moved: false };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    },
    true
  );
  /* holding the end line at the right edge keeps extending: the view grows with it (the waveform squeezes), pausing on each loop end */
  const zvTxt = (o, q) => {
    const p = o.plan?.(q);
    return (
      rx(q / 4) + ' bar' + (q / 4 > 1 ? 's' : '') + (p && p.reps > 1 + 1e-6 ? ' · loop ×' + rx(p.reps) : '')
    );
  };
  const zvGrow = e => {
    const o = ZV[g.bx].o,
      S = ZV[g.bx],
      now = performance.now();
    if (g.hold && now < g.hold) return;
    g.hold = 0;
    const k = o.snaps?.().find(v => v > g.q + 1e-6 && v <= g.gq + 0.25 + 1e-6);
    g.gq += 0.25;
    let q = Math.round(g.gq);
    if (k != null && k <= q) {
      q = k;
      g.gq = k;
      g.hold = now + 450;
    }
    q = Math.min(o.max, q);
    if (Math.abs(q - g.q) < 1e-6) return;
    g.q = q;
    const V = Math.max(o.s1, q * 1.04);
    o.s1 = o.nq = V;
    const st = o.plan(q),
      zi = g.el.querySelector('.zi');
    zi.innerHTML = zvInner(S.r, o, st);
    S.c = 1 - 0.5 / S.z;
    zvSync(g.bx);
    o.live?.(q);
    const lb = document.querySelector(o.lab);
    if (lb) lb.textContent = rx(q / 4) + ' bar' + (q / 4 > 1 ? 's' : '');
    const zr = zi.getBoundingClientRect();
    zvBub(zr.left + (zr.width * q) / V, zvTxt(o, q));
  };
  /* bubble: the bars readout, and on touch a 3x magnified look at the line (the finger hides it) */
  const zvBub = (hx, txt, st) => {
    const m = g.el.querySelector('.zm'),
      zv = g.el.getBoundingClientRect(),
      zi = g.el.querySelector('.zi'),
      zr = zi.getBoundingClientRect();
    m.hidden = false;
    m.classList.toggle('pill', !g.touch);
    m.classList.toggle('st', !!st);
    m.querySelector('b').textContent = txt;
    if (g.touch) {
      const w = m.querySelector('.zmw>div'),
        sv = zi.querySelector('svg.zw');
      if (sv && w._sv !== sv) {
        w.innerHTML = sv.outerHTML;
        w._sv = sv;
      }
      w.style.width = zr.width * 3 + 'px';
      w.style.left = 75 - (hx - zr.left) * 3 + 'px';
    }
    const mw = m.offsetWidth;
    m.style.left = Math.max(0, Math.min(zv.width - mw, hx - zv.left - mw / 2)) + 'px';
  };
  const zvStart = e => {
    const o = ZV[g.bx].o,
      T = o.trim,
      zi = g.el.querySelector('.zi').getBoundingClientRect(),
      V = o.s1 - o.s0,
      gr = e.shiftKey ? 0.25 : 1;
    let d = Math.round((((e.clientX - zi.left) / zi.width) * V) / gr) * gr;
    d = Math.max(T.min, Math.min(T.max, d));
    const ch = d !== g.d;
    g.d = d;
    const x = (Math.max(0, d) / V) * 100;
    g.el.querySelector('.zst').style.left = x + '%';
    const dm = g.el.querySelector('.zd0');
    dm.hidden = d <= 0;
    dm.style.width = x + '%';
    if (ch) T.live(d);
    zvBub(
      zi.left + (zi.width * x) / 100,
      'Start ' + (d > 0 ? '+' : '') + rx(d) + ' beat' + (Math.abs(d) === 1 ? '' : 's'),
      1
    );
  };
  const zvEnd = e => {
    const o = ZV[g.bx].o,
      zi = g.el.querySelector('.zi').getBoundingClientRect(),
      sr = g.s.getBoundingClientRect();
    g.ev = e;
    const edge = e.clientX < sr.left + 14 ? -1 : e.clientX > sr.right - 14 ? 1 : 0,
      atEnd = g.s.scrollLeft >= g.s.scrollWidth - g.s.clientWidth - 1;
    if (edge && !g.ti)
      g.ti = setInterval(() => {
        if (g?.t === 'end' && g.ti && g.el.isConnected) zvEnd(g.ev);
      }, 40);
    else if (!edge && g.ti) {
      clearInterval(g.ti);
      g.ti = 0;
    }
    if (edge === 1 && atEnd && o.grow) {
      zvGrow(e);
      return;
    }
    if (edge) g.s.scrollLeft += edge * 12; // hold at the edge to keep scrolling
    const fr = Math.max(0, Math.min(1, (e.clientX - zi.left) / zi.width)),
      gr = e.shiftKey ? 0.25 : 1,
      qr = zvBeat(o, fr * (o.s1 - o.s0));
    let q = Math.round(qr / gr) * gr;
    if (o.snaps) {
      const ppx = zi.width / (o.s1 - o.s0);
      let bd = 14;
      for (const k of o.snaps()) {
        const dpx = Math.abs(k - qr) * ppx;
        if (dpx < bd) {
          bd = dpx;
          q = k;
        }
      }
    } // the loop end and its repeats pull harder than the beat grid
    q = Math.max(o.min || 1, Math.min(o.max, q));
    g.gq = q;
    const ch = Math.abs(q - g.q) > 1e-6;
    g.q = q;
    const x = (o.sec(q) / (o.s1 - o.s0)) * 100;
    g.el.querySelector('.ze').style.left = x + '%';
    if (o.plan) {
      if (ch) {
        const sv = g.el.querySelector('svg.zw');
        if (sv) sv.outerHTML = zvSvg(ZV[g.bx].r, o, o.plan(q));
        o.live?.(q);
      }
    } else {
      const d = g.el.querySelector('.zd');
      if (d) {
        const W = +d.closest('svg').dataset.w;
        d.setAttribute('x', (W * x) / 100);
        d.setAttribute('width', Math.max(0, W - (W * x) / 100));
      }
    }
    const lb = document.querySelector(o.lab);
    if (lb) lb.textContent = rx(q / 4) + ' bar' + (q / 4 > 1 ? 's' : '');
    zvBar(g.el, ZV[g.bx]);
    zvBub(zi.left + (zi.width * x) / 100, zvTxt(o, q));
  };
  document.addEventListener(
    'pointermove',
    e => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, e.clientX);
      if (!g) return;
      if (g.t === 'arm') {
        g.ev = e;
        if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8) {
          clearTimeout(g.tm);
          g.tb?.classList.remove('hold');
          g = null;
          zvDown = false;
          zvFree();
          if (!up.hint) {
            up.hint = 1;
            toast('Hold the tab, then drag to resize');
          }
        }
        return;
      }
      if ((g.t === 'end' || g.t === 'start') && !g.el.isConnected) {
        up(e);
        return;
      }
      if (g.t === 'end') {
        zvEnd(e);
        return;
      }
      if (g.t === 'start') {
        zvStart(e);
        return;
      }
      if (g.t === 'pin') {
        if (pts.size < 2) return;
        const [a, b] = [...pts.values()],
          sr = g.s.getBoundingClientRect();
        zvZoom(g.bx, (g.z0 * Math.abs(a - b)) / g.d0, g.fr, (a + b) / 2 - sr.left);
        zvEat = true;
        return;
      }
      const dx = e.clientX - g.x0;
      if (!g.moved && Math.abs(dx) < 5) return;
      g.moved = true;
      zvEat = true;
      if (ZV[g.bx].z <= 1.001) return;
      g.s.scrollLeft = g.sl - dx;
      zvBar(g.el, ZV[g.bx]);
    },
    true
  );
  const up = e => {
    pts.delete(e.pointerId);
    if (
      e.type === 'pointerup' &&
      zvDn &&
      zvDn.id === e.pointerId &&
      Math.hypot(e.clientX - zvDn.x, e.clientY - zvDn.y) < 8 &&
      performance.now() - zvDn.t < 350 &&
      !(g && (g.t === 'end' || g.t === 'start'))
    ) {
      const now = performance.now(),
        L = zvLast;
      if (L && L.bx === zvDn.bx && now - L.t < 330 && Math.abs(e.clientX - L.x) < 30) {
        zvLast = null;
        zvDbl = now;
        zvEat = true;
        if (g?.t === 'pan') g.moved = true; // double-tap: zoom in there, or back to fit
        const bx = zvDn.bx,
          S = ZV[bx],
          el = zvEl(bx),
          sc = el?.querySelector('.zs');
        if (sc) {
          const sr = sc.getBoundingClientRect(),
            px = e.clientX - sr.left;
          if (S.z > 1.05) zvZoom(bx, 1, 0.5, sr.width / 2);
          else zvZoom(bx, 4, (sc.scrollLeft + px) / sc.scrollWidth, px);
        }
      } else zvLast = { bx: zvDn.bx, t: now, x: e.clientX };
    }
    zvDn = null;
    if (!g) return;
    const h = g;
    if (h.t === 'arm') {
      clearTimeout(h.tm);
      h.tb?.classList.remove('hold');
      g = null;
      zvDown = false;
      zvEat = true;
      zvFree();
      return;
    }
    h.tb?.classList.remove('armed');
    if (h.ti) {
      clearInterval(h.ti);
      h.ti = 0;
    }
    if (zvHeld) {
      zvHeld = false;
      if (zvStale) {
        zvStale = false;
        requestAnimationFrame(() => {
          if (!zvHeld) {
            renderBin();
            renderSel();
          }
        });
      }
    }
    if (h.t === 'pin' && pts.size) return;
    g = null;
    zvDown = false;
    if (h.t === 'pan' && !h.moved && ZV[h.bx].o.tap) {
      const o = ZV[h.bx].o,
        zi = h.el.querySelector('.zi').getBoundingClientRect();
      zvEat = true;
      o.tap(Math.max(0, (e.clientX - zi.left) / zi.width) * (o.s1 - o.s0));
    }
    const zm = h.el.querySelector('.zm');
    if (zm) zm.hidden = true;
    if (h.t === 'start') {
      zvEat = true;
      ZV[h.bx].o.trim.set(h.d);
    }
    if (h.t === 'end') {
      zvEat = true;
      const o = ZV[h.bx].o;
      if (Math.abs(h.q - o.end) > 1e-6 || lv) o.set(h.q);
      else zvSync(h.bx);
    }
    setTimeout(() => (zvEat = false), 0);
  };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
  document.addEventListener(
    'click',
    e => {
      const el = e.target.closest?.('.zv');
      if (!el) return;
      const zb = e.target.closest('[data-zo]');
      if (zb) {
        e.stopPropagation();
        e.preventDefault();
        const bx = el.dataset.zv,
          S = ZV[bx];
        if (+zb.dataset.zo > 0) {
          const o = S.o;
          zvZoom(bx, S.z * 2, o.sec(o.end) / (o.s1 - o.s0), el.querySelector('.zs').clientWidth / 2);
        } else zvZoom(bx, S.z / 2);
        return;
      }
      if (zvEat || e.target.closest('.ze')) {
        zvEat = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );
  document.addEventListener(
    'dblclick',
    e => {
      if (e.target.closest?.('.zv')) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );
  document.addEventListener(
    'wheel',
    e => {
      const el = e.target.closest?.('.zv');
      if (!el) return;
      const bx = el.dataset.zv,
        S = ZV[bx],
        s = el.querySelector('.zs');
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const sr = s.getBoundingClientRect(),
          px = e.clientX - sr.left;
        zvZoom(bx, S.z * Math.exp(-e.deltaY * 0.004), (s.scrollLeft + px) / s.scrollWidth, px);
        return;
      }
      if (S.z > 1.001 && (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
        e.preventDefault();
        e.stopPropagation();
        s.scrollLeft += e.deltaX || e.deltaY;
        zvBar(el, S);
      }
    },
    { capture: true, passive: false }
  );
  addEventListener('resize', () => zvSync());
}
const PLAY = '<svg viewBox="0 0 12 12"><path d="M2 1l9 5-9 5z"/></svg>',
  STOP = '<svg viewBox="0 0 12 12"><path d="M2 2h8v8H2z"/></svg>';
const bf = { q: '', t: 'all', g: 'all', sort: 'tempo', list: 'all' };
