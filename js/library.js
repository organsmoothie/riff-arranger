/* The riff library: demo riffs and loading audio files.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- demo riffs (synthesised) ---------- */
function demoBuf(bpm, bars, seed) {
  const c = ac(),
    sr = c.sampleRate,
    L = Math.ceil(((bars * 240) / bpm) * sr + sr * 0.5);
  const buf = c.createBuffer(1, L, sr),
    d = buf.getChannelData(0);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const six = 60 / bpm / 4,
    notes = [41.2, 41.2, 41.2, 43.65, 46.25, 49, 55, 58.27];
  const pat = [...Array(16)].map(() => rnd() < 0.6);
  pat[0] = true;
  const pit = [...Array(16)].map(() => notes[Math.floor(rnd() * notes.length)] * (rnd() < 0.12 ? 2 : 1));
  for (let i = 0; i < bars * 16; i++) {
    const st = i % 16,
      t0 = Math.floor(i * six * sr);
    if (pat[st]) {
      const f = pit[st],
        n = Math.floor(six * sr * (bpm < 90 ? 1.8 : 0.95));
      let ph = 0;
      for (let j = 0; j < n && t0 + j < L; j++) {
        const t = j / sr;
        ph = (ph + f / sr) % 1;
        const v = 2 * ph - 1 + 0.6 * (ph < 0.5 ? 1 : -1) + 0.3 * Math.sin(ph * Math.PI * 4);
        d[t0 + j] += Math.tanh(v * 7) * 0.2 * Math.exp(-t * (bpm < 90 ? 4 : 16));
      }
    }
    if (pat[st] && (bpm >= 100 || st % 4 === 0)) {
      let ph = 0;
      for (let j = 0; j < sr * 0.14 && t0 + j < L; j++) {
        const t = j / sr;
        ph += (48 + 130 * Math.exp(-t * 45)) / sr;
        d[t0 + j] += Math.sin(ph * 2 * Math.PI) * 0.55 * Math.exp(-t * 22);
      }
    }
    if (st === 8 || (bpm >= 140 && st % 8 === 4 && st !== 4)) {
      for (let j = 0; j < sr * 0.13 && t0 + j < L; j++) {
        d[t0 + j] += (rnd() * 2 - 1) * 0.28 * Math.exp((-j / sr) * 28);
      }
    }
  }
  return buf;
}
const DEMO = [
  ['riff 1 64 bpm', 64, 2],
  ['riff 2 64 bpm', 64, 2],
  ['riff 3 150 bpm', 150, 4],
  ['riff 4 150 bpm', 150, 4],
  ['110bpm riff 1', 110, 4],
  ['115bpm riff 2', 115, 4],
  ['115bpm riff 3', 115, 4]
];
function makeDemo() {
  DEMO.forEach(([n, bpm, bars], i) => {
    const p = parse(n);
    const buf = demoBuf(bpm, bars, i * 7919 + 11);
    riffs.set(p.key, { ...p, bars, buf, dur: buf.duration, demo: true });
  });
}

/* ---------- loading files ---------- */
async function addFiles(list) {
  const fs = [...list].filter(
    f => /^audio\//.test(f.type) || /\.(wav|mp3|flac|ogg|aif|aiff|m4a)$/i.test(f.name)
  );
  if (!fs.length) {
    toast('No audio files found there');
    return;
  }
  if ([...riffs.values()].some(r => r.demo)) {
    blocks = blocks.filter(b => !riffs.get(b.key)?.demo);
    for (const [k, r] of [...riffs]) if (r.demo) riffs.delete(k);
    undo = [];
    redo = [];
    setSel(null);
  }
  $('#binNote').textContent = 'Loading ' + fs.length + ' recording' + (fs.length > 1 ? 's' : '') + '…';
  let bad = 0,
    added = 0;
  for (const f of fs) {
    const p = parse(f.name);
    try {
      const ab = await f.arrayBuffer();
      const buf = await new Promise((ok, no) => {
        const r = ac().decodeAudioData(ab, ok, no);
        if (r && r.then) r.then(ok, no);
      });
      const old = riffs.get(p.key);
      const bpm = old?.bpm ?? p.bpm ?? 120;
      for (const k of [...RB.cache.keys()]) if (k.startsWith(p.key + '@')) RB.cache.delete(k);
      riffs.set(p.key, {
        ...p,
        bpm,
        noBpm: old ? old.noBpm : !p.bpm,
        note: old?.note || '',
        buf,
        dur: buf.duration,
        bars: old?.bars ?? guessBars(buf.duration, bpm)
      });
      added++;
    } catch (e) {
      bad++;
    }
  }
  if (!blocks.length && !sel) cursor = 0;
  all();
  save();
  toast(
    added + ' riff' + (added === 1 ? '' : 's') + ' loaded' + (bad ? ', ' + bad + ' could not be read' : '')
  );
}
