/* Keyboard shortcuts (rebindable) and timeline zoom (wheel, pinch, slider).
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- shortcuts (rebindable, kept in opt.kb) ---------- */
const selAllF = () => {
  if (!blocks.length) return;
  ms = new Set(blocks.map(b => b.id));
  sel = blocks.at(-1).id;
  anchor = blocks[0].id;
  all();
};
const ACT = [
  ['play', 'Play / pause', ['Space'], toggle],
  [
    'playSel',
    'Play from selection (or use the riff you are trying)',
    ['Enter'],
    e => {
      if (!ms.size || e.target.closest('button,[role=button]')) return false;
      if (aud) return audUse();
      play(startOf(firstSel()));
    }
  ],
  ['undo', 'Undo', ['Ctrl+Z'], doUndo],
  ['redo', 'Redo', ['Ctrl+Y', 'Ctrl+Shift+Z'], doRedo],
  ['save', 'Save song', ['Ctrl+S'], () => saveSong()],
  ['selAll', 'Select all', ['Ctrl+A'], selAllF],
  [
    'clear',
    'Clear selection (or put back the riff you were trying)',
    ['Escape'],
    () => {
      if (aud) return audBack();
      setSel(null);
      all();
    }
  ],
  ['prev', 'Select previous riff', ['ArrowLeft'], () => step(-1)],
  ['next', 'Select next riff', ['ArrowRight'], () => step(1)],
  ['selPrev', 'Extend selection left', ['Shift+ArrowLeft'], () => step(-1, true)],
  ['selNext', 'Extend selection right', ['Shift+ArrowRight'], () => step(1, true)],
  ['first', 'Select first riff', ['Home'], () => step(-Infinity)],
  ['last', 'Select last riff', ['End'], () => step(Infinity)],
  ['selFirst', 'Extend selection to start', ['Shift+Home'], () => step(-Infinity, true)],
  ['selLast', 'Extend selection to end', ['Shift+End'], () => step(Infinity, true)],
  ['moveL', 'Move riffs left', ['Alt+ArrowLeft', 'Ctrl+ArrowLeft'], () => nudge(-1)],
  ['moveR', 'Move riffs right', ['Alt+ArrowRight', 'Ctrl+ArrowRight'], () => nudge(1)],
  [
    'copy',
    'Copy',
    ['Ctrl+C'],
    () => {
      if (!ms.size) return false;
      copySel();
    }
  ],
  [
    'cut',
    'Cut',
    ['Ctrl+X'],
    () => {
      if (!ms.size) return false;
      copySel();
      delSel();
    }
  ],
  [
    'paste',
    'Paste after selection',
    ['Ctrl+V'],
    () => {
      if (!clip.length) return false;
      paste();
    }
  ],
  ['dup', 'Duplicate', ['Ctrl+D'], dupSel],
  [
    'cons',
    'Consolidate into one riff',
    ['Ctrl+J'],
    () => {
      if (!ms.size) return false;
      consolidate();
    }
  ],
  ['del', 'Remove selected riffs', ['Delete', 'Backspace'], delSel],
  ['repUp', 'More repeats', ['+', '='], () => reps(1)],
  ['repDn', 'Fewer repeats', ['-', '_'], () => reps(-1)],
  [
    'tUp',
    'Tempo +1',
    ['Shift+ArrowUp'],
    () => {
      if (!ms.size) return false;
      tempoSel(1);
    }
  ],
  [
    'tDn',
    'Tempo −1',
    ['Shift+ArrowDown'],
    () => {
      if (!ms.size) return false;
      tempoSel(-1);
    }
  ],
  [
    'tUp10',
    'Tempo +10',
    ['Ctrl+Shift+ArrowUp'],
    () => {
      if (!ms.size) return false;
      tempoSel(10);
    }
  ],
  [
    'tDn10',
    'Tempo −10',
    ['Ctrl+Shift+ArrowDown'],
    () => {
      if (!ms.size) return false;
      tempoSel(-10);
    }
  ],
  ['lock', 'Lock or unlock', ['L'], lockSel],
  ['mute', 'Mute or unmute', ['M'], muteSel],
  [
    'section',
    'Name a section',
    ['N'],
    () => {
      if (!ms.size) return false;
      sectionSel();
    }
  ],
  [
    'swap',
    'Swap for a random riff',
    ['S'],
    () => {
      if (ms.size !== 1) return false;
      swap();
    }
  ],
  ['rand', 'Randomise', ['R'], randomise],
  ['dice', 'Random riff (tries one in the selected slot)', ['D'], rndRiff],
  ['click', 'Metronome on or off', ['C'], () => $('#clickB').click()],
  ['loop', 'Loop on or off', [], () => $('#loopB').click()],
  ['stop', 'Stop', [], () => $('#stop').click()],
  ['fit', 'Fit song to window', [], fit],
  ['map', 'Tempo map', ['T'], () => $('#mapBtn').click()],
  [
    'help',
    'Shortcuts',
    ['?', '/'],
    () => {
      $('#keys').hidden = !$('#keys').hidden;
      renderKb();
    }
  ],
  ['zoom', 'Zoom the timeline (wheel)', ['Ctrl+Wheel'], null],
  ['cut', 'Split a riff (hold Alt for the cut line)', ['Alt+Click'], null]
];
const kbOf = id => (opt.kb && opt.kb[id]) || ACT.find(a => a[0] === id)[2];
const MODK = ['Control', 'Shift', 'Alt', 'Meta'];
const mods = (e, shiftOk) =>
  [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', shiftOk && e.shiftKey && 'Shift'].filter(Boolean);
function comboOf(e) {
  if (MODK.includes(e.key)) return null;
  const one = e.key.length === 1 && e.key !== ' ',
    k = e.key === ' ' ? 'Space' : one ? e.key.toUpperCase() : e.key;
  return [...mods(e, !one || ((e.ctrlKey || e.metaKey || e.altKey) && /^[a-z0-9]$/i.test(e.key))), k].join(
    '+'
  );
}
const prettyKey = c =>
  (c === '+' ? ['+'] : c.endsWith('++') ? [...c.slice(0, -2).split('+'), '+'] : c.split('+'))
    .map(x =>
      x.replace(/^Arrow(Left|Right|Up|Down)$/, (m, d) => ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[d])
    )
    .join(' ');
let kbCap = null;
function renderKb() {
  $('#kbList').innerHTML = ACT.map(
    ([id, label]) =>
      `<dt>${kbOf(id)
        .map(
          (c, j) =>
            `<span class="kc"><button class="kb${kbCap && kbCap.id === id && kbCap.j === j ? ' cap' : ''}" data-kid="${id}" data-j="${j}">${kbCap && kbCap.id === id && kbCap.j === j ? 'Press keys…' : esc(prettyKey(c))}</button><button class="kx" data-kx="${id}" data-j="${j}" aria-label="Remove ${esc(c)}">×</button></span>`
        )
        .join(
          ''
        )}${kbCap && kbCap.id === id && kbCap.j === kbOf(id).length ? '<button class="kb cap">Press keys…</button>' : `<button class="ka" data-ka="${id}" aria-label="Add a shortcut for ${esc(label)}">+</button>`}</dt><dd>${esc(label)}</dd>`
  ).join('');
}
function setKb(id, j, c) {
  const all = {};
  for (const [a] of ACT) all[a] = kbOf(a).slice();
  for (const a in all)
    if (a !== id) {
      const i = all[a].indexOf(c);
      if (i >= 0) {
        all[a].splice(i, 1);
        toast(prettyKey(c) + ' moved from "' + ACT.find(x => x[0] === a)[1] + '"');
      }
    }
  const l = all[id].filter((x, i) => i !== j && x !== c);
  l.splice(Math.min(j, l.length), 0, c);
  all[id] = l;
  opt.kb = {};
  for (const [a, , d] of ACT) if (JSON.stringify(all[a]) !== JSON.stringify(d)) opt.kb[a] = all[a];
  save();
}
$('#kbList').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.kx) {
    const id = b.dataset.kx,
      l = kbOf(id).slice();
    l.splice(+b.dataset.j, 1);
    opt.kb = { ...(opt.kb || {}), [id]: l };
    save();
    kbCap = null;
    return renderKb();
  }
  if ((b.dataset.kid || b.dataset.ka) === 'cut') return;
  if (b.dataset.kid) {
    kbCap = { id: b.dataset.kid, j: +b.dataset.j, c: null };
    return renderKb();
  }
  if (b.dataset.ka) {
    kbCap = { id: b.dataset.ka, j: kbOf(b.dataset.ka).length, c: null };
    return renderKb();
  }
});
$('#kbReset').onclick = () => {
  opt.kb = {};
  kbCap = null;
  save();
  renderKb();
  toast('Shortcuts back to defaults');
};
addEventListener(
  'keydown',
  e => {
    if (!kbCap) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (kbCap.id === 'zoom') return;
    const c = comboOf(e);
    if (c) kbCap.c = c;
  },
  true
);
addEventListener(
  'keyup',
  e => {
    if (!kbCap || !kbCap.c) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const k = kbCap;
    kbCap = null;
    setKb(k.id, k.j, k.c);
    renderKb();
  },
  true
);
addEventListener(
  'wheel',
  e => {
    if (!kbCap || kbCap.id !== 'zoom') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const k = kbCap;
    kbCap = null;
    setKb(k.id, k.j, [...mods(e, true), 'Wheel'].join('+'));
    renderKb();
  },
  { capture: true, passive: false }
);
document.addEventListener(
  'pointerdown',
  e => {
    if (kbCap && !e.target.closest('#kbList .cap')) {
      kbCap = null;
      setTimeout(renderKb, 0);
    }
  },
  true
);
/* zoom: redraw at the new zoom on the next frame, so the timeline stays sharp while it zooms (wheel, trackpad pinch, touch pinch) */
const zm = { np: 0, ax: 0, t: 0, raf: 0 };
/* the furthest out is the whole song fitting the screen */
function minPps() {
  return songLen() ? Math.min(fitPps(), pps) : 6;
}
function zoomTo(np, ax, t) {
  zm.np = Math.min(160, Math.max(minPps(), np));
  zm.ax = ax;
  zm.t = t;
  if (!zm.raf) zm.raf = requestAnimationFrame(zoomNow);
}
function zoomFlush() {
  if (renderTL.pp !== pps) {
    clearTimeout(zm.full);
    renderTL();
  }
} // a riff is about to be grabbed: redraw it at the real zoom first
function zoomNow() {
  zm.raf = 0;
  if (Math.abs(zm.np - pps) < 1e-3) return;
  const sc = $('#tlScroll'),
    il = inner.getBoundingClientRect().left,
    sl = sc.scrollLeft;
  /* read before changing anything, so the page lays out once per frame */ pps = zm.np;
  opt.autoFit = false;
  $('#fit').classList.remove('on');
  $('#zoom').min = minPps();
  $('#zoom').value = pps;
  renderTL(true);
  clearTimeout(zm.full);
  zm.full = setTimeout(() => renderTL(), 200);
  sc.scrollLeft = sl + zm.t * pps - (zm.ax - il);
  clearTimeout(save.z);
  save.z = setTimeout(save, 300);
}
/* touch: two fingers pinch to zoom the timeline around them, and pan it. Redrawing swaps the riff the finger is on for a new one, so the gesture also listens on the touched elements themselves (touches stay with them). */
{
  const sc = $('#tlScroll');
  let pz = null,
    tg = [];
  const seen = new WeakSet();
  const mid = t => ({
    x: (t[0].clientX + t[1].clientX) / 2,
    d: Math.max(20, Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY))
  });
  const mv = e => {
    if (seen.has(e)) return;
    seen.add(e);
    if (!pz || e.touches.length !== 2) return;
    e.preventDefault();
    const m = mid(e.touches);
    zoomTo((pz.p * m.d) / pz.d, m.x, pz.t);
  };
  const tend = e => {
    if (seen.has(e)) return;
    seen.add(e);
    if (pz && e.touches.length < 2) {
      pz = null;
      tg.forEach(el => {
        el.removeEventListener('touchmove', mv);
        el.removeEventListener('touchend', tend);
        el.removeEventListener('touchcancel', tend);
      });
      tg = [];
    }
    if (!e.touches.length) setTimeout(() => (pinchOn = false), 50);
  };
  sc.addEventListener(
    'touchstart',
    e => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const m = mid(e.touches);
      pz = { d: m.d, p: pps, t: (m.x - inner.getBoundingClientRect().left) / pps };
      pinchOn = true;
      for (const t of e.touches)
        if (t.target !== sc && !tg.includes(t.target)) {
          tg.push(t.target);
          t.target.addEventListener('touchmove', mv, { passive: false });
          t.target.addEventListener('touchend', tend);
          t.target.addEventListener('touchcancel', tend);
        }
    },
    { passive: false }
  );
  sc.addEventListener('touchmove', mv, { passive: false });
  sc.addEventListener('touchend', tend);
  sc.addEventListener('touchcancel', tend);
}
/* wheel zoom keeps the spot under the mouse still; trackpad pinch (small steps) zooms smoothly by how far you pinch */
addEventListener(
  'wheel',
  e => {
    const c = [...mods(e, true), 'Wheel'].join('+');
    if (!kbOf('zoom').includes(c)) return;
    e.preventDefault();
    const sc = $('#tlScroll'),
      sr = sc.getBoundingClientRect(),
      over = e.clientX >= sr.left && e.clientX <= sr.right && e.clientY >= sr.top && e.clientY <= sr.bottom;
    const ax = over ? e.clientX : sr.left + sr.width / 2,
      base = zm.raf ? zm.np : pps,
      dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    const f = Math.min(1.15, Math.max(1 / 1.15, Math.exp(-dy * 0.0014)));
    if (!dy) return;
    zoomTo(base * f, ax, zm.raf ? zm.t : (ax - inner.getBoundingClientRect().left) / pps);
  },
  { passive: false }
);
document.addEventListener('keydown', e => {
  if (!ctxEl.hidden) return;
  if (e.key === 'Escape' && !$('#askDlg').hidden) {
    $('#askDlg').hidden = true;
    return;
  }
  if (!$('#askDlg').hidden) return;
  if (e.key === 'Escape' && !$('#mapDlg').hidden) {
    $('#mapDlg').hidden = true;
    return;
  }
  if (e.key === 'Escape' && !$('#codeDlg').hidden) {
    $('#codeDlg').hidden = true;
    return;
  }
  if (!$('#codeDlg').hidden) return;
  if (e.key === 'Escape' && !$('#keys').hidden) {
    $('#keys').hidden = true;
    return;
  }
  if (e.target.closest('input,textarea,select')) return;
  const c = comboOf(e);
  if (!c) return;
  const a = ACT.find(([id, , , f]) => f && kbOf(id).includes(c));
  if (!a) return;
  if (a[3](e) !== false) e.preventDefault();
});
$('#keysBtn').onclick = () => {
  $('#keys').hidden = !$('#keys').hidden;
  kbCap = null;
  renderKb();
};
$('#keysClose').onclick = () => {
  $('#keys').hidden = true;
};
