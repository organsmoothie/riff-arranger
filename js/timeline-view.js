/* Drawing the timeline (lane, ruler, riffs) and the section lane.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- rendering ---------- */
const tw = (() => {
  const c = document.createElement('canvas').getContext('2d');
  return t => {
    c.font = '700 13px Inter,sans-serif';
    return c.measureText(t).width + 9;
  };
})();
/* lite: while zooming. The riffs aren't redrawn: the lane is stretched on the graphics card (scaleX from the pps it was drawn at), while the ruler and sections are redrawn sharp each frame. A full redraw follows when the zoom settles, or when the stretch gets big */
function renderTL(lite) {
  const ln = $('#lane'),
    k = pps / (renderTL.pp || pps);
  if (lite && (k < 0.6 || k > 1.6)) lite = false;
  if (lite) {
    ln.classList.add('zooming');
    ln.style.transform = `scaleX(${k})`;
    for (const t of ln.querySelectorAll('.blk>b,.blk>span')) t.style.transform = `scaleX(${1 / k})`;
  } /* names and tempos keep their shape */ else {
    renderTL.pp = pps;
    ln.style.transform = '';
    ln.classList.remove('zooming');
  }
  const { L, end, endBeat } = layout();
  let h = '',
    rh = '',
    tLast = null;
  const tLabs = [];
  starts = [];
  blocks.forEach((b, i) => {
    const r = riffs.get(b.key),
      bp = L[i].bpm,
      x = L[i].t * pps;
    const barPx = (240 / bp) * pps,
      w = L[i].len * pps,
      c = col(bp);
    starts.push([x, w]);
    if (!lite) {
      const wait = b.bpm && r.buf && !stretched(r, b.bpm, rsrc(b)),
        tags = [b.locked && 'Locked', b.muted && 'Muted'].filter(Boolean).join(' · ');
      h += `<div class="blk${audOn(b) ? ' trial' : ''}${r.tmap ? ' tm' : ''}${ms.has(b.id) ? ' on' : ''}${hasA(r) ? '' : ' miss'}${b.muted ? ' mut' : ''}" data-id="${b.id}" style="left:${x}px;width:${Math.max(4, w - 2)}px;--c:${c};--bar:${barPx}px;--beat:${barPx / 4}px;--rep:${(barPx * clen(b)) / 4}px;background-position:${(-cph(b) * barPx) / 4}px 0" title="${esc(r.file)}">${r.tmap ? tsegs(b, L[i].bt) : ''}${clipWave(r, b)}<b>${esc(r.label)}</b><span>${tstr(b)} bpm${b.bpm && !r.tmap ? ' (from ' + fmt(r.bpm) + ')' : ''} · ${rx(clen(b) / 4)} bar${clen(b) / 4 > 1 ? 's' : ''}${Math.abs(b.reps - 1) > 1e-3 ? ' ×' + rx(b.reps) : ''}</span>${hasA(r) ? '' : '<span>File not loaded</span>'}${wait ? '<span>Stretching…</span>' : ''}${b.note ? '<span class="nt">' + esc(b.note.split('\n')[0]) + '</span>' : ''}${tags ? '<i>' + tags + '</i>' : ''}${EDGES && w > 40 ? '<div class="eg l" data-eg="L" title="Drag to trim or extend the start"></div><div class="eg r" data-eg="R" title="Drag to trim or extend the end"></div>' : ''}</div>`;
    }
    for (const [p, t] of tchanges(b)) {
      if (t === tLast) continue;
      tLast = t;
      const full = fmt(t) + ' bpm',
        short = fmt(t),
        wf = tw(full),
        ws = tw(short); // crowded labels drop "bpm", then hide, so none cover another
      tLabs.push({ i, x: x + bTime(b, p) * pps, c: col(t), full, short, wf, ws });
    }
  });
  // bar numbers follow the running tempo, gaps included
  tLabs.forEach((t, k) => {
    const room = (tLabs[k + 1]?.x ?? Infinity) - t.x - 6,
      lab = t.wf <= room ? t.full : t.ws <= room ? t.short : '';
    rh += `<div class="tempo" data-ti="${t.i}" style="left:${t.x}px;--c:${t.c}" title="${t.full}. Right-click to change this tempo">${lab}</div>`;
  });
  let pe = 0,
    pb = 0;
  const bns = [],
    cs = new Set(L.map(x => Math.round(x.bt * 1e3) / 1e3)); // bar numbers; a riff that starts on a bar always gets its number
  const seg = (t0, b0, beats, bpm, anc = 0) => {
    const barPx = (240 / bpm) * pps,
      stp = barPx >= 24 ? 1 : barPx >= 7 ? 4 : 16,
      a4 = Math.ceil(anc / 4 - 1e-6) * 4;
    for (let k = Math.ceil(b0 / 4 - 1e-6) * 4; k < b0 + beats - 1e-6; k += 4) {
      const n = k / 4 + 1,
        pri = cs.has(Math.round(k * 1e3) / 1e3);
      if (pri || ((((k - a4) / 4) % stp) + stp) % stp === 0)
        bns.push({ x: (t0 + ((k - b0) * 60) / bpm) * pps, n, pri, sp: stp * barPx });
    }
  }; // zoomed out, every few bars counted from the start of each riff, so the spacing stays even
  let anc = 0;
  L.forEach((x, i) => {
    if (Math.abs(x.bt / 4 - Math.round(x.bt / 4)) < 1e-6) anc = x.bt;
    if (x.t > pe + 1e-9) seg(pe, pb, x.bt - pb, gapTempo(i), anc);
    {
      const b = blocks[i],
        ch = tchanges(b);
      ch.forEach(([a, t], j) => {
        const z = j + 1 < ch.length ? ch[j + 1][0] : x.beats;
        seg(x.t + bTime(b, a), x.bt + a, z - a, t, anc);
      });
    }
    pe = x.t + x.len;
    pb = x.bt + x.beats;
  });
  {
    const P = bns.filter(q => q.pri),
      w = q => 8 * String(q.n).length + 10;
    let last = -1e9,
      lw = 0;
    bns
      .sort((a, b) => a.x - b.x)
      .forEach(q => {
        if (!q.pri && P.some(p => Math.abs(p.x - q.x) < Math.max(w(p), w(q), q.sp * 0.6))) return;
        if (q.x - last < lw) return;
        last = q.x;
        lw = w(q);
        rh += `<div class="bn${q.pri ? ' cs' : ''}" style="left:${q.x}px">${q.n}</div>`;
      });
  }
  const lr = loopRange();
  if (opt.loop && lr)
    rh += `<div class="lr" style="left:${lr[0] * pps}px;width:${(lr[1] - lr[0]) * pps}px"></div>`;
  if (!lite) $('#lane').innerHTML = h;
  $('#ruler').innerHTML = rh;
  renderSecs();
  $('#undoB').disabled = $('#undo2').disabled = !undo.length;
  $('#redoB').disabled = $('#redo2').disabled = !redo.length;
  $('#tlInner').style.width = end * pps + 160 + 'px';
  if (!lite) $('#zoom').min = minPps();
  $('#empty').style.display = blocks.length ? 'none' : 'grid';
  {
    const a = $('#addEnd');
    a.hidden = false;
    a.style.left = (blocks.length ? end * pps + 10 : 10) + 'px';
  }
  const nb = Math.round((endBeat / 4) * 100) / 100;
  $('#total').textContent = blocks.length
    ? `${blocks.length} riff${blocks.length > 1 ? 's' : ''} · ${nb} bars · ${mmss(end)} · ${tempoChanges()} tempo change${tempoChanges() === 1 ? '' : 's'}`
    : '';
  if (!playing) {
    $('#ph').style.left = Math.min(cursor, end) * pps + 'px';
    lcd(Math.min(cursor, end));
  }
  const tb = $('#tbar');
  tb.classList.toggle('lp', !!opt.loop);
  if (lr) {
    const a = beatAt(lr[0]).beat,
      z = beatAt(lr[1] - 1e-6).beat;
    $('#loopL').textContent = bbs(z - a, 1);
  }
}
function lcd(s) {
  const p = beatAt(s);
  $('#posNow').textContent = bbs(p.beat);
  $('#tpoNow').textContent = blocks.length ? p.bpm.toFixed(1) : '—';
}

/* sections are free markers: each sits on the riff it starts in (b.sx = [{sec,sn?,so?,sl?}]), so beats in from that riff's start, sl = length in beats (none = runs to the next section). They move with that riff; their own edges snap to the grid and can sit mid-riff. */
function tAtBeat(B) {
  const { L } = layout();
  let pe = 0,
    pb = 0;
  for (let i = 0; i < L.length; i++) {
    const x = L[i];
    if (B < x.bt) return pe + ((B - pb) * 60) / gapTempo(i);
    if (B <= x.bt + x.beats) return x.t + bTime(blocks[i], B - x.bt);
    pe = x.t + x.len;
    pb = x.bt + x.beats;
  }
  return pe + ((B - pb) * 60) / (L.at(-1)?.bpm || 120);
}
function secPut(x, B, L = layout().L) {
  if (!blocks.length) return;
  let i = 0;
  for (let j = 0; j < L.length; j++) if (L[j].bt <= B + 1e-6) i = j;
  const so = r4(B - L[i].bt);
  if (Math.abs(so) > 1e-6) x.so = so;
  else delete x.so;
  (blocks[i].sx ||= []).push(x);
}
function secDrop(x) {
  for (const b of blocks)
    if (b.sx) {
      const k = b.sx.indexOf(x);
      if (k >= 0) {
        b.sx.splice(k, 1);
        if (!b.sx.length) delete b.sx;
      }
    }
}
function secMv(x, B) {
  secDrop(x);
  secPut(x, Math.max(0, B));
}
function secNorm() {
  const { L } = layout(),
    A = [];
  blocks.forEach((b, i) => {
    if (b.sec) {
      (b.sx ||= []).unshift({ sec: b.sec, ...(b.sn ? { sn: b.sn } : {}) });
    }
    delete b.sec;
    delete b.sn;
    if (b.sx) for (const x of b.sx) A.push([x, L[i].bt + (x.so || 0)]);
    delete b.sx;
  });
  const seen = new Set();
  A.sort((p, q) => p[1] - q[1]);
  for (const [x, B] of A) {
    const k = Math.round(B * 1e3);
    if (seen.has(k)) continue;
    seen.add(k);
    secPut(x, B, L);
  }
  secMerge();
}
/* neighbouring sections with the same name become one (the user asked) */
function secMerge() {
  const n = x => x.sec.trim().toLowerCase();
  for (let t = 0; t < 50; t++) {
    const S = secSpans();
    let hit = 0;
    for (let k = 1; k < S.length && !hit; k++) {
      const a = S[k - 1],
        b = S[k];
      if (n(a.b) !== n(b.b) || b.s > a.e + 1e-6) continue;
      if (!b.b.sl) delete a.b.sl;
      else a.b.sl = r4(b.e - a.s);
      if (b.b.sn) a.b.sn = a.b.sn ? a.b.sn + '\n' + b.b.sn : b.b.sn;
      secDrop(b.b);
      if (selSec === b.b) selSec = a.b;
      hit = 1;
    }
    if (!hit) return;
  }
}
function secLenOf(k) {
  const s = secSpans()[k];
  return s ? { S: s, beats: s.e - s.s } : null;
}
/* set a section's length in bars: only the section bar changes; a section after it gives way (its end stays) */
function setSecLen(k, bars) {
  const S = secSpans(),
    s = S[k];
  if (!s || !(bars > 0)) return;
  let E = r4(s.s + bars * 4);
  const nx = S[k + 1];
  push();
  if (nx && E > nx.s + 1e-6) {
    E = Math.min(E, nx.e - 1);
    if (nx.b.sl) nx.b.sl = r4(nx.e - E);
    secMv(nx.b, E);
  }
  s.b.sl = r4(Math.max(0.25, E - s.s));
  all();
  save();
}
function secSplit(k, B) {
  const S = secSpans(),
    s = S[k];
  if (!s || B <= s.s + 1e-6 || B >= s.e - 1e-6) return false;
  push();
  const m = s.b.sec.match(/^(.*?)(\d+)$/),
    nx = { sec: m ? m[1] + (+m[2] + 1) : s.b.sec + ' 2' };
  if (s.b.sl) {
    nx.sl = r4(s.e - B);
    s.b.sl = r4(B - s.s);
  }
  secPut(nx, B);
  all();
  save();
  buzz(14);
  return true;
}
function secSpans() {
  if (!blocks.length) return [];
  const { L, endBeat } = layout(),
    S = [];
  blocks.forEach((b, i) => (b.sx || []).forEach(x => S.push({ b: x, blk: b, s: L[i].bt + (x.so || 0) })));
  S.sort((p, q) => p.s - q.s);
  S.forEach((x, k) => {
    const nx = k + 1 < S.length ? S[k + 1].s : Infinity;
    x.e = x.b.sl ? Math.min(x.s + x.b.sl, nx) : Math.min(nx, Math.max(endBeat, x.s + 4));
    x.open = !x.b.sl;
    x.k = k;
    let a = -1,
      z = -1;
    L.forEach((y, j) => {
      if (y.bt < x.e - 1e-6 && y.bt + y.beats > x.s + 1e-6) {
        if (a < 0) a = j;
        z = j + 1;
      }
    });
    if (a < 0) {
      a = L.findIndex(y => y.bt >= x.s);
      if (a < 0) a = L.length;
      z = a;
    }
    x.a = a;
    x.z = z;
    x.al = z > a && Math.abs(x.s - L[a].bt) < 1e-6 && x.e >= L[z - 1].bt + L[z - 1].beats - 1e-6;
  });
  return S;
}
let selSec = null;
function curSec() {
  const S = secSpans(),
    m = s => s.z > s.a && ms.size === s.z - s.a && blocks.slice(s.a, s.z).every(b => ms.has(b.id));
  return S.find(s => s.b === selSec && m(s)) || S.find(s => s.al && m(s)) || null;
}
/* the section box is up: several riffs that make a section, or a one-riff section picked from the section lane */
function secOn() {
  const cs = curSec();
  return cs && (ms.size > 1 || cs.b === selSec) ? cs : null;
}
/* section colours: pastel, picked by the usual song-part name so Verse 1 and Verse 2 match; other names take the next spare colour */
const SECC = [
  [/^pre|build|lift/, '#9fe0cf'],
  [/intro/, '#b8a8ec'],
  [/verse/, '#9cc4f2'],
  [/chorus|hook|refrain/, '#f3d98a'],
  [/break ?down|^bd|^break/, '#f2a3b6'],
  [/bridge|middle/, '#f5bd96'],
  [/solo|lead/, '#b5e2a0'],
  [/interlude|inst/, '#d6c39a'],
  [/outro|end|coda/, '#c9b6dc']
];
const SPARE = ['#a6d8ec', '#ecb3d9', '#d4e59a', '#f0c4a4', '#b0c0f0', '#e7a9a0'];
function secColours() {
  const m = new Map();
  let k = 0;
  for (const s of secSpans()) {
    const n = s.b.sec
      .toLowerCase()
      .replace(/[\d#.]+/g, '')
      .trim();
    if (m.has(n)) continue;
    const hit = SECC.find(([re]) => re.test(n));
    m.set(n, hit ? hit[1] : SPARE[k++ % SPARE.length]);
  }
  return n =>
    m.get(
      n
        .toLowerCase()
        .replace(/[\d#.]+/g, '')
        .trim()
    ) || '#c9b6dc';
}
function renderSecs() {
  const S = secSpans(),
    cs = secOn(),
    sc = secColours();
  $('#secLane').innerHTML =
    S.map(s => {
      const x = tAtBeat(s.s) * pps,
        w = tAtBeat(s.e) * pps - x;
      const R = blocks.slice(s.a, s.z),
        lk = R.length && R.every(b => b.locked),
        mu = R.length && R.every(b => b.muted);
      return `<div class="sg${cs && cs.b === s.b ? ' on' : ''}${lk ? ' lk' : ''}${mu ? ' mut' : ''}" data-si="${s.k}" style="--sc:${sc(s.b.sec)};left:${x}px;width:${Math.max(14, w - 2)}px" title="${esc(s.b.sec)}${lk ? ' (locked: stays when you randomise)' : ''}${mu ? ' (muted)' : ''}: click to select, drag to move its riffs, drag an edge to resize, Alt+click to split">${lk ? '<span class="slk">' + I('lock') + '</span>' : ''}${esc(s.b.sec)}${s.b.sn ? '<span class="sn">✎</span>' : ''}</div>`;
    }).join('') +
    (S.length || !blocks.length
      ? ''
      : `<button type="button" class="hint" data-addsec title="${tapTxt('Select riffs, then click to name a section', 'Select riffs, then tap to name a section')}">+ Section</button>`);
}
/* section menu: right-click a section bar, or ⋯ in Riffs while a section is selected (B = beat clicked, for Split here) */
function secMenu(k, X, Y, B) {
  const s = secSpans()[k];
  if (!s) return;
  const nb = secNb(s),
    cut = B != null && B > s.s + 1e-6 && B < s.e - 1e-6,
    PB = r4(beatAt(phNow()).beat),
    pcut = PB > s.s + 1e-3 && PB < s.e - 1e-3;
  openCtx(
    X,
    Y,
    [
      secOn()?.b !== s.b && ['Select section', '', () => selectSection(k)],
      ['Play section', '', () => play(tAtBeat(s.s))],
      [
        'Rename section…',
        'N',
        () => {
          selectSection(k);
          sectionSel();
        }
      ],
      [
        'Duplicate section',
        '',
        () => {
          selectSection(k);
          dupSel();
        }
      ],
      ...(s.z > s.a
        ? (R => [
            [
              'Randomise section…',
              '',
              () => {
                selectSection(k);
                requestAnimationFrame(() => {
                  const b = $('#bRnd');
                  if (b) rndAt(b);
                });
              }
            ],
            [
              R.every(b => b.locked) ? 'Unlock section' : 'Lock section',
              'L',
              () => {
                selectSection(k);
                lockSel();
              }
            ],
            [
              R.every(b => b.muted) ? 'Unmute section' : 'Mute section',
              'M',
              () => {
                selectSection(k);
                muteSel();
              }
            ],
            null,
            [
              'Tempo +1',
              '',
              () => {
                selectSection(k);
                tempoSel(1);
              }
            ],
            [
              'Tempo −1',
              '',
              () => {
                selectSection(k);
                tempoSel(-1);
              }
            ],
            R.some(b => b.bpm) && [
              'Back to original tempos',
              '',
              () => {
                selectSection(k);
                tempoReset();
              }
            ],
            null,
            nb.p && [
              'Move earlier',
              'Alt ←',
              () => {
                selectSection(k);
                secMove(-1);
              }
            ],
            nb.n && [
              'Move later',
              'Alt →',
              () => {
                selectSection(k);
                secMove(1);
              }
            ],
            nb.p && ['Select previous section', '←', () => selectSection(nb.p.k)],
            nb.n && ['Select next section', '→', () => selectSection(nb.n.k)]
          ])(blocks.slice(s.a, s.z))
        : []),
      [
        'Set length…',
        '',
        () => {
          const o = secLenOf(k);
          if (o)
            ask(
              'Section length',
              'How many bars ' +
                s.b.sec +
                ' lasts. Only the section bar changes; the riffs stay as they are.',
              rx(o.beats / 4),
              v => setSecLen(k, parseFloat(v))
            );
        }
      ],
      cut && ['Split here', 'Alt+click', () => secSplit(k, B)],
      pcut && ['Split at playhead', '', () => secSplit(k, PB)],
      null,
      [
        'Remove section name only',
        '',
        () => {
          push();
          secDrop(s.b);
          all();
          save();
        }
      ],
      s.z > s.a && [
        'Remove section and its riffs',
        'Delete',
        () => {
          selectSection(k);
          delSel();
        }
      ]
    ].filter(x => x !== false)
  );
}
/* the sections either side of one (only ones that hold riffs) */
function secNb(cs) {
  const S = secSpans().filter(s => s.z > s.a),
    k = S.findIndex(s => s.b === cs.b);
  return { p: k > 0 ? S[k - 1] : null, n: k >= 0 && k < S.length - 1 ? S[k + 1] : null };
}
function secStep(d) {
  const cs = curSec();
  if (!cs) return false;
  const s = secNb(cs)[d < 0 ? 'p' : 'n'];
  if (s) {
    selectSection(s.k);
    const x = tAtBeat(s.s) * pps,
      sc = $('#tlScroll');
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 80) sc.scrollLeft = x - 40;
  }
  return true;
}
function secMove(d) {
  const cs = curSec();
  if (!cs) return false;
  const s = secNb(cs)[d < 0 ? 'p' : 'n'];
  if (s) {
    selSec = cs.b;
    moveSection(cs.k, d < 0 ? s.a : s.z);
    selSec = cs.b;
    all();
  }
  return true;
}
function moveSection(k, to) {
  {
    const sp = secSpans()[k];
    if (sp && lkAny(blocks.slice(sp.a, sp.z))) return;
  }
  const S = secSpans(),
    s = S[k];
  if (!s || s.z <= s.a) return;
  if (to >= s.a && to <= s.z) return;
  push();
  const chunk = blocks.slice(s.a, s.z),
    rest = blocks.slice(0, s.a).concat(blocks.slice(s.z));
  const at = to > s.z ? to - chunk.length : to;
  rest.splice(at, 0, ...chunk);
  blocks = rest;
  ms = new Set(chunk.map(b => b.id));
  sel = chunk.at(-1).id;
  anchor = chunk[0].id;
  if (!playing) cursor = startOf(chunk[0].id);
  all();
  save();
}
function tempoGroups(play) {
  let list = [...riffs.values()];
  if (play) {
    list = list.filter(r => diceOk(r.key));
    const a = list.filter(offOk);
    if (a.length) list = a;
  }
  ((list = list.sort((a, b) => a.noBpm - b.noBpm || a.bpm - b.bpm)), (G = []));
  for (const r of list) {
    const g = G.at(-1);
    if (g && !!g.no === !!r.noBpm && (r.noBpm || r.bpm - g.lo <= 6)) {
      g.keys.push(r.key);
      g.hi = r.bpm;
    } else G.push({ lo: r.bpm, hi: r.bpm, no: r.noBpm, keys: [r.key] });
  }
  G.forEach((g, i) => {
    g.id = i;
    g.name = g.no ? 'No BPM' : g.lo === g.hi ? fmt(g.lo) + ' bpm' : fmt(g.lo) + '–' + fmt(g.hi) + ' bpm';
  });
  return G;
}
// waveform = the louder channel at each point, so a hard-panned guitar still reads full height (one lane, like Bitwig)
const chans = b => [...Array(b.numberOfChannels)].map((_, c) => b.getChannelData(c));
function peaksL(r) {
  if (!r.buf) return null;
  const key = r.bars + '/' + r.bpm;
  if (r._pl && r._pk === key) return r._pl;
  const C = chans(r.buf),
    d = C[0],
    n = 96,
    len = Math.min(d.length, Math.floor(rlen(r) * r.buf.sampleRate)),
    st = Math.max(1, Math.floor(len / n)),
    out = [];
  let mx = 1e-6;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * st; j < Math.min(len, (i + 1) * st); j += 4)
      for (const x of C) {
        const v = Math.abs(x[j]);
        if (v > m) m = v;
      }
    out.push(m);
    if (m > mx) mx = m;
  }
  r._pk = key;
  return (r._pl = out.map(v => v / mx));
}
const rx = n => String(Math.round(n * 100) / 100);
function tsegs(b, bt) {
  const ch = tchanges(b),
    NB = nbt(b);
  return ch
    .map(([a, t], j) => {
      const z = j + 1 < ch.length ? ch[j + 1][0] : NB,
        x0 = bTime(b, a) * pps,
        x1 = bTime(b, z) * pps,
        bp = (60 / t) * pps;
      return `<u class="ts" style="left:${x0}px;width:${x1 - x0}px;--c:${col(t)};--bar:${bp * 4}px;--beat:${bp}px;background-position:${-((((bt + a) % 4) + 4) % 4) * bp}px 0"></u>`;
    })
    .join('');
}
function clipWave(r, b) {
  if (cx(r)) {
    /* a container: drawn from its clips' own waveforms */ const T = blen(b),
      W = Math.max(1, Math.min(1500, Math.round(Math.max((96 * T) / rlen(r), T * 12)))),
      ls = leafClips(b);
    ls.forEach(x => (x.T = blen(x.b)));
    let d = '',
      any = false;
    for (let i = 0; i < W; i++) {
      const s = ((i + 0.5) / W) * T;
      let v = 0;
      for (const x of ls)
        if (s >= x.t && s < x.t + x.T) {
          const R = riffs.get(x.b.key),
            pk = R && peaks(R),
            D = R && (R.buf?.duration || R.dur);
          if (pk && D) {
            const p = bBeat(x.b, s - x.t),
              q = (boff(x.b) + ((cph(x.b) + p) % clen(x.b))) % per(x.b);
            v = pk[Math.min(159, Math.floor((osec(x.b, q) / D) * 160))] || 0;
            any = true;
          }
          break;
        }
      const h = Math.max(0.3, v * 11);
      d += `M${i + 0.5} ${(12 - h).toFixed(1)}v${(2 * h).toFixed(1)}`;
    }
    return any
      ? `<svg class="bw" viewBox="0 0 ${W} 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`
      : '';
  }
  const pk = peaksL(r);
  if (!pk) return '';
  let d = '';
  if (r.tmap) {
    const T = blen(b),
      RL = rlen(r),
      W = Math.max(1, Math.round((96 * T) / RL)),
      RB = rbt(b),
      CL = clen(b),
      o0 = boff(b),
      h0 = cph(b);
    for (let i = 0; i < W; i++) {
      const p = bBeat(b, ((i + 0.5) / W) * T),
        q = (o0 + ((h0 + p) % CL)) % RB,
        v = pk[Math.max(0, Math.min(95, Math.floor((osec(b, q) / RL) * 96)))];
      const h = Math.max(0.3, v * 11);
      d += `M${i + 0.5} ${(12 - h).toFixed(1)}v${(2 * h).toFixed(1)}`;
    }
    return `<svg class="bw" viewBox="0 0 ${W} 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  const RB = rbt(b),
    P = per(b),
    CL = clen(b),
    o0 = boff(b),
    h0 = cph(b),
    NB = nbt(b),
    W = Math.max(1, Math.round((96 * NB) / RB)),
    reps = W / 96,
    fp = P > RB ? peaks(r) : null,
    D = r.buf?.duration || r.dur;
  for (let i = 0; i < W; i++) {
    const p = ((i + 0.5) * RB) / 96,
      q = (o0 + ((h0 + p) % CL)) % P,
      v =
        q < RB || !fp
          ? pk[Math.min(95, Math.floor((q * 96) / RB))]
          : fp[Math.min(159, Math.floor((osec(b, q) / D) * 160))];
    const h = Math.max(0.3, v * 11);
    d += `M${i + 0.5} ${(12 - h).toFixed(1)}v${(2 * h).toFixed(1)}`;
  }
  return `<svg class="bw" viewBox="0 0 ${96 * reps} 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}
function peaks(r) {
  if (r.peaks || !r.buf) return r.peaks;
  const C = chans(r.buf),
    d = C[0],
    n = 160,
    st = Math.floor(d.length / n),
    out = [];
  let mx = 1e-6;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * st; j < (i + 1) * st; j += 4)
      for (const x of C) {
        const v = Math.abs(x[j]);
        if (v > m) m = v;
      }
    out.push(m);
    if (m > mx) mx = m;
  }
  return (r.peaks = out.map(v => v / mx));
}
function cwave(r, b) {
  const pk = peaks(r);
  if (!pk || !isCut(b)) return wave(r);
  const RB = per(b),
    CL = clen(b),
    o0 = boff(b),
    D = r.buf?.duration || r.dur || rlen(r);
  let d = '';
  for (let i = 0; i < 160; i++) {
    const q = (o0 + ((i + 0.5) / 160) * CL) % RB,
      v = pk[Math.max(0, Math.min(159, Math.floor((osec(b, q) / D) * 160)))];
    const h = Math.max(0.4, v * 11);
    d += `M${i + 0.5} ${(12 - h).toFixed(2)}v${(2 * h).toFixed(2)}`;
  }
  return `<svg class="wf" viewBox="0 0 160 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}
function wave(r, highlight = true) {
  const pk = peaks(r);
  if (!pk)
    return '<svg class="wf" viewBox="0 0 160 24" preserveAspectRatio="none"><path d="M0 12H160" stroke-dasharray="3 3"/></svg>';
  const tail = Math.min(1, rlen(r) / r.dur);
  const d = pk
    .map((v, i) => {
      const h = Math.max(0.4, v * 11);
      return `M${i + 0.5} ${(12 - h).toFixed(2)}v${(2 * h).toFixed(2)}`;
    })
    .join('');
  return `<svg class="wf" viewBox="0 0 160 24" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/>${highlight && pv?.k === r.key ? `<clipPath id="pvc"><rect class="pvr" x="0" y="0" width="0" height="24"/></clipPath><path class="hl" clip-path="url(#pvc)" d="${d}"/>` : ''}${tail < 0.995 ? `<rect x="${(160 * tail).toFixed(2)}" y="0" width="${(160 * (1 - tail)).toFixed(2)}" height="24"/>` : ''}</svg>`;
}
