/* Tempo changes, source tempo popups, clip length.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* tempo: a change runs from a part until the tempo next changes */
function tempoRun(i) {
  let j = i;
  while (j + 1 < blocks.length && eb(blocks[j + 1]) === eb(blocks[i])) j++;
  return j;
}
function tempoFrom(i, edit) {
  const b = blocks[i];
  if (!b) return;
  const j = tempoRun(i),
    lay = layout().L,
    n = j - i + 1;
  ask(
    edit ? 'Change tempo' : 'Tempo change',
    `From bar ${barLbl(lay[i].bt)} (${riffs.get(b.key).label})${n > 1 ? ' through the next ' + (n - 1) + ' riff' + (n > 2 ? 's' : '') : ''}. Riffs are time-stretched to fit; type the riff's own tempo to undo the stretch.`,
    fmt(eb(b)),
    v => {
      v = parseFloat(String(v).replace(',', '.'));
      if (!(v >= 20 && v <= 400)) {
        toast('Tempo must be between 20 and 400 bpm');
        return;
      }
      const t = Math.round(v * 10) / 10;
      push();
      for (let k = i; k <= j; k++) {
        const x = blocks[k],
          r = riffs.get(x.key);
        if (Math.abs(t - r.bpm) < 0.05) delete x.bpm;
        else x.bpm = t;
      }
      all();
      save();
    }
  );
}
function tempoAt(t) {
  const { L } = layout();
  return L.findIndex(x => t < x.t + x.len - 1e-6);
}
function rulerMenu(e) {
  e.preventDefault();
  const tg = e.target.closest('.tempo');
  if (tg) {
    const i = +tg.dataset.ti,
      j = tempoRun(i),
      it = [['Change tempo…', '', () => tempoFrom(i, true)]];
    if (blocks.slice(i, j + 1).some(b => b.bpm))
      it.push([
        'Back to recorded tempos',
        '',
        () => {
          push();
          for (let k = i; k <= j; k++) delete blocks[k].bpm;
          all();
          save();
        }
      ]);
    it.push(['Play from here', '', () => play(startOf(blocks[i].id))]);
    openCtx(e.clientX, e.clientY, it);
    return;
  }
  const t = tAt(e),
    i = tempoAt(t),
    it = [];
  if (i >= 0) it.push(['Add tempo change here…', '', () => tempoFrom(i)]);
  it.push(['Play from here', '', () => play(Math.min(t, songLen()))]);
  openCtx(e.clientX, e.clientY, it);
}
$('#ruler').addEventListener('contextmenu', rulerMenu);
$('#secLane').addEventListener('click', e => {
  if (e.target.closest('[data-addsec]')) {
    if (ms.size) sectionSel();
    else toast(tapTxt('Select riffs first, then click + Section', 'Select riffs first, then tap + Section'));
    return;
  }
  if (!e.target.closest('[data-namesec]')) return;
  if (ms.size) sectionSel();
  else
    toast(tapTxt('Select riffs first, then click here', 'Tap a riff on the timeline first, then tap here'));
});
if (TOUCH())
  $('#tlHelp').textContent =
    'Hold a riff until it lifts, then drag it. Tap ⋯ in the Riffs box for more. Long-press the ruler or a tempo to change the tempo.';
{
  const L = $('#secLane');
  let dg = null,
    rz = null;
  const bounds = k => {
    const S = secSpans(),
      B = new Set(S.map(s => s.a));
    B.add(blocks.length);
    B.add(0);
    return [...B];
  };
  const bx = i =>
    i < starts.length ? starts[i][0] : starts.length ? starts.at(-1)[0] + starts.at(-1)[1] : 0;
  const lx = e => e.clientX - inner.getBoundingClientRect().left,
    bAt = (e, g) => Math.round(beatAt(Math.max(0, lx(e) / pps)).beat / g) * g;
  /* edges work like riff edges: the middle of a shared edge moves the boundary, either side resizes that section only */
  const secEdge = e => {
    const X = lx(e),
      S = secSpans(),
      px = B => tAtBeat(B) * pps,
      t = e.pointerType === 'touch' ? 12 : 7;
    for (let k = 0; k < S.length; k++) {
      const s = S[k],
        A = px(s.s),
        E = px(s.e),
        Z = Math.min(t, (E - A) / 4),
        nx = S[k + 1],
        sh = nx && Math.abs(nx.s - s.e) < 1e-6;
      if (sh && Math.abs(X - E) <= t) {
        const d = X - E;
        return Math.abs(d) <= 2.5 ? { m: 'both', k, S } : d < 0 ? { m: 'R', k, S } : { m: 'L', k: k + 1, S };
      }
      if (X >= E - Z && X <= E + 3) return { m: 'R', k, S };
      if (X >= A - 3 && X <= A + Z) return { m: 'L', k, S };
    }
    return null;
  };
  const edgeX = (h, S) => tAtBeat(h.m === 'L' ? S[h.k].s : S[h.k].e) * pps;
  const showE = h => {
    L.classList.toggle('rz', !!h && h.m !== 'both');
    L.classList.toggle('rzb', h?.m === 'both');
    if (!h) {
      edg.style.display = 'none';
      return;
    }
    edg.className = h.m === 'both' ? 'both' : '';
    edg.style.top = L.offsetTop + 'px';
    edg.style.left = edgeX(h, secSpans()) + 'px';
    edg.style.display = 'block';
  };
  L.addEventListener('pointerdown', e => {
    const g = e.target.closest('.sg');
    if (e.button) return;
    if (e.altKey || tMode(e) === 'cut') {
      e.preventDefault();
      e.stopPropagation();
      const S = secSpans(),
        B = bAt(e, gridOf(e)),
        k = S.findIndex(s => B > s.s + 1e-6 && B < s.e - 1e-6);
      if (k >= 0 && secSplit(k, B) && tMode(e) === 'cut') {
        setTMode('move');
        save();
      }
      return;
    }
    const h = secEdge(e);
    if (h) {
      e.preventDefault();
      e.stopPropagation();
      const S = h.S,
        s = S[h.k],
        pv = S[h.k - 1];
      if (h.m === 'L' && pv && pv.open && Math.abs(pv.e - s.s) < 1e-6) pv.b.sl = r4(pv.e - pv.s); // resizing one side keeps the section before as it is
      rz = { ...h, cx: e.clientX, on: false, sp: S.map(x => ({ b: x.b, s: x.s, e: x.e, open: x.open })) };
      L.setPointerCapture(e.pointerId);
      return;
    }
    if (!g) return;
    dg = { k: +g.dataset.si, x: e.clientX, g, on: false, to: null };
    g.setPointerCapture(e.pointerId);
  });
  L.addEventListener('pointermove', e => {
    if (!rz) {
      if (!dg && e.pointerType !== 'touch') showE(e.altKey ? null : secEdge(e));
      return;
    }
    if (!rz.on) {
      if (Math.abs(e.clientX - rz.cx) < 3) return;
      rz.on = true;
      push();
    }
    const g = gridOf(e),
      B = bAt(e, g),
      S = rz.sp,
      s = S[rz.k],
      nx = S[rz.k + 1],
      pv = S[rz.k - 1];
    if (rz.m === 'R') {
      let E = Math.max(s.s + g, B);
      if (nx) E = Math.min(E, nx.s);
      s.b.sl = r4(E - s.s);
    } else if (rz.m === 'L') {
      let A = Math.min(B, s.e - g);
      A = Math.max(A, pv ? pv.e : 0, 0);
      if (!s.open) s.b.sl = r4(s.e - A);
      secMv(s.b, A);
    } else {
      const c = S[rz.k + 1];
      let X = Math.min(Math.max(B, s.s + g), c.e - g);
      if (!s.open) s.b.sl = r4(X - s.s);
      if (!c.open) c.b.sl = r4(c.e - X);
      secMv(c.b, X);
    }
    renderSecs();
    showE({ m: rz.m, k: rz.k });
    lcd(tAtBeat(B));
  });
  const rzEnd = e => {
    if (!rz) return;
    const r = rz;
    rz = null;
    showE(null);
    if (r.on) {
      all();
      save();
    }
    e.stopImmediatePropagation();
  };
  L.addEventListener('pointerup', rzEnd, true);
  L.addEventListener('pointercancel', rzEnd, true);
  L.addEventListener('pointerleave', () => {
    if (!rz) showE(null);
  });
  L.addEventListener('pointermove', e => {
    if (!dg) return;
    if (!dg.on && Math.abs(e.clientX - dg.x) < 6) return;
    dg.on = true;
    dg.g.classList.add('drag');
    const x = lx(e);
    let best = null,
      bd = 1e9;
    for (const i of bounds(dg.k)) {
      const d = Math.abs(bx(i) - x);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    dg.to = best;
    ins.style.left = bx(best) + 'px';
    ins.style.display = 'block';
    const sc = $('#tlScroll'),
      r = sc.getBoundingClientRect();
    if (e.clientX > r.right - 40) sc.scrollLeft += 12;
    else if (e.clientX < r.left + 40) sc.scrollLeft -= 12;
  });
  const end = e => {
    if (!dg) return;
    const d = dg;
    dg = null;
    ins.style.display = 'none';
    d.g.classList.remove('drag');
    if (!d.on) return selectSection(d.k);
    if (d.to != null) moveSection(d.k, d.to);
  };
  L.addEventListener('pointerup', end);
  L.addEventListener('pointercancel', () => {
    if (dg) {
      dg.g.classList.remove('drag');
      dg = null;
      ins.style.display = 'none';
    }
  });
  L.addEventListener('contextmenu', e => {
    const g = e.target.closest('.sg');
    if (!g) return;
    e.preventDefault();
    const k = +g.dataset.si;
    secMenu(k, e.clientX, e.clientY, bAt(e, opt.grid));
  });
}
$('#ruler').addEventListener('click', e => {
  const x = e.clientX - inner.getBoundingClientRect().left,
    g = gridOf(e);
  cursor = Math.max(0, tAtBeat(Math.max(0, Math.round(beatAt(Math.max(0, x / pps)).beat / g) * g))); // the playhead snaps to the grid (Shift = 1/16)
  if (playing) play(cursor);
  else renderTL();
});

const dz = $('#drop');
let dzT;
document.addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  dz.style.display = 'grid';
  clearTimeout(dzT);
  dzT = setTimeout(() => (dz.style.display = 'none'), 300);
});
document.addEventListener('drop', e => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  dz.style.display = 'none';
  addFiles(e.dataTransfer.files);
});

const selClick = e => {
  const ps = e.target.closest('[data-pstep]');
  if (ps) return partRiff(+ps.dataset.pstep);
  const sm = e.target.closest('[data-smove]');
  if (sm) return secMove(+sm.dataset.smove);
  const id = e.target.closest('button')?.id;
  if (id === 'rDn') reps(-1);
  if (id === 'bLen') return pToggle('len', e.target.closest('button'));
  if (id === 'bRst') {
    const b = blocks.find(x => x.id === sel);
    if (b) {
      push();
      delete b.cl;
      delete b.off;
      delete b.ph;
      b.reps = 1;
      all();
      save();
    }
    return;
  }
  {
    const mx = e.target.closest('[data-mx]');
    if (mx) return matchNb(mx.dataset.mx);
  }
  if (id === 'bRep') return pToggle('rep', e.target.closest('button'));
  if (e.target.closest('#tNum')) return pToggle('tpo', e.target.closest('#tNum'));
  if (id === 'bLock') lockSel();
  if (id === 'bMute') muteSel();
  if (id === 'bSec' || e.target.closest('#secName')) sectionSel();
  if (id === 'tDn' || id === 'tUp') tempoSel((id === 'tUp' ? 1 : -1) * (e.shiftKey ? 5 : 1));
  if (id === 'tDn10' || id === 'tUp10') tempoSel(id === 'tUp10' ? 10 : -10);
  if (id === 'tReset') tempoReset();
  if (id === 'tMatch') tempoMatch();
  if (id === 'tryUse') return audUse();
  if (id === 'tryX') return audBack();
  if (id === 'bSwap') {
    opt.flt = true;
    setTab();
    qShow(true);
    if (!TOUCH()) $('#q').focus({ preventScroll: true });
    return;
  }
  {
    const rk = e.target.closest('[data-rk]');
    if (rk) {
      const b = blocks.find(x => x.id === sel);
      if (!b || ms.size !== 1) return;
      if (audOn(b) && rk.dataset.rk === aud.o.key) return audBack();
      return audSet(b, rk.dataset.rk, x => {
        delete x.bpm;
      });
    }
  }
  if (id === 'bRst') tempoReset();
  if (id === 'bDup') dupSel();
  if (id === 'bCopy') copySel();
  if (id === 'bL' || id === 'bR') step(id === 'bL' ? -1 : 1);
  if (id === 'bDel') delSel();
  if (id === 'bPlay') playPart();
  if (id === 'bRnd') {
    if (ms.size === 1 && !secOn()) swap();
    else rndAt(e.target.closest('button'));
  }
};
$('#sel').addEventListener('click', selClick);
/* hold (or right-click) the Riffs dice: back to the riff that was there before rolling */
{
  let h = null,
    eat = false;
  $('#sel').addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button || !e.target.closest('#bRnd') || !aud) return;
    h = setTimeout(() => {
      h = null;
      eat = true;
      audBack();
    }, 450);
  });
  const off = () => {
    if (h) {
      clearTimeout(h);
      h = null;
    }
  };
  $('#sel').addEventListener('pointerup', off);
  $('#sel').addEventListener('pointerleave', off);
  $('#sel').addEventListener(
    'click',
    e => {
      if (eat) {
        eat = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );
  $('#sel').addEventListener('contextmenu', e => {
    if (!e.target.closest('#bRnd')) return;
    e.preventDefault();
    if (aud && ms.size === 1 && sel === aud.id) audBack();
    else
      toast(
        ms.size === 1
          ? 'Roll the dice first, then hold it to go back'
          : 'Hold the dice after rolling one riff to go back'
      );
  });
}
$('#bhR').addEventListener('click', selClick);
const pPop = document.createElement('div');
pPop.id = 'pPop';
pPop.hidden = true;
pPop.setAttribute('role', 'dialog');
document.body.appendChild(pPop);
function matchNb(a) {
  const sb = selBlocks();
  if (!sb.length) return;
  const o = a === 'mprev' ? blocks[blocks.indexOf(sb[0]) - 1] : blocks[blocks.indexOf(sb.at(-1)) + 1];
  if (!o) return;
  const t = eb(o);
  push();
  sb.forEach(b => {
    const r = riffs.get(b.key);
    if (Math.abs(t - r.bpm) < 0.05) delete b.bpm;
    else b.bpm = t;
  });
  all();
  save();
}
/* tempo changes inside one recording (e.g. a riff that slows from 90 to 80) */
const tmClean = v =>
  Array.isArray(v)
    ? v
        .map(x => [Math.round(+x?.[0] * 1000) / 1000, Math.round(+x?.[1] * 100) / 100])
        .filter(([q, t]) => q > 0 && q < 4096 && t >= 20 && t <= 400)
        .sort((a, b) => a[0] - b[0])
        .filter((x, i, a) => !i || x[0] !== a[i - 1][0])
    : [];
const bbStr = q => Math.floor(q / 4 + 1e-9) + 1 + '.' + rx(q - Math.floor(q / 4 + 1e-9) * 4 + 1);
function tmMarks(r, b, svg) {
  const c = tmfix[b.key];
  if (!c?.length || !r.tmap || isCut(b)) return svg;
  const D = r.buf?.duration || r.dur;
  if (!D) return svg;
  const m = c
    .map(([q, t]) => {
      const x = ((160 * tsec(r.tmap, q)) / D).toFixed(2);
      return `<path d="M${x} 0V24" stroke="${col(t)}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    })
    .join('');
  const i = svg.lastIndexOf('</svg>');
  return i < 0 ? svg : svg.slice(0, i) + m + svg.slice(i);
}
function tmRows(b) {
  const r = riffs.get(b.key);
  if (!r || r.noBpm || isCn(b.key)) return '';
  const c = tmfix[b.key] || [];
  return (
    `<h3>Tempo changes in the recording</h3>` +
    c
      .map(
        ([q, t], i) =>
          `<div class="pr"><button data-a="QE${i}" class="pw" style="--c:${col(t)}" title="Change this tempo change">Bar ${bbStr(q)} <b style="color:${col(t)}">${fmt(t)}</b> bpm</button><button data-a="QX${i}" aria-label="Remove this tempo change" title="Remove">✕</button></div>`
      )
      .join('') +
    `<button data-a="QA" class="pw" title="Mark where the playing speeds up or slows down. Put the playhead there first to start from that spot.">+ Tempo change</button>`
  );
}
function tmHere(b) {
  // the riff beat under the playhead, if it is inside this clip
  const r = riffs.get(b.key),
    t = phNow() - startOf(b.id);
  if (!(t >= 0 && t < blen(b))) return null;
  const p = bBeat(b, t),
    k = rsrc(b) / r.bpm,
    q = (boff(b) + ((cph(b) + p) % clen(b))) / k;
  return Math.round(q);
}
function tmSet(k, v) {
  const r = riffs.get(k);
  push();
  v = tmClean(v);
  if (v.length) tmfix[k] = v;
  else delete tmfix[k];
  all();
  save();
  if (r) toast(r.label + ': ' + (v.length ? rtstr(r) : fmt(r.bpm) + ' bpm all the way'));
}
function tmAct(a) {
  const b = selBlocks()[0],
    r = b && riffs.get(b.key);
  if (!r) return;
  const k = b.key,
    c = (tmfix[k] || []).map(x => [...x]),
    i = +a.slice(2);
  const tAt = q => {
    let v = r.bpm;
    for (const [x, t] of c) if (x <= q + 1e-9) v = t;
    return v;
  };
  if (a === 'QA') {
    const h = tmHere(b),
      q0 = h != null && h > 0 ? h : Math.round(r.bars * 2);
    ask(
      'Tempo change',
      'Where the tempo changes, as bar.beat of the recording (5 is bar 5, 5.3 is bar 5 beat 3). Tip: put the playhead on the spot first.',
      bbStr(q0),
      v => {
        const m = String(v)
          .trim()
          .match(/^(\d+)(?:[.:\s]+(\d+(?:[.,]\d+)?))?$/);
        if (!m) {
          toast('Write it like 5 or 5.3');
          return;
        }
        const q = (+m[1] - 1) * 4 + (m[2] ? parseFloat(m[2].replace(',', '.')) - 1 : 0);
        if (!(q > 0) || (m[2] && !(+m[2].replace(',', '.') >= 1 && +m[2].replace(',', '.') < 5))) {
          toast('That is the start of the riff. Use Source tempo for that.');
          return;
        }
        setTimeout(
          () =>
            ask(
              'Tempo from bar ' + bbStr(q),
              'The tempo the recording plays at from here on.',
              fmt(tAt(q)),
              w => {
                const t = Math.round(parseFloat(String(w).replace(',', '.')) * 100) / 100;
                if (!(t >= 20 && t <= 400)) {
                  toast('Tempo must be 20 to 400');
                  return;
                }
                tmSet(k, [...c.filter(x => Math.abs(x[0] - q) > 1e-6), [q, t]]);
              }
            ),
          0
        );
      }
    );
    return;
  }
  if (a.startsWith('QX'))
    return tmSet(
      k,
      c.filter((_, j) => j !== i)
    );
  if (a.startsWith('QE')) {
    const [q, t] = c[i];
    ask(
      'Tempo from bar ' + bbStr(q),
      'The tempo the recording plays at from here on. Clear it to remove this change.',
      fmt(t),
      w => {
        w = String(w).trim();
        if (!w)
          return tmSet(
            k,
            c.filter((_, j) => j !== i)
          );
        const v = Math.round(parseFloat(w.replace(',', '.')) * 100) / 100;
        if (!(v >= 20 && v <= 400)) {
          toast('Tempo must be 20 to 400');
          return;
        }
        c[i][1] = v;
        tmSet(k, c);
      }
    );
  }
}
function pToggle(k, a) {
  if (!pPop.hidden && pPop._k === k) {
    pPop.hidden = true;
    return;
  }
  pPop._k = k;
  pPop._r = a.getBoundingClientRect();
  pPop.hidden = false;
  pRender();
}
function pRender() {
  if (pPop.hidden) return;
  if (!ms.size) {
    pPop.hidden = true;
    return;
  }
  const sb = selBlocks(),
    k = pPop._k;
  let h = '';
  if (k === 'tpo') {
    const same = sb.every(x => eb(x) === eb(sb[0])),
      c = same ? col(eb(sb[0])) : 'var(--ink)';
    pPop.style.setProperty('--c', c);
    h = `<h3>Tempo</h3><div class="pr"><button data-a="Th" title="Half the tempo">×½</button><button data-a="Td" title="Double the tempo">×2</button></div><div class="pr"><button data-a="t-1">−</button><button data-a="type" class="pv" title="Type a tempo">${same ? fmt(eb(sb[0])) : 'mixed'}<small>bpm</small></button><button data-a="t1">+</button></div>`;
  } else if (k === 'src') {
    const b = sb[0];
    pPop.style.setProperty('--c', col(eb(b)));
    h =
      `<h3>Source tempo</h3><button data-a="src" class="pw" title="The tempo this recording was really played at">${tmfix[b.key] ? 'Starting tempo' : 'Source tempo'} ${fmt(rsrc(b))}</button>` +
      tmRows(b);
  } else if (k === 'len') {
    const b = sb[0],
      cur = clen(b) / 4,
      max = (rbt(b) - boff(b)) / 4,
      full = rbt(b) / 4;
    pPop.style.setProperty('--c', col(eb(b)));
    h =
      `<h3>Length</h3><div class="pr"><button data-a="Lh" title="Half as long">×½</button><button data-a="Ld" title="Twice as long: loops it">×2</button></div><div class="pr"><button data-a="Lm">−</button><button data-a="Ltype" class="pv" title="Type a length in bars">${rx(cur)}<small>bars</small></button><button data-a="Lp">+</button></div>` +
      '';
  } else {
    const cs = secOn(),
      same = sb.every(x => x.reps === sb[0].reps),
      n = cs ? secRep(cs).n : same ? sb[0].reps : 0;
    pPop.style.setProperty('--c', 'var(--ink)');
    h = `<h3>${cs ? 'Repeat section' : 'Repeats'}</h3><div class="pc">${[1, 2, 3, 4, 5, 6, 7, 8].map(i => `<button data-a="r${i}" class="${i === n ? 'on' : ''}">×${i}</button>`).join('')}</div><div class="pr"><button data-a="rm">−</button><span class="pv">${n ? '×' + rx(n) : 'mixed'}</span><button data-a="rp">+</button></div>`;
  }
  pPop.innerHTML = h;
  const r = pPop._r,
    w = pPop.offsetWidth,
    ht = pPop.offsetHeight;
  pPop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
  pPop.style.top = (r.bottom + 8 + ht > innerHeight - 8 ? Math.max(8, r.top - ht - 8) : r.bottom + 8) + 'px';
}
pPop.addEventListener('click', e => {
  const a = e.target.closest('[data-a]')?.dataset.a;
  if (!a) return;
  if (a[0] === 'Q') {
    pPop.hidden = true;
    return tmAct(a);
  }
  if (a === 'type') {
    pPop.hidden = true;
    return typeTempo();
  }
  if (a[0] === 'L') {
    const b = selBlocks()[0];
    if (!b) return;
    if (a === 'Ltype') {
      pPop.hidden = true;
      return ask(
        'Length',
        'How many bars this riff plays before it repeats (up to ' + rx((rbt(b) - boff(b)) / 4) + ').',
        rx(clen(b) / 4),
        v => setLen(b, parseFloat(String(v).replace(',', '.')))
      );
    }
    if (a === 'Ld') {
      setClip(b, clen(b), b.reps * 2);
      return pRender();
    }
    if (a === 'Lh') {
      if (b.reps >= 2 - 1e-6) setClip(b, clen(b), b.reps / 2);
      else if (b.reps > 1 + 1e-6) setClip(b, (clen(b) * b.reps) / 2, 1);
      else setClip(b, clen(b) / 2, b.reps);
      return pRender();
    }
    if (a === 'Lfull') {
      push();
      delete b.cl;
      delete b.off;
      delete b.ph;
      b.reps = 1;
      all();
      save();
    } else setLen(b, a === 'Lm' ? clen(b) / 4 - 1 : a === 'Lp' ? clen(b) / 4 + 1 : +a.slice(1));
    return pRender();
  }
  if (a === 'Th' || a === 'Td') {
    const f = a === 'Td' ? 2 : 0.5;
    push();
    selBlocks().forEach(b => {
      const r = riffs.get(b.key),
        nb = Math.round(Math.min(400, Math.max(20, eb(b) * f)) * 10) / 10;
      if (Math.abs(nb - r.bpm) < 0.05) delete b.bpm;
      else b.bpm = nb;
    });
    all();
    save();
  } else if (a[0] === 't' && a !== 'type') tempoSel(+a.slice(1));
  else if (a === 'mprev' || a === 'mnext') matchNb(a);
  else if (a === 'src') {
    pPop.hidden = true;
    const b = selBlocks()[0],
      r = b && riffs.get(b.key);
    if (r) {
      const cut = isCut(b);
      ask(
        'Source tempo',
        cut
          ? 'The tempo this cut clip was really recorded at. Only this clip changes.'
          : 'The tempo ' + r.label + ' was really recorded at. Fixes this riff everywhere it is used.',
        fmt(rsrc(b)),
        v => {
          v = Math.round(parseFloat(v) * 100) / 100;
          cut ? setSrcClip(b, v) : setSrc(r.key, v, b);
        }
      );
    }
    return;
  } else if (a === 'rst') tempoReset();
  else if (a === 'match') tempoMatch();
  else if (a === 'rm') reps(-1);
  else if (a === 'rp') reps(1);
  else if (a[0] === 'r') {
    const n = +a.slice(1);
    if (!setSecReps(n)) {
      push();
      selBlocks().forEach(b => (b.reps = n));
      all();
      save();
    }
  }
  pRender();
});
document.addEventListener('pointerdown', e => {
  if (!pPop.hidden && !e.target.closest('#pPop,#tNum,#bRep,#bLen,#askDlg')) pPop.hidden = true;
});
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Escape' && !pPop.hidden) {
      pPop.hidden = true;
      e.stopPropagation();
    }
  },
  true
);
/* a riff's clip length in bars (how much of the recording plays before it repeats), from where it starts */
function setLen(b, bars) {
  if (!(bars > 0)) return;
  const max = rbt(b) - boff(b),
    NB = Math.min(max, Math.max(0.25, r4(bars * 4)));
  if (Math.abs(NB - clen(b)) < 1e-6) return;
  push();
  if (Math.abs(NB - max) < 1e-6 && !b.off) {
    delete b.cl;
  } else b.cl = NB;
  delete b.ph;
  all();
  save();
}
function typeTempo() {
  if (!ms.size) return;
  const sb = selBlocks(),
    same = sb.every(x => eb(x) === eb(sb[0]));
  ask(
    'Tempo',
    `Type a tempo for ${sb.length > 1 ? 'the ' + sb.length + ' selected riffs' : 'this riff'}. The riff is time-stretched; type its own tempo to undo the stretch.`,
    same ? fmt(eb(sb[0])) : '',
    v => {
      v = parseFloat(String(v).replace(',', '.'));
      if (!(v >= 20 && v <= 400)) {
        toast('Tempo must be between 20 and 400 bpm');
        return;
      }
      const t = Math.round(v * 10) / 10;
      push();
      selBlocks().forEach(b => {
        const r = riffs.get(b.key);
        if (Math.abs(t - r.bpm) < 0.05) delete b.bpm;
        else b.bpm = t;
      });
      all();
      save();
    }
  );
}
$('#sel').addEventListener('contextmenu', e => {
  if (!e.target.closest('#tNum')) return;
  e.preventDefault();
  typeTempo();
});
$('#sel').addEventListener('keydown', e => {
  if (e.target.id !== 'tIn') return;
  if (e.key === 'Enter') {
    e.preventDefault();
    e.target.blur();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    renderSel();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    tempoSel((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    $('#tIn')?.focus();
  }
});

$('#lane').addEventListener('click', e => {
  const t = e.target.closest('.blk');
  if (!t || !matchMedia('(max-width:700px)').matches) return;
  const id = t.dataset.id;
  setTimeout(() => {
    const el = document.querySelector(`#lane .blk[data-id="${id}"]`),
      sc = $('#tlScroll');
    if (!el) return;
    const r = el.getBoundingClientRect(),
      q = sc.getBoundingClientRect();
    sc.scrollBy({
      left: r.width > q.width - 24 ? r.left - (q.left + 12) : r.left + r.width / 2 - (q.left + q.width / 2),
      behavior: 'smooth'
    });
  }, 0);
}); // centre the riff, or if it is wider than the view, pin its start to the left edge
$('#saveSong').onclick = () => saveSong();
const saveAsNew = () => {
  if (!blocks.length) {
    toast('Nothing on the timeline to save');
    return;
  }
  const cur = loadedId && songs[loadedId];
  askFolder(
    'Save as a new song',
    'Name the new song and pick its folder.',
    cur ? cur.name + ' (2)' : 'Song ' + (listSongs().length + 1),
    (v, f) => {
      v = v.trim().slice(0, 60);
      if (!v) return;
      loadedId = null;
      opt.songFolder = f;
      $('#songName').value = v;
      saveSong(true);
    }
  );
};
$('#saveSong').addEventListener('contextmenu', e => {
  e.preventDefault();
  openCtx(e.clientX, e.clientY, [
    ['Save', 'Ctrl S', saveSong],
    ['Save as a new song…', '', saveAsNew]
  ]);
});
$('#songName').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveSong();
  }
});
$('#songList').addEventListener('contextmenu', e => {
  const row = e.target.closest('.song');
  if (!row) return;
  e.preventDefault();
  const id = row.dataset.load ?? row.querySelector('[data-load]').dataset.load,
    s = songs[id];
  if (!s) return;
  const it = [
    [
      'Load',
      '',
      () => {
        loadSong(s, id);
        songShow(false);
        save();
        renderSongs();
      }
    ],
    ['Share', '', () => shareSong(s.name, s)],
    [
      'Rename…',
      '',
      () =>
        ask('Rename song', 'A new name for "' + s.name + '".', s.name, v => {
          v = v.trim().slice(0, 60);
          if (!v) return;
          s.name = v;
          if (loadedId === id) $('#songName').value = v;
          save();
          renderSongs();
        })
    ],
    [
      'Duplicate',
      '',
      () => {
        const nid2 = 'l' + Date.now().toString(36);
        songs[nid2] = { ...JSON.parse(JSON.stringify(s)), name: s.name + ' copy', at: Date.now() };
        save();
        renderSongs();
        toast('Saved "' + s.name + ' copy"');
      }
    ],
    null,
    ...folders()
      .filter(f => f !== fdOf(s))
      .map(f => ['Move to ' + f, '', () => moveSong(id, f)]),
    null,
    [
      'Delete…',
      '',
      () =>
        confirmBox(
          'Delete "' + s.name + '"?',
          "This removes the saved song from this computer. It can't be undone.",
          'Delete',
          () => {
            if (loadedId === id) loadedId = null;
            delete songs[id];
            save();
            renderSongs();
          }
        )
    ]
  ];
  openCtx(e.clientX, e.clientY, it);
});
$('#songFolders').addEventListener('click', e => {
  const b = e.target.closest('[data-fd]');
  if (!b) return;
  opt.songFolder = b.dataset.fd;
  save();
  renderSongs();
});
$('#songList').addEventListener('dragstart', e => {
  const b = e.target.closest('[data-load]');
  if (!b) return;
  e.dataTransfer.setData('text/x-song', b.dataset.load);
  e.dataTransfer.effectAllowed = 'move';
});
$('#songFolders').addEventListener('dragover', e => {
  const b = e.target.closest('[data-fd]');
  if (!b || !e.dataTransfer.types.includes('text/x-song')) return;
  e.preventDefault();
  document.querySelectorAll('#songFolders .dt').forEach(x => x !== b && x.classList.remove('dt'));
  b.classList.add('dt');
});
$('#songFolders').addEventListener('dragleave', e => {
  const b = e.target.closest('[data-fd]');
  if (b && !b.contains(e.relatedTarget)) b.classList.remove('dt');
});
$('#songFolders').addEventListener('drop', e => {
  const b = e.target.closest('[data-fd]');
  const id = e.dataTransfer.getData('text/x-song');
  if (!b || !id) return;
  e.preventDefault();
  moveSong(id, b.dataset.fd);
});
$('#songList').addEventListener('click', e => {
  const bt = e.target.closest('button');
  if (!bt) return;
  const l = bt.dataset.load,
    d = bt.dataset.del;
  if (l != null) {
    const s = songs[l];
    if (s) {
      loadSong(s, l);
      songShow(false);
      save();
    }
    delArm = null;
    renderSongs();
  }
  if (d != null) {
    if (delArm !== d) {
      delArm = d;
      renderSongs();
      setTimeout(() => {
        if (delArm === d) {
          delArm = null;
          renderSongs();
        }
      }, 4000);
      return;
    }
    delArm = null;
    if (loadedId === d) loadedId = null;
    delete songs[d];
    save();
    renderSongs();
  }
});
const hosted = /^https?:$/.test(location.protocol);
$('#codeOut').onclick = () => {
  if (!blocks.length) {
    toast('Nothing on the timeline to share');
    return;
  }
  shareSong($('#songName').value.trim() || (loadedId && songs[loadedId]?.name) || 'Untitled song');
};
async function shareSong(name, p) {
  const code = await makeCode(name, p),
    out = hosted ? location.origin + location.pathname + '#song=' + code : code;
  try {
    await navigator.clipboard.writeText(out);
  } catch (e) {}
  if (hosted && navigator.share && matchMedia('(pointer:coarse)').matches) {
    try {
      await navigator.share({ title: name, text: name + ' (riff arranger)', url: out });
      return;
    } catch (e) {}
  }
  openCode('out', out);
}
async function hashSong() {
  if (/(song|list)=RIFF[01P]1?-/.test(location.hash)) {
    const t = decodeURIComponent(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    await importCode(t);
  }
}
addEventListener('hashchange', hashSong);
$('#codeIn').onclick = () => openCode('in');
