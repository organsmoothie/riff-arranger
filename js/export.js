/* Export: tempo map (MIDI, text) and audio (MP3).
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- tempo map ---------- */
function songTitle() {
  return $('#songName').value.trim() || (loadedId && songs[loadedId]?.name) || 'Untitled song';
}
function mapText() {
  let prev = null;
  const L = [`${songTitle()} · tempo map`, ''],
    ch = [],
    { L: Y, end, endBeat } = layout();
  blocks.forEach((b, i) => {
    const r = riffs.get(b.key),
      nb = rx(nbt(b) / 4),
      x = Y[i];
    const bp = eb(b);
    (b.sx || []).forEach(x =>
      L.push(`-- ${x.sec}${x.so ? ' (from bar ' + barLbl(Y[i].bt + x.so) + ')' : ''} --`)
    );
    if (b.gap) L.push(`       (${fmt(b.gap)} beat${b.gap === 1 ? '' : 's'} of silence)`);
    for (const [p, t] of tchanges(b))
      if (t !== prev) {
        ch.push(`bar ${barLbl(x.bt + p)}: ${fmt(t)}`);
        prev = t;
      }
    L.push(
      `Bar ${barLbl(x.bt).padStart(3)}  ${(fmt(bp) + ' bpm').padEnd(9)} ${mmss(x.t).padStart(5)}  ${String(i + 1).padStart(2)}. ${r.label}${b.muted ? ' (muted)' : ''}${b.reps !== 1 ? ' x' + rx(b.reps) : ''}  (${nb} bar${nb > 1 ? 's' : ''}, ${r.file})`
    );
  });
  L.push(
    `Bar ${barLbl(endBeat).padStart(3)}  end      ${mmss(end).padStart(5)}`,
    '',
    'All 4/4. Tempo changes: ' + ch.join(', ')
  );
  return L.join('\n');
}
function mapMidi() {
  // Format 1: track 0 = tempo, time signature and part markers; track 1 = click notes on C3 (MIDI 60), one per beat, downbeats accented
  const PPQ = 480,
    vlq = n => {
      const a = [n & 127];
      while ((n >>= 7)) a.unshift((n & 127) | 128);
      return a;
    };
  const meta = (ty, d) => [0xff, ty, ...vlq(d.length), ...d],
    txt = x => [...new TextEncoder().encode(x)];
  const cond = [[0, 0, meta(0x03, txt(songTitle()))]],
    notes = [[0, 0, meta(0x03, txt('Click C3'))]];
  let tick = 0,
    prevBpm = null,
    prevTs = null;
  blocks.forEach((b, i) => {
    const r = riffs.get(b.key),
      ts = r.ts || [4, 4],
      beatT = (PPQ * 4) / ts[1],
      barT = beatT * ts[0];
    if (b.gap) {
      for (let n = 0; n < b.gap - 1e-6; n++) {
        const t = Math.round(tick + n * PPQ);
        notes.push([t, 1, [0x90, 60, n % 4 === 0 ? 127 : 80]], [t + 120, 0, [0x80, 60, 0]]);
      }
      tick += Math.round(b.gap * PPQ);
    }
    const bp = eb(b),
      tc = bp !== prevBpm;
    for (const [p, t] of tchanges(b))
      if (t !== prevBpm) {
        const us = Math.round(6e7 / t),
          at = Math.round(tick + p * PPQ);
        cond.push([i || p ? at : 0, 1, meta(0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255])]);
        prevBpm = t;
      }
    if (tc || String(ts) !== prevTs) {
      cond.push([i ? tick : 0, 1, meta(0x58, [ts[0], Math.log2(ts[1]), 24, 8])]);
      prevTs = String(ts);
    }
    cond.push([
      tick,
      2,
      meta(
        0x06,
        txt(
          `${i + 1}. ${b.sx ? b.sx.map(x => x.sec).join(', ') + ': ' : ''}${r.label}${b.reps !== 1 ? ' x' + rx(b.reps) : ''} (${fmt(bp)})`
        )
      )
    ]);
    const nb = nbt(b) / 4,
      o0 = 0;
    for (let bar = 0; bar < 1; bar++)
      for (let n = 0; n < nb * ts[0] - 1e-6; n++) {
        const t = Math.round(tick + n * beatT),
          len = Math.min(beatT / 2, 120);
        notes.push(
          [t, 1, [0x90, 60, n % ts[0] === 0 ? 127 : ts[0] % 3 === 0 && n % 3 === 0 ? 100 : 80]],
          [t + len, 0, [0x80, 60, 0]]
        );
      }
    tick += Math.round(nb * barT);
  });
  cond.push([tick, 2, meta(0x06, txt('End'))]);
  const track = ev => {
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const end = ev.reduce((m, e) => Math.max(m, e[0]), tick);
    ev.push([end, 9, meta(0x2f, [])]);
    let last = 0;
    const body = [];
    for (const [t, , d] of ev) {
      body.push(...vlq(t - last), ...d);
      last = t;
    }
    return body;
  };
  const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255],
    c = track(cond),
    k = track(notes);
  return new Uint8Array([
    ...txt('MThd'),
    ...u32(6),
    0,
    1,
    0,
    2,
    PPQ >> 8,
    PPQ & 255,
    ...txt('MTrk'),
    ...u32(c.length),
    ...c,
    ...txt('MTrk'),
    ...u32(k.length),
    ...k
  ]);
}
/* ---------- export audio: render the arrangement offline, encode to MP3 (lamejs, LGPL) in a worker ---------- */
function encMp3(L, R, sr) {
  return vendor('lamejs').then(
    lame =>
      new Promise((ok, no) => {
        const src =
          lame +
          `;onmessage=e=>{const {L,R,sr}=e.data,enc=new lamejs.Mp3Encoder(2,sr,256),N=1152,out=[],toI=(f,a,b)=>{const o=new Int16Array(b-a);for(let i=a;i<b;i++){const v=Math.max(-1,Math.min(1,f[i]));o[i-a]=v<0?v*32768:v*32767}return o};
    for(let i=0;i<L.length;i+=N){const b=Math.min(L.length,i+N),d=enc.encodeBuffer(toI(L,i,b),toI(R,i,b));if(d.length)out.push(d)}const f=enc.flush();if(f.length)out.push(f);postMessage(new Blob(out,{type:'audio/mpeg'}))}`;
        const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })),
          w = new Worker(u);
        w.onmessage = e => {
          w.terminate();
          URL.revokeObjectURL(u);
          ok(e.data);
        };
        w.onerror = e => {
          w.terminate();
          URL.revokeObjectURL(u);
          no(e);
        };
        w.postMessage({ L, R, sr }, [L.buffer, R.buffer]);
      })
  );
}
async function exportWav() {
  if (!blocks.length) {
    toast('Nothing on the timeline yet');
    return;
  }
  await Promise.all(
    [...usedKeys()]
      .map(k => riffs.get(k))
      .filter(r => r && !cx(r) && r.lazy && !r.buf)
      .map(r => gdNeed(r))
  );
  const need = blocks
      .filter(b => !b.muted)
      .flatMap(b => (cx(riffs.get(b.key)) ? leafClips(b).map(x => x.b) : [b])),
    miss = need.filter(b => !riffs.get(b.key)?.buf);
  if (miss.length) {
    toast(
      `${new Set(miss.map(b => b.key)).size} riff${miss.length > 1 ? 's are' : ' is'} not loaded, so the audio can't be exported yet`
    );
    return;
  }
  const wait = need.filter(b => b.bpm && !stretchReady(riffs.get(b.key), b.bpm, rsrc(b)));
  if (wait.length) {
    wait.forEach(b => stretched(riffs.get(b.key), b.bpm, rsrc(b)));
    toast('Still time-stretching some riffs. Try again in a moment');
    return;
  }
  const sr = ac().sampleRate,
    len = songLen(),
    tail = 1,
    n = Math.ceil((len + tail) * sr);
  const btn = $('#wavBtn');
  btn.disabled = true;
  toast('Rendering audio…');
  try {
    const off = new OfflineAudioContext(2, n, sr);
    schedule(0, 0, Infinity, off, true);
    const buf = await off.startRendering(),
      L = buf.getChannelData(0),
      Rr = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
    const end = Math.min(n, Math.ceil(len * sr) + Math.round(0.05 * sr));
    toast('Encoding MP3…');
    const mp3 = await encMp3(L.slice(0, end), Rr.slice(0, end), sr);
    download(fileBase() + '.mp3', mp3, 'audio/mpeg');
    toast('Exported ' + fileBase() + '.mp3');
  } catch (e) {
    toast('Could not render the audio');
  } finally {
    btn.disabled = false;
  }
}
$('#wavBtn').onclick = exportWav;
$('#expBtn').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect(),
    has = blocks.length > 0,
    it = []; // one overflow menu for the rarely used actions
  if (has) it.push(['Share song', '', () => $('#codeOut').click()]);
  it.push(['Import song or playlist', '', () => $('#codeIn').click()]);
  if (has)
    it.push(
      null,
      ['Export tempo map (MIDI)', 'T', () => $('#mapBtn').click()],
      ['Export audio (MP3)', '', () => $('#wavBtn').click()]
    );
  it.push(null, ['Switch listener (' + me + ')', '', () => memberDlg.showModal()]);
  if (!TOUCH()) it.push(null, ['Keyboard shortcuts', '?', () => $('#keysBtn').click()]);
  openCtx(Math.max(8, r.right - 220), r.bottom + 6, it);
};
function download(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
const fileBase = () =>
  songTitle()
    .replace(/[\\/:*?"<>|]+/g, '')
    .trim() || 'song';
$('#mapBtn').onclick = () => {
  if (!blocks.length) {
    toast('Nothing on the timeline yet');
    return;
  }
  $('#mapTxt').textContent = mapText();
  $('#mapDlg').hidden = false;
  $('#mapMid').focus();
};
$('#mapClose').onclick = () => {
  $('#mapDlg').hidden = true;
};
$('#mapMid').onclick = () => download(fileBase() + ' tempo map.mid', mapMidi(), 'audio/midi');
$('#mapTxtDl').onclick = () => download(fileBase() + ' tempo map.txt', mapText(), 'text/plain');
$('#mapCopy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(mapText());
    toast('Tempo map copied');
  } catch (e) {
    toast('Copy was blocked by the browser');
  }
};
if (window.self !== window.top) document.querySelectorAll('.dl').forEach(b => (b.hidden = true));
