/* Instant previews (PCM head start) and riff preview playback.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* Kontakt-style head start: the first second and a half of every riff on the device is kept as plain PCM (no decoding),
   so a preview starts at once from that while the whole recording decodes, then the full riff takes over at the same spot */
const HD = { m: new Map(), b: new Map(), have: new Set(), miss: new Set(), len: 1.5 }; // m: heads as 16-bit PCM (~290 KB each, 48 kept); b: the few turned into playable buffers
const hdId = r => (r?.lazy?.startsWith('gd:') ? r.lazy.slice(3) : null),
  hdTag = id => GD.cfg?.seen?.[id]?.s || '';
async function headGet(r) {
  const id = hdId(r);
  if (!id) return null;
  if (!HD.m.has(id)) {
    if (HD.miss.has(id)) return null;
    let h = null;
    try {
      h = await kv('gdh:' + id);
    } catch (e) {}
    if (!h || h.m !== hdTag(id)) {
      HD.miss.add(id);
      return null;
    }
    HD.have.add(id);
    hdMem(id, h);
  }
  return hdBuf(id);
}
function hdMem(id, h) {
  HD.m.delete(id);
  HD.m.set(id, h);
  while (HD.m.size > 48) HD.m.delete(HD.m.keys().next().value);
} // ~48 heads in memory, about 14 MB
/* a head as a playable buffer, made on demand (about a millisecond), so timeline playback can use it straight away */
function hdBuf(id) {
  if (HD.b.has(id)) return HD.b.get(id);
  const h = HD.m.get(id);
  if (!h) return null;
  hdMem(id, h);
  const b = ac().createBuffer(h.ch.length, h.ch[0].length, h.sr);
  h.ch.forEach((x, i) => {
    const f = b.getChannelData(i);
    for (let j = 0; j < x.length; j++) f[j] = x[j] / 32767;
  });
  HD.b.set(id, b);
  while (HD.b.size > 12) HD.b.delete(HD.b.keys().next().value);
  return b;
}
async function headSave(r, buf) {
  const id = hdId(r);
  if (!id || HD.have.has(id)) return;
  HD.have.add(id);
  const n = Math.min(buf.length, Math.ceil(buf.sampleRate * HD.len)),
    ch = [];
  const c = ac(),
    b = c.createBuffer(buf.numberOfChannels, n, buf.sampleRate);
  for (let i = 0; i < buf.numberOfChannels; i++) {
    const f = buf.getChannelData(i).subarray(0, n),
      x = new Int16Array(n);
    for (let j = 0; j < n; j++) x[j] = Math.max(-1, Math.min(1, f[j])) * 32767;
    ch.push(x);
    b.copyToChannel(f, i);
  }
  const h = { m: hdTag(id), sr: buf.sampleRate, ch };
  HD.miss.delete(id);
  hdMem(id, h);
  HD.b.set(id, b);
  try {
    await kv('gdh:' + id, h);
  } catch (e) {
    HD.have.delete(id);
  }
}
/* builds the missing heads in the background, one riff at a time, only while nothing is playing (once per device; new riffs get theirs when they first decode) */
async function hdFill() {
  if (hdFill.on) return;
  hdFill.on = true;
  const sl = ms => new Promise(ok => setTimeout(ok, ms));
  try {
    if (!hdFill.k) {
      hdFill.k = 1;
      for (const k of await idbKeys('gdh:')) HD.have.add(k.slice(4));
    }
    for (;;) {
      if (document.hidden) break;
      if (playing || pv || pvWant || pfL.n) {
        await sl(1500);
        continue;
      }
      let r = null;
      for (const x of riffs.values()) {
        const id = hdId(x);
        if (id && gdHave.has(id) && !HD.have.has(id) && !x._ld) {
          r = x;
          break;
        }
      }
      if (!r) break;
      try {
        headSave(r, r.buf || (await gdAudio(r)));
      } catch (e) {
        HD.have.add(hdId(r));
      }
      await sl(250);
    }
  } catch (e) {
  } finally {
    hdFill.on = false;
  }
}
function pvHead(k, r, h) {
  const c = ac();
  c.resume();
  const L = rlen(r),
    d = Math.min(h.duration, L),
    src = c.createBufferSource();
  src.buffer = h;
  src.connect(c.destination);
  const t0 = c.currentTime;
  src.start(t0, 0, d);
  const s = {
    stop() {
      try {
        src.stop();
      } catch (e) {}
      try {
        s.full?.stop();
      } catch (e) {}
    }
  };
  pv = { k, s, t0, len: Math.min(L, r.dur || L), dur: r.dur || L, head: d };
  renderBin();
  pvTick(s);
}
function pvFull(r) {
  const P = pv,
    c = ac();
  if (!P?.head || !r.buf) return;
  const src = pvSrc(r),
    len = src.loopEnd,
    when = Math.max(c.currentTime + 0.005, P.t0 + P.head);
  src.start(when, (when - P.t0) % len);
  P.s.full = src;
  P.len = len;
  P.dur = r.buf.duration;
  P.head = 0;
}
function pvTick(src) {
  const tick = () => {
    if (!pv || pv.s !== src) return;
    const el = Math.max(0, ac().currentTime - pv.t0) % pv.len,
      q = document.querySelector('#deck .pvr');
    if (q) {
      const g = q.closest('svg');
      q.setAttribute('width', (((+g.dataset.w || 160) * el) / (+g.dataset.v || pv.dur)).toFixed(2));
    }
    if (swipeDlg.open) $('#swipeWave').style.setProperty('--position', (100 * el) / pv.dur + '%');
    const w = document.querySelector('#strip .lrow.pv svg');
    if (w) {
      const x = Math.min(96, (96 * el) / pv.dur).toFixed(2);
      w.querySelector('.pvr')?.setAttribute('width', x);
      w.querySelector('.phl')?.setAttribute('x', x);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
/* Browse preview of a container: load its riffs (and stretches), then play its clips, looping */
function cxPreview(k, r) {
  if (playing) stop();
  pvWant = k;
  renderBin();
  const want = () => pvWant === k && !pv && !playing,
    one = { id: -9, key: k, reps: 1, locked: false };
  (async () => {
    if (!(await gdNeed(r))) return false;
    for (let n = 0; n < 480; n++) {
      const ls = leafClips(one).filter(x => x.b.bpm);
      ls.forEach(x => stretched(riffs.get(x.b.key), x.b.bpm, rsrc(x.b)));
      if (ls.every(x => stretchReady(riffs.get(x.b.key), x.b.bpm, rsrc(x.b)))) break;
      if (!want()) return true;
      await new Promise(ok => setTimeout(ok, 200));
    }
    if (!want()) return true;
    pvWant = null;
    const c = ac();
    c.resume();
    const len = rlen(r),
      at = c.currentTime + 0.04,
      keep = blocks;
    let sc;
    blocks = [{ ...one, reps: Math.max(1, Math.min(64, Math.ceil(600 / len))) }];
    try {
      sc = schedule(0, at, Infinity, c, true);
    } finally {
      blocks = keep;
    }
    const s = {
      stop() {
        for (const x of sc.srcs)
          try {
            x.n.stop();
          } catch (e) {}
      }
    };
    pv = { k, s, t0: at, len, dur: len };
    renderBin();
    pvTick(s);
    return true;
  })().then(ok => {
    if (!ok && pvWant === k) {
      pvWant = null;
      renderBin();
      toast('Some of the riffs in ' + r.label + ' are not loaded');
    }
  });
}
let previewSerial = 0;
function preview(k, offset = 0) {
  const serial = ++previewSerial;
  const was = pv?.k ?? pvWant;
  stopPv();
  if (was === k) return;
  if (cx(riffs.get(k))) return cxPreview(k, riffs.get(k));
  const r = riffs.get(k);
  if (!r?.buf && r?.lazy) {
    // still downloading: remember which riff is wanted, so a swipe meanwhile keeps previewing and only the last pick plays
    if (playing) stop();
    pvWant = k;
    renderBin();
    headGet(r).then(h => {
      if (!offset && serial === previewSerial && h && pvWant === k && !pv && !playing && !r.buf) {
        pvWant = null;
        pvHead(k, r, h);
      }
    });
    gdNeed(r).then(b => {
      if (serial !== previewSerial) return;
      if (pv?.k === k && pv.head) {
        if (b) pvFull(r);
        else stopPv();
        return;
      }
      if (pvWant !== k || pv || playing) return;
      pvWant = null;
      if (b) preview(k, offset);
      else renderBin();
    });
    return;
  }
  if (!r?.buf) {
    toast('Audio for this riff is not loaded');
    return;
  }
  if (playing) stop();
  const c = ac();
  c.resume();
  const src = pvSrc(r);
  offset %= src.loopEnd;
  src.start(0, offset);
  pv = { k, s: src, t0: c.currentTime - offset, len: src.loopEnd, dur: r.buf.duration };
  renderBin();
  pvTick(src);
}
