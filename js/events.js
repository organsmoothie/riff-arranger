/* UI wiring: buttons, phone sheet, fit/zoom hold, Songs animation, list row drag, the + after the last riff.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- events ---------- */
$('#play').onclick = toggle;
$('#play2').onclick = toggle;
$('#undoB').onclick = $('#undo2').onclick = doUndo;
$('#redoB').onclick = $('#redo2').onclick = doRedo;
/* phones: Riffs / Browse is a sheet over the bottom; tap a tab or the handle (or swipe it) to open or close it */
/* phones: the edit tool (Move/Cut/Select) sits first in the Riffs button row, where the repeat button was; with nothing selected (or in Browse) it goes back to the tab row */
function gFace() {
  const s = $('#gridSel'),
    f = $('#gridFace');
  if (s && f) f.textContent = (s.options[s.selectedIndex]?.text || '').replace(' bar', '');
}
function tmDock() {
  const tm = (tmDock.el ||= $('#tmode')),
    bh = $('#pane .bh');
  if (!tm || !bh || !matchMedia(PHONE).matches) return;
  if (tm.parentNode !== bh || tm.nextSibling !== $('#undo2')) bh.insertBefore(tm, $('#undo2'));
} // phones: the edit tool sits next to undo
const PHONE = '(pointer:coarse) and (max-height:520px) and (orientation:landscape),(max-width:700px)'; // the sheet layout
{
  const pn = $('#pane'),
    tb = $('#tbar'),
    bh = pn.querySelector('.bh'),
    mm = matchMedia(PHONE),
    ls = matchMedia('(pointer:coarse) and (max-height:520px) and (orientation:landscape)');
  const pm = matchMedia('(max-width:700px)'),
    mn = $('main'),
    tl = document.querySelector('section.tl');
  const place = () => {
    const up = false;
    mn.classList.toggle('up', up);
    if (up && mn.nextElementSibling !== tl) tl.before(mn);
    else if (!up && tl.nextElementSibling !== mn) tl.after(mn);
  }; // phones upright: Riffs / Browse above the timeline
  const tlb = document.querySelector('.tlbar'),
    pw = $('#go').closest('.popw'),
    pwHome = pw.parentNode,
    tm = $('#tmode'),
    tmHome = tm.parentNode,
    tmNext = tm.nextSibling;
  const sgw = $('#songTog').closest('.sgw'),
    sbc = $('.top .sbc'),
    lds = $('.top .loads'),
    sbh = sgw.parentNode,
    top = lds.parentNode,
    sb = $('#songBar'),
    sbNext = sb.nextElementSibling;
  const grd = tlb.querySelector('label.grid'),
    tlS = tlb.parentNode;
  tlS.append(grd); // the grid snap is pinned at the right end of the tempo row everywhere
  const gTop = () => {
    const t = $('#ruler').getBoundingClientRect().top - tlS.getBoundingClientRect().top;
    tlS.style.setProperty('--gTop', Math.round(t + 1) + 'px');
  };
  {
    const ro = new ResizeObserver(gTop);
    ro.observe($('#tlScroll'));
    ro.observe(tlS);
    ro.observe($('#songBar'));
  }
  addEventListener('resize', gTop);
  const sfd = $('#songFolders'),
    sfdNext = sfd.nextSibling,
    sgt = document.createElement('div'),
    sga = document.createElement('span'),
    cO = $('#codeOut'),
    cI = $('#codeIn');
  sgt.className = 'sgtop';
  sga.className = 'sga';
  sgt.append(sga);
  const moveHdr = on => {
    document.body.classList.toggle('mvh', on);
    if (on) {
      if (sgw.parentNode !== tlb) {
        tlb.prepend(sgw);
        tlb.append(lds, sbc);
        tlb.after(sb);
        sfd.before(sgt);
        sgt.prepend(sfd);
        sga.append(cO, cI);
      }
      gTop();
    } else if (sgw.parentNode !== sbh) {
      sbh.prepend(sgw);
      sbh.append(sbc);
      top.append(lds);
      sbNext.before(sb);
      sfdNext.before(sfd);
      sgt.remove();
      sbc.append(cO, cI);
    }
  }; // phones: dice, Songs, new and save on the left; share and import inside the song list// phones: Songs, the dice and the header buttons share one row, the song list opens under it
  const moveBits = () => {
    moveHdr(mm.matches);
    if (mm.matches) {
      if (pw.parentNode !== tlb) sgw.after(pw);
      tmDock();
    } else {
      if (pw.parentNode !== pwHome) pwHome.appendChild(pw);
      if (tm.parentNode !== tmHome) tmHome.insertBefore(tm, tmNext);
    }
  }; // phones have no transport bar: the dice sits on the grid row, the edit tool in the tab row
  const vars = () => {
    place();
    moveBits();
    const R = document.documentElement.style;
    R.setProperty('--tbh', '0px');
    const tt = pn.querySelector('.tabs'),
      p2 = $('#play2'),
      bot = Math.max(tt.offsetTop + tt.offsetHeight, p2.offsetParent ? p2.offsetTop + p2.offsetHeight : 0);
    R.setProperty(
      '--peek',
      mm.matches ? `calc(${bot + tt.offsetTop}px + env(safe-area-inset-bottom))` : '0px'
    );
    requestAnimationFrame(lsFit);
  }; // same space below the tab row as above it, clear of the phone's home bar
  const lsFit = () => {
    if (!ls.matches) return;
    const tli = $('#tlInner'),
      q = tli.getBoundingClientRect(),
      below = tl.getBoundingClientRect().bottom - q.bottom;
    const peek = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    const h = Math.max(120, Math.floor(innerHeight - peek - (q.top + scrollY) - below));
    if (h !== Math.round(q.height)) {
      document.documentElement.style.setProperty('--lsH', h + 'px');
      if (typeof renderTL === 'function' && blocks.length) requestAnimationFrame(() => renderTL());
    }
  }; // phones on their side: the timeline takes the height down to the sheet
  addEventListener('resize', () => requestAnimationFrame(lsFit));
  const ro = new ResizeObserver(vars);
  ro.observe(tb);
  ro.observe(bh);
  mm.addEventListener('change', () => {
    pn.classList.remove('open');
    vars();
  });
  pm.addEventListener('change', vars);
  ls.addEventListener('change', vars);
  vars();
  pn.querySelector('.tabs').addEventListener(
    'click',
    e => {
      if (!mm.matches || up.matches) return;
      const t = e.target.closest('.tab');
      if (!t) return;
      const was = t.classList.contains('on'),
        op = pn.classList.contains('open');
      setTimeout(() => pn.classList.toggle('open', !(was && op)), 0);
    },
    true
  );
  let sy = null;
  pn.addEventListener('pointerdown', e => {
    if (
      mm.matches &&
      (e.target === pn || (e.target.closest('.bh') && !e.target.closest('button,input,select,.tab')))
    )
      sy = e.clientY;
  });
  addEventListener('pointerup', e => {
    if (sy == null) return;
    const d = e.clientY - sy;
    sy = null;
    if (up.matches) return;
    if (d < -25) pn.classList.add('open');
    else if (d > 25) pn.classList.remove('open');
    else if (Math.abs(d) < 8) pn.classList.toggle('open');
    buzz(6);
  });
  document.addEventListener('gesturestart', e => e.preventDefault()); // iOS: no page pinch-zoom
  /* upright phone with the sheet open: the timeline shrinks into the space above it, without the header and transport */
  const up = matchMedia('(max-width:700px) and (orientation:portrait)'),
    tli = $('#tlInner');
  let wasOpen = false;
  new MutationObserver(() => {
    const o = pn.classList.contains('open');
    if (o && !wasOpen) songsShut();
    wasOpen = o;
  }).observe(pn, { attributes: true, attributeFilter: ['class'] });
  const shr = () => {
    const on = up.matches && pn.classList.contains('open'),
      was = document.body.classList.contains('shr');
    document.body.classList.toggle('shr', on);
    if (on) {
      if (!was) scrollTo(0, 0);
      const top = tli.getBoundingClientRect().top + scrollY,
        h = Math.max(70, innerHeight - pn.offsetHeight - top - 6);
      document.documentElement.style.setProperty('--shrH', h + 'px');
    }
    if (on !== was && sel != null)
      requestAnimationFrame(() => {
        const i = blocks.findIndex(b => b.id === sel),
          sc = $('#tlScroll'),
          x = starts[i]?.[0];
        if (x != null && (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 40))
          sc.scrollLeft = Math.max(0, x - 40);
      });
  };
  new MutationObserver(shr).observe(pn, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => requestAnimationFrame(shr)).observe($('#songBody'), {
    attributes: true,
    attributeFilter: ['hidden']
  });
  /* Songs opened or closed: refit the timeline above the sheet */ new ResizeObserver(shr).observe(pn);
  up.addEventListener('change', shr);
  addEventListener('resize', shr);
  sheet.open = () => {
    if (mm.matches) pn.classList.add('open');
  };
  sheet.shr = shr;
  /* upright phones: the Riffs / Browse panel always stays open; the timeline fits above it */
  const keepOpen = () => {
    document.body.classList.toggle('pnFix', up.matches);
    if (up.matches && !pn.classList.contains('open')) pn.classList.add('open');
  };
  new MutationObserver(keepOpen).observe(pn, { attributes: true, attributeFilter: ['class'] });
  up.addEventListener('change', keepOpen);
  mm.addEventListener('change', () => setTimeout(keepOpen));
  keepOpen();
}
function setTMode(m) {
  opt.tmode = m;
  document.querySelectorAll('#tmode button').forEach(b => {
    const on = b.dataset.m === m;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
  inner.classList.toggle('m-cut', m === 'cut');
  inner.classList.toggle('m-sel', m === 'sel');
}
$('#tmode').addEventListener('click', e => {
  const b = e.target.closest('[data-m]');
  if (!b) return;
  const O = ['move', 'cut', 'sel'];
  setTMode(b.dataset.m === opt.tmode ? O[(O.indexOf(opt.tmode) + 1) % 3] : b.dataset.m);
  buzz(6);
  save();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && playing) wake(true);
});
$('#stop').onclick = () => {
  stop();
  cursor = 0;
  renderTL();
  lcd(0);
  $('#tlScroll').scrollLeft = 0;
};
$('#clickB').onclick = () => {
  opt.click = !opt.click;
  save();
  all();
};
$('#loopB').onclick = () => {
  opt.loop = !opt.loop;
  save();
  all();
};

$('#gridSel').onchange = e => {
  opt.grid = +e.target.value;
  gFace();
  save();
};
$('#tpoNow').onclick = () => {
  if (!blocks.length) return;
  const p = beatAt(playing ? curPos() : cursor);
  tempoFrom(p.i < 0 ? blocks.length - 1 : p.i);
};
$('#fileIn').onchange = e => {
  addFiles(e.target.files);
  e.target.value = '';
};
$('#dirIn').onchange = e => {
  addFiles(e.target.files);
  e.target.value = '';
};
$('#zoom').oninput = e => {
  const sc = $('#tlScroll'),
    t = (sc.scrollLeft + sc.clientWidth / 2) / pps;
  zoomTo(+e.target.value, sc.getBoundingClientRect().left + sc.clientWidth / 2, t);
}; // keeps the middle of the view still
/* the timeline fits the song by default and keeps fitting as it changes, until you zoom by hand; Fit turns it back on */
const fitPps = () => {
  const tot = songLen(),
    ph = matchMedia(PHONE).matches;
  return tot
    ? Math.min(
        160,
        Math.max(
          1,
          (($('#tlScroll').clientWidth - (ph ? 70 : 100)) *
            ($('#tour') ? fitPps.k || (ph ? 0.42 : 0.5) : 1)) /
            tot
        )
      )
    : pps;
}; /* during the tour on a computer the song fits the left half, so the tour box sits to the right of the riffs */ // long songs on a phone go below the old floor of 6 so the whole song still fits
/* Zoom holds still while you edit, so ×2 length or ×2 tempo shows as the riff growing/shrinking (like the tour). It refits fully on Fit, a song load, a new roll or the first riffs; otherwise a longer song runs past the right edge and scrolls, like a DAW. */
function autoZoom() {
  $('#fit').classList.toggle('on', opt.autoFit !== false);
  const L = songLen();
  if (opt.autoFit === false) {
    autoZoom.L = L;
    return;
  }
  const f = fitPps(),
    hard = autoZoom.hard || !autoZoom.L || $('#tour');
  autoZoom.hard = 0;
  autoZoom.L = L;
  const np = hard ? f : pps;
  if (Math.abs(np - pps) > 1e-6) {
    pps = np;
    $('#zoom').min = minPps();
    $('#zoom').value = pps;
    $('#tlScroll').scrollLeft = 0;
  }
}
function zoomAdd(g) {
  if (!g?.length || $('#tour')) return;
  requestAnimationFrame(() => {
    const Ls = layout().L,
      a = Ls[blocks.indexOf(g[0])],
      z = Ls[blocks.indexOf(g.at(-1))];
    if (!a || !z) return;
    const sc = $('#tlScroll'),
      len = z.t + z.len - a.t;
    if (!(len > 0)) return;
    pps = Math.min(160, Math.max(1, (sc.clientWidth - 30 - 70) / len));
    opt.autoFit = false;
    $('#fit').classList.remove('on');
    $('#zoom').min = minPps();
    $('#zoom').value = pps;
    renderTL();
    sc.scrollLeft += inner.getBoundingClientRect().left + a.t * pps - (sc.getBoundingClientRect().left + 30);
    save();
  });
} /* after an add: the new riff and the + after it fill the timeline */
function zoomRiff(id) {
  const i = blocks.findIndex(b => b.id === id),
    L = layout().L[i];
  if (!L) return;
  const sc = $('#tlScroll');
  pps = Math.min(160, Math.max(6, (sc.clientWidth - 60) / L.len));
  opt.autoFit = false;
  $('#fit').classList.remove('on');
  $('#zoom').value = pps;
  renderTL();
  sc.scrollLeft += inner.getBoundingClientRect().left + L.t * pps - (sc.getBoundingClientRect().left + 30);
  save();
}
function fit() {
  if (!songLen()) return;
  opt.autoFit = true;
  autoZoom.hard = 1;
  autoZoom();
  renderTL();
  save();
}
addEventListener('resize', () => {
  clearTimeout(fit.r);
  fit.r = setTimeout(() => {
    if (opt.autoFit !== false) {
      autoZoom();
      renderTL();
    }
  }, 150);
});
$('#fit').onclick = fit;
$('#mNew').onclick = () => {
  opt.mode = 'new';
  renderOpts();
  save();
};
$('#mShuf').onclick = () => {
  opt.mode = 'shuffle';
  renderOpts();
  save();
};
$('#lenDn').onclick = () => {
  if (rLen != null) rLen = Math.max(1, rLen - 1);
  else opt.len = Math.max(2, opt.len - 1);
  renderOpts();
  save();
};
$('#lenUp').onclick = () => {
  if (rLen != null) rLen = Math.min(48, rLen + 1);
  else opt.len = Math.min(48, opt.len + 1);
  renderOpts();
  save();
};
$('#oSmooth').onchange = e => {
  opt.smooth = e.target.checked;
  renderOpts();
  save();
};
$('#oReps').onchange = e => {
  opt.reps = e.target.checked;
  save();
};
$('#oOnce').onchange = e => {
  opt.once = e.target.checked;
  save();
};
const rndShow = o => {
  const p = $('#rndPop');
  if (!o || !p._at) {
    p.style.cssText = '';
    p._at = null;
    rLen = null;
  }
  renderOpts();
  p.hidden = !o;
  $('#go').setAttribute('aria-expanded', o);
};
// the dice in the Riffs box opens the same prompt, beside it, when a section or several riffs are selected
function rndAt(btn) {
  const p = $('#rndPop');
  if (!p.hidden && p._at === btn) {
    rndShow(false);
    return;
  }
  p._at = btn;
  rLen = selBlocks().length;
  renderOpts();
  p.hidden = false;
  const r = btn.getBoundingClientRect(),
    w = p.offsetWidth,
    h = p.offsetHeight;
  Object.assign(p.style, {
    position: 'fixed',
    right: 'auto',
    left: Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px',
    top: (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px'
  });
  rndShow(true);
}
$('#go').onclick = e => {
  e.stopPropagation();
  $('#rndPop')._at = null;
  rndShow($('#rndPop').hidden);
};
$('#roll').onclick = () => {
  if ($('#rndPop')._at) randomiseSel();
  else randomise();
  rndShow(false);
}; // the prompt closes once you roll
document.addEventListener(
  'mouseover',
  e => {
    if (e.target.closest?.('#go')) {
      const g = $('#go');
      g.removeAttribute('data-tip');
      g.title = g._t || 'Randomise (R)';
    }
  },
  true
);
function tlH() {
  $('#tlInner').style.height = opt.tlH ? opt.tlH + 'px' : '';
}
{
  const g = $('#tlGrip');
  let y0, h0;
  g.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    g.setPointerCapture(e.pointerId);
    y0 = e.clientY;
    h0 = $('#tlInner').offsetHeight;
    g.classList.add('on');
    document.body.classList.add('rsz');
  });
  g.addEventListener('pointermove', e => {
    if (y0 == null) return;
    opt.tlH = Math.round(
      Math.max(150, Math.min(innerHeight * 0.85, h0 + (g.offsetTop < 20 ? y0 - e.clientY : e.clientY - y0)))
    );
    tlH();
  });
  /* upright phones: the grip is on top, drag up to grow */ const up = () => {
    if (y0 == null) return;
    y0 = null;
    g.classList.remove('on');
    document.body.classList.remove('rsz');
    save();
  };
  g.addEventListener('pointerup', up);
  g.addEventListener('pointercancel', up);
  g.addEventListener('dblclick', () => {
    delete opt.tlH;
    tlH();
    save();
  });
}
/* Songs opens and closes with a smooth ramp (eased height + fade); upright phones refit the timeline every frame so it glides with it */
const songShow = o => {
  opt.songsOpen = o;
  const sb = $('#songBar'),
    bd = $('#songBody'),
    S = sb.style;
  $('#songTog').setAttribute('aria-expanded', o);
  cancelAnimationFrame(songShow.r);
  songShow.r = 0;
  const h0 = sb.hidden || bd.hidden ? 0 : sb.getBoundingClientRect().height;
  S.height = S.overflow = S.opacity = S.paddingTop = S.paddingBottom = S.boxSizing = '';
  {
    const up = matchMedia(
      '(max-width:700px) and (orientation:portrait)'
    ).matches; /* upright phones: the riff list folds away while Songs is open, so the timeline keeps some room, and comes back as Songs starts closing */
    if (o && !h0) {
      songShow.q = !$('#strip').hidden;
      qShow.sq = songShow.q && up;
      if (qShow.sq) {
        qShow.f = 1;
        qShow(false);
        qShow.f = 0;
      }
    } else if (!o) {
      qShow.sq = false;
      if (songShow.q) {
        songShow.q = false;
        qShow(true);
      }
    }
  }
  if (o) {
    sb.hidden = bd.hidden = false;
    grow($('#songNotes'));
  }
  const hf = o ? sb.getBoundingClientRect().height : Math.max(h0, 1),
    h1 = o ? hf : 0;
  const fin = () => {
    songShow.r = 0;
    S.height = S.overflow = S.opacity = S.paddingTop = S.paddingBottom = S.boxSizing = '';
    if (!o) sb.hidden = bd.hidden = true;
    sheet.shr?.();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(h1 - h0) < 2) {
    fin();
    return;
  }
  const t0 = performance.now(),
    D = 320,
    ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  S.overflow = 'hidden';
  S.boxSizing = 'border-box';
  const step = now => {
    const k = Math.min(1, (now - t0) / D),
      h = h0 + (h1 - h0) * ease(k),
      f = Math.min(1, h / hf);
    S.height = h + 'px';
    S.paddingTop = S.paddingBottom = 6 * f + 'px';
    S.opacity = Math.min(1, f * 1.25);
    sheet.shr?.();
    if (k < 1) songShow.r = requestAnimationFrame(step);
    else fin();
  };
  songShow.r = requestAnimationFrame(step);
};
$('#songTog').onclick = () => {
  songShow($('#songBody').hidden);
  save();
};
document.addEventListener(
  'pointerdown',
  e => {
    if (
      !opt.songsOpen ||
      e.target.closest?.('#songBar,#songTog,#askDlg,#ctx,#codeDlg,#tip,#tip1,#toast,#tour')
    )
      return;
    songShow(false);
    save();
  },
  true
); /* using anything outside the song list folds it away */
document.addEventListener('pointerdown', e => {
  if (!$('#rndPop').hidden && !e.target.closest('.popw,#bRnd')) rndShow(false);
});
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && !$('#rndPop').hidden) {
      rndShow(false);
      e.stopPropagation();
    }
  },
  true
);

$('#binList').addEventListener('click', e => {
  if (e.target.closest('[data-rback]')) {
    setSel(null);
    all();
    return;
  }
  const st = e.target.closest('[data-step]');
  if (st) return browse(+st.dataset.step);
  const it = e.target.closest('.rc');
  if (!it) return;
  const k = it.dataset.k;
  if (e.target.closest('[data-rnd]')) return rndRiff();
  if (e.target.closest('[data-add]')) return addRiff(k);
  if (e.target.closest('[data-swapin]')) return swapIn(k);
  if (e.target.closest('[data-bars]')) return barsAsk(k);
  if (e.target.closest('[data-brst]')) {
    push();
    delete bfix[k];
    all();
    save();
    return;
  }
  if (playing && e.target.closest('[data-pv]')) {
    stop();
    return;
  }
  if (e.detail > 1) return;
  preview(k);
});
$('#strip').addEventListener(
  'pointerdown',
  e => {
    const go = e.target.closest('[data-go]');
    if (go) gdWarm(go.dataset.go);
  },
  { passive: true }
);
$('#strip').addEventListener('scroll', () => pfPlan(), { passive: true });
$('#binList').addEventListener(
  'pointerdown',
  e => {
    const st = e.target.closest('[data-step]');
    if (st && shown.length) {
      const i = shown.indexOf(bk);
      gdWarm(shown[(i + +st.dataset.step + shown.length) % shown.length]);
    }
  },
  { passive: true }
);
$('#strip').addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (!go || e.target.closest('[data-fav]')) return;
  const k = go.dataset.go,
    add = e.target.closest('[data-add]');
  /* a tap always previews (and restarts it); + (or a drag) is the choice. Browse: + adds after the last riff. Riffs: + puts it in the slot and keeps it */
  if (ms.size === 1) {
    const b = blocks.find(x => x.id === sel);
    if (add) {
      if (b && b.key !== k) pickRiff(k);
      if (aud) audUse();
      opt.flt = false;
      setTab();
      qShow(false);
      all();
      save();
      return;
    }
    pickRiff(k);
    if (blocks.find(x => x.id === sel)?.key === k) {
      if (playing) stop();
      playPart();
    }
    renderBin();
    return;
  }
  if (ms.size) {
    qShow(false);
    pickRiff(k);
    return;
  }
  if (add) {
    bk = k;
    if (pv?.k === k || pvWant === k) stopPv();
    addRiff(k);
    return;
  }
  bk = k;
  if (hasA(riffs.get(k))) {
    stopPv();
    preview(k);
  } else {
    renderBin();
    toast('Audio for this riff is not loaded');
  }
});
$('#strip').addEventListener('dragstart', e => {
  const go = e.target.closest('.lrow.b');
  if (!go) {
    e.preventDefault();
    return;
  }
  dragKey = go.dataset.go;
  e.dataTransfer.setData('text/plain', 'riff:' + go.dataset.go);
});
$('#strip').addEventListener('dragend', () => {
  dragKey = null;
});
$('#strip').addEventListener('keydown', e => {
  const it = e.target.closest?.('.lrow');
  if (!it || e.target !== it) return;
  const k = it.dataset.go;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    e.stopPropagation();
    const n = e.key === 'ArrowDown' ? it.nextElementSibling : it.previousElementSibling;
    if (!n) return;
    if (ms.size) {
      n.focus();
      return;
    }
    goRiff(n.dataset.go);
    requestAnimationFrame(() => {
      const c = $('#strip .lrow.cur');
      c?.focus({ preventScroll: true });
      c?.scrollIntoView({ block: 'nearest' });
    });
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (ms.size === 1) {
      it.querySelector('[data-add]')?.click();
    } else if (ms.size) {
      qShow(false);
      pickRiff(k);
    } else addRiff(k);
  } else if (e.key === ' ' && !ms.size) {
    e.preventDefault();
    e.stopPropagation();
    bk = k;
    preview(k);
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && !ms.size) {
    const d = binDelItems(k)[0];
    if (d) {
      e.preventDefault();
      e.stopPropagation();
      d[2]();
    }
  }
});
$('#bDice').onclick = () => rndRiff();
$('#binList').addEventListener('dblclick', e => {
  const it = e.target.closest('.rc');
  if (!it || e.target.closest('button')) return;
  if (pv?.k === it.dataset.k) stopPv();
  if (rpl) swapIn(it.dataset.k);
  else addRiff(it.dataset.k);
});
$('#binList').addEventListener('keydown', e => {
  if (e.target.matches('textarea,input')) return;
  if (e.key === 'Escape' && rpl) {
    e.preventDefault();
    e.stopPropagation();
    setSel(null);
    all();
    return;
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    e.stopPropagation();
    return browse(e.key === 'ArrowLeft' ? -1 : 1);
  }
  const it = e.target.closest('.rc');
  if (!it || e.target !== it) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    addRiff(it.dataset.k);
  } else if (e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    preview(it.dataset.k);
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    const d = binDelItems(it.dataset.k)[0];
    if (d) {
      e.preventDefault();
      e.stopPropagation();
      d[2]();
    }
  }
});
$('#binList').addEventListener(
  'wheel',
  e => {
    if (!e.target.closest('.rc.big')) return;
    if (Math.abs(e.deltaX) < 20 && !e.shiftKey) return;
    e.preventDefault();
    browse((e.deltaX || e.deltaY) > 0 ? 1 : -1);
  },
  { passive: false }
);
let dragKey = null,
  stripEat = 0;
$('#binList').addEventListener('dragstart', e => {
  if (zvDown) {
    e.preventDefault();
    return;
  }
  const it = e.target.closest('.rc');
  if (it) {
    dragKey = it.dataset.k;
    e.dataTransfer.setData('text/plain', 'riff:' + it.dataset.k);
  }
});
$('#binList').addEventListener('dragend', () => {
  dragKey = null;
});
$('#selNote').addEventListener('input', e => {
  const ta = e.target,
    t = ta._t;
  if (!t || !(t.kind === 'sec' ? blocks.some(b => b.sx?.includes(t.b)) : blocks.includes(t.b))) return;
  const v = ta.value.slice(0, 2000);
  if (t.kind === 'sec') {
    if (v) t.b.sn = v;
    else delete t.b.sn;
  } else {
    if (v) t.b.note = v;
    else delete t.b.note;
  }
  clearTimeout(ta._h);
  ta._h = setTimeout(() => {
    save();
    renderTL();
  }, 400);
});
$('#selNote').addEventListener('input', e => grow(e.target));
$('#songNotes').addEventListener('input', e => {
  grow(e.target);
  songNotes = e.target.value.slice(0, 5000);
  clearTimeout(e.target._h);
  e.target._h = setTimeout(save, 400);
});
$('#q').addEventListener('input', e => {
  bf.q = e.target.value;
  renderBin();
  qShow(true);
  if (!$('#strip').hidden) renderBin();
});
function qShow(o) {
  const s = $('#strip'),
    pb = $('#pbody');
  if (!s || !pb) return;
  if (!ms.size && !qShow.f) o = true;
  /* Browse is always the list (only Songs folding on upright phones hides it) */ o =
    !!o && (!!opt.flt || !ms.size);
  if (o === !s.hidden) return;
  if (o) {
    const pn = $('#pane'),
      mx = parseFloat(getComputedStyle(pn).maxHeight);
    let h = pb.offsetHeight;
    if (mx > 0 && matchMedia(PHONE).matches)
      h =
        mx -
        (pb.getBoundingClientRect().top - pn.getBoundingClientRect().top) -
        parseFloat(getComputedStyle(pn).paddingBottom) -
        2;
    else if (!ms.size) h = Math.max(300, innerHeight - pb.getBoundingClientRect().top - scrollY - 24);
    /* computer Browse: the list runs to the bottom of the window */ s.style.height = Math.max(160, h) + 'px';
  }
  /* fills the sheet on phones, so only the list scrolls */ s.hidden = !o;
  pb.classList.toggle('lst', o);
  if (o && matchMedia(PHONE).matches) {
    const pn = $('#pane'),
      mx = parseFloat(getComputedStyle(pn).maxHeight),
      d = mx - pn.offsetHeight;
    if (mx > 0 && d > 0 && d < 40) s.style.height = parseFloat(s.style.height) + d + 'px';
  } /* fill the sheet exactly, so it doesn't jump between the card and the list */
  if (o) {
    renderBin();
    requestAnimationFrame(() => s.querySelector('.lrow.cur')?.scrollIntoView({ block: 'nearest' }));
  } else zvSync();
} // the filtered riffs as a list in the box; picking one goes back to the card
const qFlt = () => qShow(fAct());
new ResizeObserver(() => {
  const s = $('#strip');
  if (!s || s.hidden) return;
  const h = s.clientHeight - 4,
    r = Math.max(54, (h - 4 * 6) / 5);
  if (Math.abs(r - (qFlt.rh || 0)) > 0.5) {
    qFlt.rh = r;
    s.style.setProperty('--rh', r.toFixed(2) + 'px');
  }
}).observe($('#strip')); /* five rows fill the list exactly (taller rows on a big list box) */ // a filter changed: show what it lets through
$('#q').addEventListener('focus', () => qShow(true));
$('#q').addEventListener('touchend', e => {
  if ($('#strip').hidden && document.activeElement !== $('#q')) {
    e.preventDefault();
    qShow(true);
  }
});
$('#q').addEventListener('keydown', e => {
  if (e.key === 'Enter' && shown.length) {
    e.preventDefault();
    pickRiff(shown[0]);
    qShow(false);
    $('#q').blur();
  } else if (e.key === 'Escape') {
    qShow(false);
    $('#q').blur();
  }
});
/* the list stays while the magnifier is lit (it used to close on any tap outside it, which left the search row over the card for a moment) */
$('#listFace').onclick = e => {
  if ($('#tour')) listMenu(e);
};
$('#listSel').onchange = e => {
  bf.list = e.target.value;
  renderLists();
  renderBin();
  qFlt();
};
$('#whoSel').value = opt.who || 'all';
$('#whoSel').onchange = e => {
  opt.who = e.target.value;
  save();
  renderBin();
  qFlt();
};
$('#listMenu').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect(),
    id = bf.list,
    l = favs.lists.find(x => x.id === id),
    it = [['New playlist…', '', () => newList()]];
  if (id === 'liked' || l)
    it.push(['Share ' + (l ? '"' + l.name + '"' : 'Liked riffs') + '…', '', () => shareList(id)]);
  if (l)
    it.push(
      [
        'Rename…',
        '',
        () =>
          ask('Rename playlist', '', l.name, v => {
            v = v.trim().slice(0, 40);
            if (v) {
              l.name = v;
              favChanged();
            }
          })
      ],
      null,
      [
        'Delete playlist…',
        '',
        () =>
          confirmBox(
            'Delete "' + l.name + '"?',
            "The riffs stay; only the playlist goes. This can't be undone.",
            'Delete',
            () => {
              favs.lists = favs.lists.filter(x => x !== l);
              bf.list = 'all';
              favChanged();
            }
          )
      ]
    );
  if (id === 'all' && favs.lists.length)
    it.push(
      null,
      ...favs.lists.map(x => [
        'Show "' + x.name + '"',
        '',
        () => {
          bf.list = x.id;
          renderLists();
          renderBin();
        }
      ])
    );
  openCtx(r.left, r.bottom + 4, it);
};
document.addEventListener(
  'click',
  e => {
    const h = e.target.closest('[data-fav]');
    if (!h) return;
    e.stopPropagation();
    e.preventDefault();
    toggleLike(h.dataset.fav);
  },
  true
);
document.addEventListener(
  'contextmenu',
  e => {
    const h = e.target.closest('[data-fav]');
    if (!h) return;
    e.stopPropagation();
    e.preventDefault();
    favMenu(e, h.dataset.fav);
  },
  true
);
const tpoShow = o => {
  const pp = $('#tpoPop');
  pp.hidden = !o;
  $('#tpoBtn').setAttribute('aria-expanded', o);
  if (o) {
    pp.style.right = '0';
    const r = pp.getBoundingClientRect();
    if (r.left < 8) pp.style.right = r.left - 8 + 'px';
  }
}; // keep the popup on screen
$('#tpoBtn').onclick = e => {
  e.stopPropagation();
  tpoShow($('#tpoPop').hidden);
};
$('#tpoPop').addEventListener('click', e => {
  const b = e.target.closest('[data-tk]');
  if (!b) return;
  bf.t = b.dataset.tk;
  tpoShow(false);
  renderBin();
  qFlt();
});
document.addEventListener('pointerdown', e => {
  if (!$('#tpoPop').hidden && !e.target.closest('.tpw')) tpoShow(false);
});
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && !$('#tpoPop').hidden) {
      tpoShow(false);
      e.stopPropagation();
    }
  },
  true
);

{
  let tl = false;
  addEventListener(
    'pointerdown',
    e => {
      tl = !!e.target.closest?.('#lane,#secLane');
    },
    true
  );
  const go = () => {
    if (!tl) return;
    tl = false;
    setTimeout(() => {
      if (ms.size && (opt.flt || !$('#strip').hidden) && !$('#tour')) {
        opt.flt = false;
        setTab();
        all();
        save();
      }
    }, 0);
  };
  addEventListener('pointerup', go, true);
  addEventListener(
    'pointercancel',
    () => {
      tl = false;
    },
    true
  );
} /* picking riffs on the timeline always shows Riffs: the search row and list close */
const lane = $('#lane'),
  inner = $('#tlInner'),
  ins = $('#ins');
/* + after the last riff: playhead to the end of the song, then Browse, whose + adds there */
function addEndOpen() {
  /* + after the last riff: adds a riff at the end straight away (the Browse card's riff, else the first in the list) and selects it. While it stays selected it's a fresh clip (freshId): ‹ ›, the dice and list picks change it in place, no ✓ / ✕ try step */
  audRevert();
  const k = shown.find(x => riffs.has(x)) || [...riffs.keys()].find(x => !x.startsWith('co:'));
  /* the first riff of the list as it's filtered now (Riff 1 with no filter) */ if (!k) return;
  stopPv();
  const g = putRiff(k, songLen(), opt.grid);
  if (!g) return;
  const b = g.at(-1);
  if (!playing) {
    const L = layout().L[blocks.indexOf(b)];
    if (L) cursor = L.t + L.len;
  }
  setSel(b.id);
  ms = new Set(g.map(x => x.id));
  freshId = g.length === 1 ? b.id : null;
  opt.flt = true;
  setTab();
  all();
  save();
  buzz(15);
  zoomAdd(g);
  if (matchMedia(PHONE).matches) $('#pane').classList.add('open');
  requestAnimationFrame(() => {
    qShow(true);
    $('#strip .lrow.cur')?.scrollIntoView({ block: 'nearest' });
  });
  /* magnifier lit, list open with the new riff marked: pick from it */ const sc = $('#tlScroll');
  if ($('#tour')) sc && sc.scrollTo({ left: sc.scrollWidth, behavior: 'smooth' });
}
$('#addEnd').onclick = addEndOpen;
let dTap = null; // double-tap on a phone: a riff zooms to fit it, empty timeline fits the song
lane.addEventListener('click', e => {
  const el = e.target.closest('.blk'),
    tp = lastPT !== 'mouse',
    now = Date.now(),
    dt = tp && dTap && now - dTap.t < 350 && Math.hypot(e.clientX - dTap.x, e.clientY - dTap.y) < 30; // by finger position: the first tap may scroll the timeline
  const d0 = dTap;
  dTap = tp && !dt ? { t: now, x: e.clientX, y: e.clientY, id: el ? +el.dataset.id : -1 } : null;
  if (dt) {
    if (d0.id >= 0) zoomRiff(d0.id);
    else fit();
    buzz(10);
    return;
  }
  if (!el) {
    setSel(null);
    all();
    return;
  }
  const id = +el.dataset.id;
  if (e.shiftKey && anchor != null && blocks.some(b => b.id === anchor)) {
    const a = blocks.findIndex(b => b.id === anchor),
      z = blocks.findIndex(b => b.id === id);
    ms = new Set(blocks.slice(Math.min(a, z), Math.max(a, z) + 1).map(b => b.id));
    sel = id;
  } else if (e.ctrlKey || e.metaKey || (tp && opt.tmode === 'sel')) {
    if (ms.has(id)) {
      ms.delete(id);
      sel = ms.size ? [...ms].at(-1) : null;
    } else {
      ms.add(id);
      sel = id;
      anchor = id;
    }
  } else setSel(id); // clicking the already-selected riff still opens the Riffs tab
  if (!playing && sel != null) cursor = startOf(firstSel());
  all();
});
