/* Playback: scheduling, play/stop, live re-planning.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- playback ---------- */
/* the play buttons in the Riffs and Browse boxes turn into stop while the timeline plays */
function setPartBtn() {
  const b = document.getElementById('bPlay');
  if (b) {
    const on = !!playing;
    b.innerHTML = I(on ? 'stop' : 'play');
    b.classList.toggle('on', on);
    b.setAttribute('aria-label', on ? 'Stop' : 'Play from this riff');
    b.title = on ? 'Stop' : 'Play from this riff';
    if (on) b.disabled = false;
    else if (ms.size !== 1) b.disabled = true;
  }
  const p = document.querySelector('#binList [data-pv]');
  if (p) {
    const k = p.closest('.rc')?.dataset.k,
      on = !!playing || pv?.k === k;
    p.innerHTML = I(on ? 'stop' : 'play');
    p.setAttribute('aria-label', playing ? 'Stop' : on ? 'Stop preview' : 'Preview');
  }
}
/* Riffs play button: first press loops this riff (loop icon); the next lets it carry on down the timeline (stop icon); the next stops */
let tourLoop = false; // the tour's Riffs steps loop the selected riff
function playPart() {
  const first = () => (ms.size === 1 ? blocks.find(x => x.id === sel) : blocks.find(x => ms.has(x.id)));
  if (playing) {
    stop();
    const f = first();
    if (f) {
      cursor = startOf(f.id);
      renderTL();
      lcd(cursor);
    }
    return;
  }
  const b = first();
  if (!b) return;
  cursor = startOf(b.id);
  play.noCount = true;
  if (tourLoop && ms.size === 1) play(cursor, null, b.id);
  else play(cursor);
} /* several riffs or a section: from the first one. Stop doesn't pause mid-song: the playhead goes back to where it started */
/* keep the screen awake while the song plays */
let wLock = null;
const wake = async on => {
  try {
    if (on && !wLock && navigator.wakeLock) {
      wLock = await navigator.wakeLock.request('screen');
      wLock.addEventListener('release', () => {
        wLock = null;
      });
    } else if (!on && wLock) {
      const l = wLock;
      wLock = null;
      await l.release();
    }
  } catch (e) {}
};
function setPlayBtn(on) {
  wake(!!on);
  for (const b of [$('#play'), $('#play2')]) {
    b.innerHTML = I(on ? 'pause' : 'play');
    b.classList.toggle('on', on);
    b.setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
}
function stop() {
  if (playing) {
    for (const s of playing.srcs) {
      try {
        s.n.stop();
      } catch (e) {}
    }
    cancelAnimationFrame(playing.raf);
    playing = null;
  }
  setPlayBtn(false);
  setPartBtn();
  renderTL();
  zvPh(-1);
}
/* one plain clip's audio from t0 (song seconds), its loop pieces tagged k (or the container piece kc) */
function schedAudio(c, b, t0, from, at, to, srcs, kc, ring) {
  const r = riffs.get(b.key),
    abuf =
      r &&
      ((b.bpm ? stretched(r, b.bpm, rsrc(b)) : r.buf) ||
        (!r.buf && (!b.bpm || Math.abs(b.bpm - rsrc(b)) < 0.01) && HD.m.has(hdId(r))
          ? hdBuf(hdId(r))
          : null));
  if (!abuf) return;
  const RB = per(b),
    CL = clen(b),
    NB = nbt(b),
    o0 = boff(b),
    h0 = cph(b);
  let p = 0;
  for (let k = 0; p < NB - 1e-6; k++) {
    const pc = (h0 + p) % CL,
      q = (o0 + pc) % RB,
      len = Math.min(RB - q, CL - pc, NB - p),
      tA = bTime(b, p),
      s0 = t0 + tA,
      L = bTime(b, p + len) - tA;
    p += len;
    if (s0 >= to - 1e-6) return;
    if (s0 + L <= from + 1e-6) continue;
    const off = Math.max(0, from - s0),
      when = at + s0 + off - from,
      bo = (osec(b, q) * rsrc(b)) / eb(b);
    if (!(bo + off < abuf.duration)) continue;
    const src = c.createBufferSource(),
      g = c.createGain();
    src.buffer = abuf;
    src.connect(g).connect(c.destination);
    const rg = ring && p >= NB - 1e-6,
      d = rg ? abuf.duration - bo - off : Math.min(L - off, abuf.duration - bo - off);
    if (off > 0 || bo > 0) {
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(1, when + 0.004);
    }
    if (!rg) {
      g.gain.setValueAtTime(1, Math.max(when, when + d - 0.012));
      g.gain.linearRampToValueAtTime(0, when + d);
    }
    src.start(when, bo + off, d);
    srcs.push({ n: src, id: b.id, k: kc ?? k, hd: r.buf ? 0 : 1, g });
  }
}
function schedule(from, at, to = Infinity, c = ac(), noClick = false) {
  const srcs = [],
    map = [],
    { L } = layout();
  let t = 0;
  const tick = (bt, acc, id, k) => {
    const o = c.createOscillator(),
      g = c.createGain(),
      w = at + bt - from;
    o.frequency.value = acc ? 1760 : 1100;
    g.gain.setValueAtTime(acc ? 0.32 : 0.18, w);
    g.gain.exponentialRampToValueAtTime(0.001, w + 0.05);
    o.connect(g).connect(c.destination);
    o.start(w);
    o.stop(w + 0.06);
    srcs.push({ n: o, id, k });
  };
  outer: for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i],
      r = riffs.get(b.key),
      L0 = segLen(b),
      box = cx(r),
      lv = box && !b.muted ? leafClips(b) : null,
      abuf =
        b.muted || box
          ? null
          : (b.bpm ? stretched(r, b.bpm, rsrc(b)) : r.buf) ||
            (!r.buf && (!b.bpm || Math.abs(b.bpm - rsrc(b)) < 0.01) && HD.m.has(hdId(r))
              ? hdBuf(hdId(r))
              : null); /* not decoded yet: its first 1.5 s plays from the head, and the whole riff takes over when it lands (replan) */
    if (b.gap && opt.click && !noClick) {
      const gb = 60 / gapTempo(i),
        g0 = L[i].t - b.gap * gb;
      for (let n = 0; n < b.gap - 1e-6; n++) {
        const bt = g0 + n * gb;
        if (bt >= to - 1e-6) break outer;
        if (bt >= from - 1e-4) tick(bt, n % 4 === 0, b.id, -2);
      }
    }
    const t0 = L[i].t,
      RB = per(b),
      CL = clen(b),
      NB = nbt(b),
      o0 = boff(b),
      h0 = cph(b);
    let p = 0;
    for (let k = 0; p < NB - 1e-6; k++) {
      const pc = (h0 + p) % CL,
        q = (o0 + pc) % RB,
        len = Math.min(RB - q, CL - pc, NB - p),
        pb = p,
        tA = bTime(b, p),
        s0 = t0 + tA,
        L = bTime(b, p + len) - tA;
      p += len;
      t = s0 + L;
      if (s0 >= to - 1e-6) break outer;
      if (t <= from + 1e-6) continue;
      map.push({ id: b.id, k, key: b.key, s0, L, q, pb, rel: tA, SL: L0 });
      if (lv) for (const x of lv) if (x.k === k) schedAudio(c, x.b, t0 + x.t, from, at, to, srcs, k, false);
      const off = Math.max(0, from - s0),
        when = at + s0 + off - from,
        bo = (osec(b, q) * rsrc(b)) / eb(b);
      if (abuf && bo + off < abuf.duration) {
        const src = c.createBufferSource(),
          g = c.createGain();
        src.buffer = abuf;
        src.connect(g).connect(c.destination);
        const ring = opt.ring && p >= NB - 1e-6;
        const d = ring ? abuf.duration - bo - off : Math.min(L - off, abuf.duration - bo - off);
        if (off > 0 || bo > 0) {
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(1, when + 0.004);
        }
        if (!ring) {
          g.gain.setValueAtTime(1, Math.max(when, when + d - 0.012));
          g.gain.linearRampToValueAtTime(0, when + d);
        }
        src.start(when, bo + off, d);
        srcs.push({ n: src, id: b.id, k, hd: r.buf ? 0 : 1, g });
      }
      if (opt.click && !noClick)
        for (let n = Math.ceil(q - 1e-6); n < q + len - 1e-6; n++) {
          const bt = t0 + bTime(b, pb + n - q);
          if (bt < from - 1e-4) continue;
          tick(bt, n % 4 === 0, b.id, k);
        }
    }
    t = t0 + blen(b);
  }
  return { srcs, map, end: Math.min(t, to) };
}
const sig = () =>
  JSON.stringify([
    blocks.map(b => [
      b.id,
      b.key,
      b.reps,
      b.off || 0,
      b.cl || 0,
      b.ph || 0,
      b.bpm || 0,
      b.muted ? 1 : 0,
      b.gap || 0,
      b.bpm && riffs.get(b.key)?.buf ? stretchReady(riffs.get(b.key), b.bpm, rsrc(b)) : 1
    ]),
    opt.loop && loopRange(),
    [...new Set(blocks.map(b => b.key))].map(k => {
      const r = riffs.get(k);
      return [r.bpm, r.bars, !!r.buf];
    }),
    blocks
      .filter(b => !b.muted && cx(riffs.get(b.key)))
      .flatMap(b =>
        leafClips(b).map(x => {
          const R = riffs.get(x.b.key);
          return !R?.buf ? 0 : x.b.bpm ? stretchReady(R, x.b.bpm, rsrc(x.b)) : 1;
        })
      ),
    opt.click,
    opt.ring
  ]);
const curPos = () => playing.from + (ac().currentTime - playing.t0);
function zvPh(pos) {
  const el = zvEl('r'),
    S = ZV.r;
  if (!el || !S.o) return;
  const u = el.querySelector('.zp');
  if (!u) return;
  const b = pos >= 0 && blocks.find(x => x.id === S.id);
  let x = -1;
  if (b) {
    const rel = pos - startOf(b.id);
    if (rel >= 0 && rel < blen(b)) x = (bBeat(b, rel) / (S.o.s1 - S.o.s0)) * 100;
  }
  u.hidden = x < 0;
  if (x >= 0) u.style.left = x + '%';
}
const phNow = () => (playing ? Math.max(0, curPos()) : cursor); // where the playhead is
function play(from, until, pl) {
  // pl: a block id to loop on its own (the Riffs play button)
  stop();
  stopPv();
  if (!blocks.length) return;
  const c = ac();
  c.resume();
  const pb = pl != null && blocks.find(b => b.id === pl);
  if (!pb) pl = null;
  const lr = pb
    ? [startOf(pb.id), startOf(pb.id) + blen(pb)]
    : until == null && opt.loop
      ? loopRange()
      : null;
  if (lr && (from < lr[0] || from >= lr[1] - 0.05)) from = lr[0];
  let at = c.currentTime + 0.06;
  const pre = [];
  if (opt.countIn && !play.noCount) {
    const b0 = blocks.find(b => from < startOf(b.id) + blen(b)) || blocks[0],
      beat = 60 / eb(b0);
    for (let n = 0; n < 4; n++) {
      const o = c.createOscillator(),
        g = c.createGain(),
        w = at + n * beat;
      o.frequency.value = n ? 1100 : 1760;
      g.gain.setValueAtTime(n ? 0.22 : 0.36, w);
      g.gain.exponentialRampToValueAtTime(0.001, w + 0.05);
      o.connect(g).connect(c.destination);
      o.start(w);
      o.stop(w + 0.06);
      pre.push({ n: o, id: -1, k: -1 });
    }
    at += 4 * beat;
  }
  play.noCount = false;
  const sc0 = schedule(from, at, lr ? lr[1] : (until ?? Infinity));
  playing = {
    t0: at,
    from,
    srcs: pre.concat(sc0.srcs),
    map: sc0.map,
    end: sc0.end,
    sig: sig(),
    loop: lr,
    next: null,
    part: until != null,
    pl
  };
  setPartBtn();
  setPlayBtn(true);
  const ph = $('#ph'),
    sc = $('#tlScroll');
  const tick = () => {
    if (!playing) return;
    if (playing.loop) {
      const P = playing,
        [la, lb] = P.loop;
      if (!P.next && curPos() > lb - 1) {
        const at2 = P.t0 + (lb - P.from),
          n = schedule(la, at2, lb);
        P.next = { at: at2, map: n.map };
        P.srcs.push(...n.srcs);
      }
      if (P.next && c.currentTime >= P.next.at) {
        P.t0 = P.next.at;
        P.from = la;
        P.map = P.next.map;
        P.next = null;
      }
    }
    const pos = curPos();
    if (!playing.loop && pos >= playing.end) {
      stop();
      return;
    }
    const x = Math.max(0, pos) * pps;
    ph.style.left = x + 'px';
    lcd(Math.max(0, pos));
    zvPh(pos);
    if (x > sc.scrollLeft + sc.clientWidth - 60 || x < sc.scrollLeft) sc.scrollLeft = x - 40;
    playing.raf = requestAnimationFrame(tick);
  };
  playing.raf = requestAnimationFrame(tick);
}
/* the arrangement changed while playing: keep the riff that is sounding, re-plan everything after it */
function replan() {
  const c = ac(),
    now = c.currentTime,
    pos = curPos();
  if (playing.pl != null) {
    const b = blocks.find(x => x.id === playing.pl);
    play.noCount = true;
    if (b) {
      const a = startOf(b.id);
      play(pos >= a && pos < a + blen(b) ? pos : a, null, b.id);
    } else play(Math.max(0, pos));
    return;
  }
  if (playing.loop || opt.loop) {
    play.noCount = true;
    play(Math.max(0, pos));
    return;
  }
  const seg = playing.map.find(s => pos >= s.s0 && pos < s.s0 + s.L);
  const nb = seg && blocks.find(b => b.id === seg.id && b.key === seg.key);
  const r = nb && riffs.get(nb.key);
  const okSeg = () => {
    if (seg.pb == null) return false;
    const RB = per(nb),
      CL = clen(nb),
      p = seg.pb,
      pc = (cph(nb) + p) % CL,
      q = (boff(nb) + pc) % RB,
      lb = Math.min(RB - q, CL - pc, nbt(nb) - p),
      tA = bTime(nb, p),
      len = bTime(nb, p + lb) - tA;
    return (
      Math.abs(segLen(nb) - seg.SL) < 1e-6 &&
      Math.abs(q - seg.q) < 1e-4 &&
      Math.abs(len - seg.L) < 1e-6 &&
      Math.abs(tA - seg.rel) < 1e-6
    );
  };
  if (!seg || !nb || seg.rel == null || !okSeg()) {
    const t = Math.min(pos, songLen());
    play.noCount = true;
    play(t);
    return;
  }
  if (playing.srcs.some(x => x.hd && x.id === seg.id && x.k === seg.k)) {
    /* the riff playing from its head has decoded: hand over to the whole riff at the same spot */
    const t = now + 0.02,
      from = pos + 0.02;
    for (const x of playing.srcs) {
      try {
        if (x.g && x.hd) {
          x.g.gain.cancelScheduledValues(now);
          x.g.gain.setValueAtTime(x.g.gain.value, now);
          x.g.gain.linearRampToValueAtTime(0, t + 0.004);
        }
        x.n.stop(x.hd ? t + 0.005 : now);
      } catch (e) {}
    }
    const sc = schedule(from, t);
    Object.assign(playing, { t0: t, from, srcs: sc.srcs, map: sc.map, end: sc.end, sig: sig() });
    return;
  }
  const off = pos - seg.s0,
    ns0 = startOf(nb.id) + seg.rel,
    next = ns0 + seg.L,
    at = now + (seg.L - off);
  const keep = [];
  for (const x of playing.srcs) {
    if (x.id === seg.id && x.k === seg.k) keep.push(x);
    else {
      try {
        x.n.stop();
      } catch (e) {}
    }
  }
  const sc = schedule(next, at);
  Object.assign(playing, {
    t0: at,
    from: next,
    srcs: keep.concat(sc.srcs),
    map: [{ ...seg, s0: ns0 }].concat(sc.map),
    end: Math.max(sc.end, next),
    sig: sig()
  });
}
function toggle() {
  if (playing) {
    const pos = playing.from + (ac().currentTime - playing.t0);
    stop();
    cursor = Math.max(0, pos);
    renderTL();
  } else play(cursor);
}
