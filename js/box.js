/* The Riffs / Browse box (setTab, renderSel, notes), source tempo and bars, and all(), the redraw hub.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
function barsAsk(k) {
  const r = riffs.get(k);
  if (!r) return;
  const d = r.dur || r.buf?.duration,
    full = d ? fullBars(r, d) : r.bars;
  ask(
    'Riff length',
    'How many bars ' +
      r.label +
      ' lasts before it loops' +
      (d ? '. The whole recording is ' + rx(full) + ' bars; leave it empty for that' : '') +
      '. Riffs already on the timeline keep their length.',
    rx(r.bars),
    v => {
      v = String(v).trim();
      push();
      if (!v || (d && Math.abs(parseFloat(v) - full) < 1e-6)) delete bfix[k];
      else {
        const n = parseFloat(v.replace(',', '.'));
        if (!(n > 0 && n <= 256)) {
          toast('Length must be more than 0 bars');
          return;
        }
        bfix[k] = r4(n);
      }
      all();
      save();
    }
  );
}
function swapIn(k) {
  if (!ms.size || !riffs.has(k)) return;
  if (lkAny(selBlocks())) return;
  const old = selBlocks()[0].key,
    back = !!rpl;
  rpl = null;
  if (ms.size === 1) return audSet(selBlocks()[0], k, freshClip);
  push();
  selBlocks().forEach(b => {
    b.key = k;
    delete b.bpm;
    delete b.cl;
    delete b.off;
    delete b.ph;
    delete b.src;
  });
  stopPv();
  bk = old;
  all();
  save(); // every clip is its own copy: swapping (even the same riff) drops in a fresh, whole take of it
  const nm = x => {
    const r = riffs.get(x);
    return r.label + ' (' + (r.noBpm ? '?' : fmt(r.bpm)) + ')';
  };
  toast('Swapped: ' + nm(k) + ' in, ' + nm(old) + ' back in the browser');
}
// + in Browse (and Enter / double-click): drop the riff at the playhead, on the grid; the playhead then moves to its end so repeated adds line up
const addRiff = k => {
  const g = putRiff(k, songLen(), opt.grid);
  /* always right after the last riff (the start of an empty timeline) */ if (!g) return;
  const b = g.at(-1);
  if (!playing) {
    const L = layout().L[blocks.indexOf(b)];
    if (L) cursor = L.t + L.len;
  }
  all();
  save();
  zoomAdd(g);
  return g;
};

function songsShut() {
  if (opt.songsOpen) {
    songShow(false);
    renderSongs();
    save();
  }
} // picking a riff or opening Riffs / Browse folds the song list away
const sheet = { open() {}, quiet: false, tap: false }; // tap: the last touch was a quick tap (not a hold or a drag), the only thing that pops the sheet open
{
  let t0 = 0,
    x0 = 0,
    y0 = 0;
  document.addEventListener(
    'pointerdown',
    e => {
      sheet.tap = false;
      t0 = Date.now();
      x0 = e.clientX;
      y0 = e.clientY;
    },
    true
  );
  document.addEventListener(
    'pointerup',
    e => {
      sheet.tap = Date.now() - t0 < 400 && Math.hypot(e.clientX - x0, e.clientY - y0) < 12;
    },
    true
  );
} // phones: opens the Riffs / Browse sheet (set up with the events)
function setTab() {
  const r = ms.size > 0,
    f = !!opt.flt || !r;
  /* Browse always shows the search bar and filters (magnifier lit) */ opt.tab = r ? 'r' : 'b';
  const t = $('#tabR');
  t.textContent = r ? (secOn() ? 'Section' : 'Riffs') : 'Browse';
  /* the search row open = browsing, even with a riff selected */ $('#selWrap').hidden = !r;
  $('#more2').classList.toggle('off', !r);
  $('#bhR').hidden = !r;
  $('#binList').hidden = r;
  $('#bhB').hidden = !f;
  $('#pane').classList.toggle('flt', f);
  const fb = $('#fltB');
  fb.setAttribute('aria-expanded', f);
  $('#swipeOpen').hidden = r;
  $('#bDice').hidden = r && !(f && ms.size === 1);
  /* Browse, or one riff selected with the search row / list open (it rolls into that slot) */ if (!r) {
    if (!(opt.songsOpen && qShow.sq)) qShow(true);
  } else qShow(f && !(opt.songsOpen && qShow.sq));
  tmDock();
  zvSync();
} // one box: the selected riff (Riffs), or every riff when nothing is selected (Browse)
function renderSel() {
  if (zvHeld) {
    zvStale = true;
    return;
  }
  if (aud && (ms.size !== 1 || sel !== aud.id || !blocks.some(x => x.id === aud.id))) {
    audRevert();
    return all();
  }
  setTab();
  if (sel != null && sel !== renderSel.last) {
    songsShut();
    if (lastPT === 'touch' && !sheet.quiet && sheet.tap) sheet.open();
  }
  renderSel.last = sel;
  if (document.activeElement?.id === 'selNote') return;
  const b = blocks.find(b => b.id === sel),
    el = $('#sel'),
    i = blocks.findIndex(x => x.id === sel);
  const tpo = val =>
    `<span id="tNum" role="button" tabindex="0" aria-haspopup="dialog" title="Change the tempo">${val}</span>`;
  const repsC = v =>
    `<button id="bRep" class="rp1" aria-haspopup="dialog" aria-label="Repeats ${v}" title="Repeats (+ / −)">${v}</button>`;
  const cs0 = secOn(),
    sn = cs0 && secNb(cs0),
    w = cs0 ? 'section' : 'riff';
  const hdr = (lk, mu, one, n) =>
    `<button id="bLock" class="${lk ? 'on' : ''}" aria-label="${lk ? 'Unlock' : 'Lock'}${cs0 ? ' section' : ''}" title="${lk ? 'Locked: click to unlock' : cs0 ? 'Lock this section: its riffs stay put when you randomise' : 'Lock in place'} (L)">${I('lock')}</button><button id="bMute" class="${mu ? 'on' : ''}" aria-label="${mu ? 'Unmute' : 'Mute'}" title="${mu ? 'Muted: click to unmute' : 'Mute'} (M)">${I('mute')}</button><button id="bL" aria-label="Previous ${w}" title="Select the previous ${w} (←)" ${(cs0 ? sn.p : i > 0) ? '' : 'disabled'}><svg class="ic arw" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 5l-7 7 7 7"/></svg></button><button id="bR" aria-label="Next ${w}" title="Select the next ${w} (→)" ${(cs0 ? sn.n : i >= 0 && i < blocks.length - 1) ? '' : 'disabled'}><svg class="ic arw" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7"/></svg></button><button id="bDel" aria-label="Remove${cs0 ? ' section' : ''}" title="Remove${cs0 ? ' this section and its riffs' : ''} (Delete)">${I('trash')}</button>`;
  const acts = (lk, mu, one, n) => {
    $('#bhR').innerHTML = hdr(lk, mu, one, n);
    tmDock();
    const ad = one && audOn(b);
    return `<div class="ra">${ad ? `<button id="tryX" class="sw tx" aria-label="Put the original back" title="Put ${esc(riffs.get(aud.o.key)?.label || 'the original')} back (Esc)"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : `<button class="sw" id="bSwap" aria-label="Pick a riff from the list" title="${one ? 'Pick a riff from the list to try here' : 'Pick a riff from the list for these'}"><svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4"/><path d="M20 16H6l4 4"/></svg></button>`}<button class="dz${ad ? ' aud' : ''}" id="bRnd" aria-label="${ad ? 'Try another random riff' : 'Randomise'}" title="${ad ? 'Try another (S). Undo steps back through them; ✕ or hold puts back ' + esc(riffs.get(aud.o.key)?.label || 'the original') : one ? 'Try a random riff here (S)' : 'Randomise these riffs'}">${I('dice')}</button>${ad ? `<button id="tryUse" class="tu" aria-label="Keep this riff" title="Keep this riff (Enter)">${I('check')}</button>` : `<button id="bDup" aria-label="Duplicate" title="Duplicate after (Ctrl+D)">${I('dup')}</button>`}<button id="bPlay" class="${playing ? 'on' : ''}" aria-label="${playing ? 'Stop' : one ? 'Play from this riff' : 'Play from here'}" title="${playing ? 'Stop' : one ? 'Play from this riff' : cs0 ? 'Play from the start of this section' : 'Play from the first of these riffs'}" ${one || playing || ms.size ? '' : 'disabled'}>${I(playing ? 'stop' : 'play')}</button></div>`;
  };
  const box = (c, inner, cls = '') =>
    `<div class="deck${cls}" style="--c:${c}">${cs0 ? `<button class="nav" data-smove="-1" aria-label="Move section earlier" title="Move this section before the previous one (Alt ←)" ${sn.p ? '' : 'disabled'}>‹</button>` : `<button class="nav" data-pstep="-1" aria-label="Previous riff number" title="Swap to the previous riff number (same bandmate)" ${ms.size === 1 && riffs.size > 1 ? '' : 'disabled'}>‹</button>`}<div class="rc big">${inner}<div id="noteSlot"></div></div>${cs0 ? `<button class="nav" data-smove="1" aria-label="Move section later" title="Move this section after the next one (Alt →)" ${sn.n ? '' : 'disabled'}>›</button>` : `<button class="nav" data-pstep="1" aria-label="Next riff number" title="Swap to the next riff number (same bandmate)" ${ms.size === 1 && riffs.size > 1 ? '' : 'disabled'}>›</button>`}</div>`;
  if (ms.size > 1 || cs0) {
    const sb = selBlocks(),
      lk = sb.every(x => x.locked),
      mu = sb.every(x => x.muted),
      bars = sb.reduce((a, x) => a + nbt(x), 0) / 4,
      cs = cs0,
      same = sb.every(x => eb(x) === eb(sb[0]));
    el.innerHTML = box(
      cs ? secColours()(cs.b.sec) : same ? col(eb(sb[0])) : 'var(--ink)',
      `<div class="rt"><b>${cs ? `<span id="secName" class="secnm" role="button" tabindex="0" aria-haspopup="dialog" title="Rename this section">${esc(cs.b.sec)}</span>` : sb.length + ' riffs'}${heart(cs ? coKey(sb, cs.b.sec) : sb.length > 1 ? coKey(sb) : clipKey(sb[0]))}</b>${tpo(same ? fmt(eb(sb[0])) + ' bpm' : 'mixed bpm')}</div>${(n => `<span class="lenrow"><button id="bRep" class="blen" aria-haspopup="dialog" title="${cs ? 'Repeat this section' : 'Repeats'}" aria-label="${rx(bars)} bars. ${cs ? 'Repeat this section' : 'Repeats'} ${n}">${rx(bars)} bar${bars === 1 ? '' : 's'}${n !== '×1' && n !== '×…' ? ' <span class="cutof">' + (cs ? 'section ' : '') + n + '</span>' : ''}</button></span>`)(cs ? '×' + secRep(cs).n : (r => (sb.every(x => x.reps === r) ? '×' + rx(r) : '×…'))(sb[0].reps))}${acts(lk, mu, false, '')}`
    );
  } else if (!b) {
    $('#bhR').innerHTML = '';
    tmDock();
    el.innerHTML = box('var(--mu)', '<div class="rt"><b>Select a riff on timeline</b></div>', ' none');
  } else {
    const r = riffs.get(b.key),
      bp = eb(b);
    el.innerHTML = box(
      col(bp),
      `${zvRiffs(r, b)}<div class="rt"><b>${esc(r.label)}${heart(clipKey(b))}</b>${tpo(tstr(b) + ' bpm')}</div><span class="lenrow"><button id="bLen" class="blen" aria-haspopup="dialog" title="Change the length" aria-label="${rx(nbt(b) / 4)} bars. Change the length">${rx(nbt(b) / 4)} bar${nbt(b) / 4 > 1 ? 's' : ''}${Math.abs(b.reps - 1) > 1e-6 ? ' <span class="cutof">' + rx(clen(b) / 4) + '-bar loop ×' + rx(b.reps) + '</span>' : clen(b) < rbt(b) - 1e-6 ? ' <span class="cutof">cut from ' + rx(rbt(b) / 4) + '</span>' : ''}</button>${b.cl || b.off || b.ph || b.reps !== 1 ? `<button id="bRst" class="lrst" aria-label="Reset the length" title="Back to the whole recording, played once (${rx(rbt(b) / 4)} bars)"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg></button>` : ''}</span>${acts(b.locked, b.muted, true, '×' + rx(b.reps))}`,
      audOn(b) ? ' aud' : ''
    );
  }
  if (cs0)
    tipOnce(
      'sec',
      '#sel .deck',
      'Section selected. Play starts from here. Drag the section bar above the riffs to move it, or its edges to resize it.'
    );
  else if (b && ms.size === 1)
    tipOnce(
      'mini',
      '#sel .zv',
      tapTxt(
        'Click the waveform to play from there. Hold the red tab to set the length, the white one to trim the start. Alt+click cuts.',
        'Tap the waveform to play from there. Hold the red tab to set the length, the white one to trim the start.'
      )
    );
  $('#noteSlot').appendChild(noteWrap);
  zvSync('r');
}

function noteTarget() {
  const cs = secOn();
  if (cs) return { kind: 'sec', b: cs.b, label: 'Section · ' + cs.b.sec };
  if (ms.size === 1) {
    const b = blocks.find(x => x.id === sel);
    if (b) {
      const r = riffs.get(b.key);
      return {
        kind: 'part',
        b,
        label:
          `Riff ${blocks.indexOf(b) + 1} on the timeline · ${r.label}` +
          (cs ? ' (section ' + cs.b.sec + ')' : '')
      };
    }
  }
  return null;
}
const grow = ta => {
  ta.style.height = 'auto';
  ta.style.height = ta.scrollHeight + 2 + 'px';
};
function secAtSel() {
  const cs = curSec();
  if (cs) return cs;
  const i = blocks.findIndex(x => x.id === sel);
  if (i < 0 || ms.size !== 1) return null;
  return secSpans().find(s => i >= s.a && i < s.z) || null;
}
function renderNotes() {
  grow($('#songNotes'));
  const t = noteTarget(),
    ta = $('#selNote'),
    key = t ? t.kind + t.b.id : '';
  $('#selNoteLbl').textContent = t ? (t.kind === 'sec' ? t.b.sec + ' notes' : 'Riff notes') : 'Notes';
  noteWrap.style.display = t ? '' : 'none';
  ta.disabled = !t;
  $('#selNoteHint').textContent = t ? '' : '';
  ta.placeholder = t
    ? t.kind === 'sec'
      ? 'What happens in this section: dynamics, transitions, vocals…'
      : 'Notes on this riff: picking, feel, changes to try…'
    : '';
  if (ta._k !== key || document.activeElement !== ta) {
    ta.value = t ? (t.kind === 'sec' ? t.b.sn : t.b.note) || '' : '';
    ta._k = key;
    ta._t = t;
  }
  grow(ta);
}
function renderOpts() {
  $('#mNew').classList.toggle('on', opt.mode === 'new');
  $('#mShuf').classList.toggle('on', opt.mode === 'shuffle');
  $('#lenRow').parentNode.style.display = opt.mode === 'new' ? '' : 'none';
  $('#onceLbl').style.display = opt.mode === 'new' ? '' : 'none';
  $('#oReps').parentNode.style.display = opt.mode === 'new' ? '' : 'none';
  $('#go').removeAttribute('data-tip');
  $('#lenOut').textContent = rLen ?? opt.len;
  $('#oSmooth').checked = opt.smooth;
  $('#oReps').checked = opt.reps;
  $('#oOnce').checked = opt.once;
  $('#clickB').classList.toggle('on', opt.click);
  $('#loopB').classList.toggle('on', opt.loop);
  ['clickB', 'loopB'].forEach(i =>
    $('#' + i).setAttribute('aria-pressed', $('#' + i).classList.contains('on'))
  );
  $('#gridSel').value = String(opt.grid);
  gFace();
  const locked = blocks.filter(b => b.locked).length;
  $('#go').title = $('#go')._t =
    'Randomise (R). ' +
    (opt.mode === 'new'
      ? 'Builds a new running order from all riffs.'
      : 'Reorders the riffs already on the timeline.') +
    (opt.smooth
      ? ' Group tempos keeps riffs of the same or close tempo together in sections, so tempo changes are rare.'
      : '') +
    (locked
      ? ` ${locked} locked riff${locked > 1 ? 's stay' : ' stays'} in place.`
      : ' Lock a riff to keep it in place.');
  const songNames = Object.keys(songs);
  renderSongs();
}
/* source tempo: the tempo a recording was really played at (fixes a wrong filename). Kept per riff in tfix and re-applied whenever the riff list is rebuilt. */
const tfix = {},
  bfix = {},
  tmfix = {}; // tmfix: tempo changes inside a recording, {key:[[riff beat,bpm],...]} after its start
// bfix: riff lengths in bars set by hand
/* a riff is as long as its whole recording (to the beat), unless its length was set by hand */
const trueBars = (dur, bpm) => Math.max(0.25, Math.ceil((dur * bpm) / 60 - 0.2) / 4); // all the audio counts: round up to the next beat (under 0.2 of a beat is encoder padding)
function setBars(r, nb, pin = true) {
  nb = r4(nb);
  if (!(nb > 0) || Math.abs(nb - r.bars) < 1e-6) return false;
  if (pin)
    blocks.forEach(b => {
      if (b.key === r.key && !b.cl) b.cl = r4(rbt(b));
    });
  r.bars = nb;
  r._pl = null;
  return true;
} // clips already placed keep their length
const fullBars = (r, d) =>
  r.tmap ? Math.max(0.25, Math.ceil(tbeat(r.tmap, d) - 0.2) / 4) : trueBars(d, r.bpm);
function tmApply() {
  for (const [k, r] of riffs) {
    if (isCn(k) || r.noBpm) continue;
    const c = tmfix[k];
    if (c?.length) {
      const m = [[0, r.bpm], ...c];
      if (JSON.stringify(m) !== JSON.stringify(r.tmap)) {
        r.tmap = m;
        r._pl = null;
      }
    } else if (r.tmap) {
      delete r.tmap;
      r._pl = null;
    }
  }
}
function fixBars() {
  for (const [k, r] of riffs) {
    if (isCn(k) || r.noBpm) continue;
    const d = r.dur || r.buf?.duration;
    if (!d) continue;
    setBars(r, bfix[k] ?? fullBars(r, d), k in bfix);
  }
} // whole clips grow with an automatic length; a hand-set one keeps placed clips as they are
function applySrc(r, v) {
  const dur = r.dur || r.buf?.duration || rlen(r);
  blocks.forEach(b => {
    if (b.key === r.key && !b.src && (b.cl || b.off || b.ph)) b.src = r.bpm;
  }); // cut clips keep their own reading
  r.bpm = v;
  r.noBpm = false;
  r.bars = bfix[r.key] ?? trueBars(dur, v);
  for (const k of [...RB.cache.keys()]) if (k.startsWith(r.key + '@')) RB.cache.delete(k);
  blocks.forEach(b => {
    if (b.key === r.key && b.bpm === v) delete b.bpm;
  });
}
function setSrcClip(b, v) {
  if (!(v >= 20 && v <= 400)) return;
  const r = riffs.get(b.key),
    old = rsrc(b),
    f = v / old;
  push();
  if (b.off) b.off = r4(b.off * f);
  if (b.cl) b.cl = r4(b.cl * f);
  if (b.ph) b.ph = r4(b.ph * f);
  b.src = v;
  delete b.bpm; // the timeline takes the clip's true tempo from where it starts
  all();
  save();
  toast('This clip is now treated as recorded at ' + fmt(v) + ' bpm');
}
const isCut = b => !!(b.cl || b.off || b.ph || b.src);
function setSrc(k, v, b) {
  const r = riffs.get(k);
  if (!r || !(v >= 20 && v <= 400)) return;
  push();
  tfix[k] = v;
  applySrc(r, v);
  if (b) delete b.bpm;
  all();
  save();
  toast(r.label + ' is now treated as recorded at ' + fmt(v) + ' bpm');
}
function all() {
  lkGuard();
  secNorm();
  for (const k in tfix) {
    const r = riffs.get(k);
    if (r && r.bpm !== tfix[k]) applySrc(r, tfix[k]);
  }
  tmApply();
  fixBars();
  if (playing && blocks.length && sig() !== playing.sig) replan();
  autoZoom();
  renderTL();
  renderBin();
  renderSel();
  renderOpts();
  renderNotes();
}
