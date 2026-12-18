/* Timeline edits: insert, delete, copy, consolidate, nudge, loop range, prompts (ask, confirmBox, askFolder).
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- edits ---------- */
function insert(key, idx) {
  const g = key.startsWith('co:') && coParse(key);
  if (g) return pasteAt(idx ?? blocks.length, coSec(g));
  push();
  const b = { id: nid++, key, reps: 1, locked: false };
  blocks.splice(idx ?? blocks.length, 0, b);
  setSel(b.id);
  all();
  save();
}
function move(id, idx) {
  const i = blocks.findIndex(b => b.id === id);
  if (i < 0) return;
  push();
  const [b] = blocks.splice(i, 1);
  if (idx > i) idx--;
  blocks.splice(idx, 0, b);
  all();
  save();
}
function edit(fn) {
  const b = blocks.find(b => b.id === sel);
  if (!b) return;
  push();
  fn(b);
  all();
  save();
}
const selBlocks = () => blocks.filter(b => ms.has(b.id));
const firstSel = () => selBlocks()[0]?.id ?? null;
function lastSelIdx() {
  let j = -1;
  blocks.forEach((b, i) => {
    if (ms.has(b.id)) j = i;
  });
  return j;
}
function delSel() {
  if (!ms.size) return;
  if (selBlocks().some(b => b.locked)) {
    lkMsg();
    const ul = selBlocks().filter(b => !b.locked);
    if (!ul.length) return;
    ms = new Set(ul.map(b => b.id));
  }
  push();
  const i = blocks.findIndex(b => ms.has(b.id));
  blocks = blocks.filter(b => !ms.has(b.id));
  setSel(blocks[Math.min(i, blocks.length - 1)]?.id ?? null);
  all();
  save();
}
function copySel() {
  if (!ms.size) return false;
  clip = selBlocks().map(b => ({ ...bdata(b), locked: false, sec: undefined, sn: undefined }));
  toast(clip.length + ' riff' + (clip.length > 1 ? 's' : '') + ' copied');
  return true;
}
function pasteAt(idx, items) {
  const nb = items.filter(c => riffs.has(c.key)).map(c => ({ ...c, id: nid++ }));
  if (!nb.length) return;
  push();
  blocks.splice(idx, 0, ...nb);
  ms = new Set(nb.map(b => b.id));
  sel = nb.at(-1).id;
  anchor = nb[0].id;
  all();
  save();
}
function paste() {
  if (!clip.length) {
    toast('Nothing copied yet');
    return;
  }
  const j = lastSelIdx();
  pasteAt(j < 0 ? blocks.length : j + 1, clip);
}
/* consolidate (Ctrl+J): the selected run of riffs becomes one clip that holds them, like a Bitwig audio clip holding audio events.
   Nothing is rendered: the new riff (cn:) keeps the clips as its recipe (riff, trim, loops, tempo, gaps) and plays them from the
   band's riffs (leafClips), so it works on every device. Unpack puts the clips back. */
function consolidate() {
  const sb = selBlocks();
  if (!sb.length) return;
  const i0 = blocks.indexOf(sb[0]),
    i1 = blocks.indexOf(sb.at(-1)),
    grp = blocks.slice(i0, i1 + 1),
    f = grp[0];
  if (grp.length === 1 && !f.off && !f.cl && !f.ph && f.reps === 1 && !f.bpm) {
    toast('Nothing to consolidate: select two or more riffs');
    return;
  }
  if (grp.some(b => !riffs.has(b.key))) return;
  const g0 = grp.map((b, j) => {
    const x = { ...bdata(b), src: rsrc(b), locked: false };
    delete x.sx;
    delete x.sec;
    delete x.sn;
    delete x.note;
    if (!j) delete x.gap;
    return x;
  });
  let k,
    nn = 0;
  do k = 'cn:' + Date.now().toString(36) + (nn++ || '');
  while (riffs.has(k));
  const r = cxRiff(k, g0, cxLabel(g0));
  r.file = r.label;
  if (riffs.get(f.key)?.ts) r.ts = riffs.get(f.key).ts;
  riffs.set(k, r);
  push();
  const nb = { id: nid++, key: k, reps: 1, locked: grp.some(b => b.locked) };
  if (f.gap) nb.gap = f.gap;
  if (f.sec) {
    nb.sec = f.sec;
    if (f.sn) nb.sn = f.sn;
  }
  {
    const LL = layout().L,
      b0 = LL[i0].bt,
      sx = [];
    grp.forEach((b, j) =>
      (b.sx || []).forEach(x => {
        const so = r4(LL[i0 + j].bt + (x.so || 0) - b0);
        sx.push({ ...x, ...(so ? { so } : {}) });
        if (!so) delete sx.at(-1).so;
      })
    );
    if (sx.length) nb.sx = sx;
  }
  const nt = grp
    .map(b => b.note)
    .filter(Boolean)
    .join('\n');
  if (nt) nb.note = nt;
  blocks.splice(i0, grp.length, nb);
  setSel(nb.id);
  all();
  save();
  toast(
    'Consolidated ' +
      grp.length +
      ' riff' +
      (grp.length > 1 ? 's' : '') +
      ' into one clip. ' +
      tapTxt('Right-click', 'Its ⋯ menu') +
      (TOUCH() ? ' unpacks it' : ' it to unpack')
  );
}
function dupSel() {
  if (!ms.size) return;
  const cs = secOn();
  pasteAt(
    lastSelIdx() + 1,
    selBlocks().map(b => ({
      ...bdata(b),
      locked: false,
      sx: cs && b.sx ? b.sx.map(x => ({ ...x })) : undefined
    }))
  );
}
function secRep(cs) {
  const S = blocks.slice(cs.a, cs.z),
    n = S.length,
    g = (b, i) =>
      [
        b.key,
        b.reps,
        b.off || 0,
        b.cl || 0,
        b.ph || 0,
        b.src || 0,
        b.bpm || 0,
        b.muted ? 1 : 0,
        i ? b.gap || 0 : 0
      ].join();
  for (let p = 1; p <= n; p++) {
    if (n % p) continue;
    if (S.every((b, i) => g(b, i % p === 0 ? 0 : 1) === g(S[i % p], i % p === 0 ? 0 : 1)))
      return { p, n: n / p };
  }
  return { p: n, n: 1 };
}
function setSecReps(N) {
  const cs = secOn();
  if (!cs) return false;
  N = Math.max(1, Math.min(16, N));
  const { p, n } = secRep(cs);
  if (N === n) return true;
  push();
  const base = blocks.slice(cs.a, cs.a + p),
    out = [];
  for (let k = 0; k < N; k++)
    base.forEach((b, j) =>
      out.push(k ? { ...b, id: nid++, sx: undefined, locked: false, gap: j ? b.gap : 0 } : b)
    );
  out.forEach(b => {
    if (b.sx === undefined) delete b.sx;
    if (!b.gap) delete b.gap;
  });
  if (cs.b.sl) cs.b.sl = r4((cs.b.sl / n) * N);
  blocks.splice(cs.a, cs.z - cs.a, ...out);
  ms = new Set(out.map(b => b.id));
  sel = out.at(-1).id;
  anchor = out[0].id;
  all();
  save();
  return true;
}
function reps(d) {
  if (!ms.size) return;
  {
    const cs = secOn();
    if (cs) {
      setSecReps(secRep(cs).n + d);
      return;
    }
  }
  push();
  selBlocks().forEach(b => (b.reps = Math.min(16, Math.max(1, b.reps + d))));
  all();
  save();
}
function lockSel() {
  if (!ms.size) return;
  push();
  const v = selBlocks().some(b => !b.locked);
  selBlocks().forEach(b => (b.locked = v));
  all();
  save();
}
function nudge(d) {
  if (!ms.size) return;
  if (lkAny(selBlocks())) return;
  if (secOn() && secMove(d)) return; // a whole section hops past its neighbour section
  if (ms.size === 1) {
    const i = blocks.findIndex(b => b.id === sel),
      b = blocks[i],
      nx = blocks[i + 1],
      g = opt.grid;
    if (d < 0 && b.gap > 0) {
      place(b, { j: i, gap: Math.max(0, b.gap - g) }, false);
      if (!playing) cursor = startOf(b.id);
      all();
      save();
      return;
    }
    if (d > 0 && (!nx || nx.gap > 0)) {
      place(b, { j: i, gap: (b.gap || 0) + Math.min(g, nx ? nx.gap : g) }, false);
      if (!playing) cursor = startOf(b.id);
      all();
      save();
      return;
    }
    const pv = blocks[i - 1],
      o = d > 0 ? nx : pv;
    if (o) {
      push();
      const [x, y] = d > 0 ? [b, nx] : [pv, b];
      const g0 = x.gap || 0;
      setGap(y, g0);
      delete x.gap;
      blocks.splice(d > 0 ? i : i - 1, 2, y, x);
      if (!playing) cursor = startOf(b.id);
      all();
      save();
      return;
    }
  }
  const idx = blocks.map((b, i) => (ms.has(b.id) ? i : -1)).filter(i => i >= 0);
  if (d < 0 ? idx[0] === 0 : idx.at(-1) === blocks.length - 1) return;
  push();
  const a = blocks.slice();
  if (d < 0) {
    for (let i = 1; i < a.length; i++)
      if (ms.has(a[i].id) && !ms.has(a[i - 1].id)) [a[i - 1], a[i]] = [a[i], a[i - 1]];
  } else {
    for (let i = a.length - 2; i >= 0; i--)
      if (ms.has(a[i].id) && !ms.has(a[i + 1].id)) [a[i + 1], a[i]] = [a[i], a[i + 1]];
  }
  blocks = a;
  if (!playing) cursor = startOf(firstSel());
  all();
  save();
}
function step(d, extend) {
  if (!blocks.length) return;
  if (!extend && Math.abs(d) === 1 && secOn() && secStep(d)) return;
  const i = blocks.findIndex(b => b.id === sel);
  const j =
    d === -Infinity
      ? 0
      : d === Infinity
        ? blocks.length - 1
        : Math.min(blocks.length - 1, Math.max(0, i < 0 ? 0 : i + d));
  if (extend && anchor != null && blocks.some(b => b.id === anchor)) {
    const a = blocks.findIndex(b => b.id === anchor);
    ms = new Set(blocks.slice(Math.min(a, j), Math.max(a, j) + 1).map(b => b.id));
    sel = blocks[j].id;
  } else setSel(blocks[j].id);
  if (!playing) cursor = startOf(firstSel());
  all();
  const x = starts[j]?.[0] ?? 0,
    sc = $('#tlScroll');
  if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 80) sc.scrollLeft = x - 40;
}
function loopRange() {
  if (!blocks.length) return null;
  const sb = selBlocks();
  if (sb.length) {
    const a = startOf(sb[0].id),
      z = sb.at(-1);
    return [a, startOf(z.id) + blen(z)];
  }
  return [0, songLen()];
}
function muteSel() {
  if (!ms.size) return;
  push();
  const v = selBlocks().some(b => !b.muted);
  selBlocks().forEach(b => {
    if (v) b.muted = true;
    else delete b.muted;
  });
  all();
  save();
}
function tempoSel(d) {
  if (!ms.size) return;
  push();
  selBlocks().forEach(b => {
    const r = riffs.get(b.key),
      nb = Math.round(Math.min(400, Math.max(20, eb(b) + d)) * 10) / 10;
    if (Math.abs(nb - r.bpm) < 0.05) delete b.bpm;
    else b.bpm = nb;
  });
  all();
  save();
}
function tempoReset() {
  if (!ms.size) return;
  push();
  selBlocks().forEach(b => delete b.bpm);
  all();
  save();
}
function tempoMatch() {
  const sb = selBlocks();
  if (sb.length < 2) return;
  push();
  const t = eb(sb[0]);
  sb.forEach(b => {
    const r = riffs.get(b.key);
    if (Math.abs(t - r.bpm) < 0.05) delete b.bpm;
    else b.bpm = t;
  });
  all();
  save();
}
function sectionSel() {
  const b = blocks.find(x => x.id === firstSel());
  if (!b) return;
  const cs = curSec() || ((b.sx || []).find(x => !x.so) && { b: (b.sx || []).find(x => !x.so) });
  ask(
    'Section name',
    'Name where this section starts, like Intro, Verse or Breakdown. Leave empty to remove it.',
    cs?.b.sec || '',
    v => {
      push();
      v = v.trim().slice(0, 40);
      if (cs) {
        if (v) cs.b.sec = v;
        else secDrop(cs.b);
      } else if (v) {
        const x = { sec: v },
          L = layout().L,
          i0 = blocks.indexOf(b);
        if (ms.size > 1) {
          const iz = Math.max(...blocks.map((y, j) => (ms.has(y.id) ? j : -1)));
          x.sl = r4(L[iz].bt + L[iz].beats - L[i0].bt);
        }
        /* several riffs: the section covers just them */ secPut(x, L[i0].bt);
        selSec = x;
      }
      all();
      save();
    }
  );
}
function selectSection(k) {
  const s = secSpans()[k];
  if (!s) return;
  selSec = s.b;
  if (s.z > s.a) {
    const c = blocks.slice(s.a, s.z);
    ms = new Set(c.map(b => b.id));
    sel = c.at(-1).id;
    anchor = c[0].id;
  }
  if (!playing) cursor = tAtBeat(s.s);
  all();
}
function confirmBox(title, help, ok, cb) {
  const d = $('#askDlg');
  $('#askFd').hidden = true;
  d.classList.remove('mid');
  $('#askTour').hidden = true;
  $('#askAlt').hidden = true;
  $('#askTitle').textContent = title;
  $('#askHelp').textContent = help;
  $('#askIn').style.display = 'none';
  $('#askOk').textContent = ok;
  d.hidden = false;
  d._cb = () => cb();
  setTimeout(() => $('#askOk').focus(), 0);
}
/* name prompt with folder chips: cb(name, folder) */
function askFolder(title, help, val, cb) {
  ask(title, help, val, v => cb(v, $('#askDlg')._fd));
  const d = $('#askDlg'),
    w = $('#askFd');
  d._fd = curFolder();
  const draw = () => {
    w.innerHTML =
      '<em>Folder</em>' +
      folders()
        .map(
          f =>
            `<button type="button" class="sfd${f === d._fd ? ' on' : ''}" role="radio" aria-checked="${f === d._fd}" data-afd="${esc(f)}">${esc(f)}</button>`
        )
        .join('');
  };
  w.onclick = e => {
    const b = e.target.closest('[data-afd]');
    if (!b) return;
    d._fd = b.dataset.afd;
    draw();
    $('#askIn').focus();
  };
  draw();
  w.hidden = false;
}
function ask(title, help, val, cb) {
  const d = $('#askDlg');
  $('#askFd').hidden = true;
  d.classList.remove('mid');
  $('#askTour').hidden = true;
  $('#askAlt').hidden = true;
  $('#askIn').style.display = '';
  $('#askOk').textContent = 'OK';
  $('#askTitle').textContent = title;
  $('#askHelp').textContent = help;
  $('#askIn').value = val;
  d.hidden = false;
  d._cb = cb;
  setTimeout(() => {
    $('#askIn').focus();
    $('#askIn').select();
  }, 0);
}
function startOf(id) {
  const i = blocks.findIndex(b => b.id === id);
  return i < 0 ? 0 : layout().L[i].t;
}
