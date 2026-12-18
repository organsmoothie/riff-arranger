/* Whose riff, favourites and playlists, trying riffs in a slot, edited riffs, collections, putRiff.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* whose riff: Nic names files "110bpm riff 1", Jack names them "riff 1 64 bpm" */
const whoOf = r => (/^\s*\d+(?:\.\d+)?(?:\s*-\s*\d+)?\s*bpm/i.test(r.file || '') ? 'Nic' : 'Jack');
const whoOk = r => !opt.who || opt.who === 'all' || whoOf(r) === opt.who;
/* favourites: personal Likes and shared playlists */
const isLiked = k => favs.liked.includes(k);
const listsOf = k => favs.lists.filter(l => l.keys.includes(k));
const listKeys = id =>
  id === 'all' ? null : new Set(id === 'liked' ? favs.liked : favs.lists.find(l => l.id === id)?.keys || []);
function voteMarks(k) {
  const result = voteTotals[k];
  if (!me || !myVotes[k] || !result) return '';
  const { likes, dislikes, pending } = result;
  if (![likes, dislikes, pending].every(n => Number.isInteger(n) && n >= 0) ||
      likes + dislikes + pending !== 4) return '';
  const label = `${likes} like${likes === 1 ? '' : 's'}, ${dislikes} dislike${dislikes === 1 ? '' : 's'}, ${pending} pending`;
  return `<span class="votes" role="img" aria-label="${label}">${'<i>♥</i>'.repeat(likes)}${'<i>▼</i>'.repeat(dislikes)}${'<i>○</i>'.repeat(pending)}</span>`;
}
function heart(k) {
  const on = isLiked(k),
    ls = listsOf(k).map(l => l.name);
  return `<button class="heart${on ? ' on' : ''}" data-fav="${esc(k)}" aria-pressed="${on}" aria-label="${on ? 'Unlike' : 'Like'}" title="${on ? 'Liked' : 'Like'}${ls.length ? ' · in ' + esc(ls.join(', ')) : ''}. Right-click to add to a playlist"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3 4.2 12.6A4.9 4.9 0 0 1 12 6.4a4.9 4.9 0 0 1 7.8 6.2z"/></svg></button>${voteMarks(k)}`;
}
function favChanged() {
  save();
  renderBin();
  renderSel();
  renderLists();
}
function toggleLike(k) {
  setVote(k, isLiked(k) ? 0 : 1);
}
function toggleIn(l, k) {
  edNew(k);
  const i = l.keys.indexOf(k);
  toggleIn.t = Date.now();
  if (i >= 0 && $('#tour')) {
    toast('Added to ' + l.name);
    return;
  }
  /* the tour is a run-through: picking a playlist it's already in looks the same as adding, and never takes it out */ if (
    i >= 0
  )
    l.keys.splice(i, 1);
  else l.keys.push(k);
  favChanged();
  toast((i >= 0 ? 'Removed from ' : 'Added to ') + l.name);
}
function newList(k) {
  ask('New playlist', 'Name it, like "Breakdowns", "Slow riffs" or "For the new song".', '', v => {
    v = v.trim().slice(0, 40);
    if (!v) return;
    const l = { id: 'p' + Date.now().toString(36), name: v, keys: k ? [k] : [] };
    favs.lists.push(l);
    favChanged();
    if (k) toast('Added to ' + v);
  });
}
function favMenu(e, k) {
  const it = [[isLiked(k) ? '♥ Liked (remove)' : '♡ Add to Liked', '', () => toggleLike(k)], null];
  favs.lists.forEach(l =>
    it.push([(l.keys.includes(k) && !$('#tour') ? '✓ ' : '   ') + l.name, '', () => toggleIn(l, k)])
  );
  /* no ✓ during the tour: it plays out as a first add */ it.push(['New playlist…', '', () => newList(k)]);
  openCtx(e.clientX, e.clientY, it);
}
function listMenu(e) {
  const r = $('#listFace').getBoundingClientRect(),
    set = v => {
      bf.list = v;
      renderLists();
      renderBin();
      qFlt();
    };
  openCtx(r.left, r.bottom + 4, [
    ['All riffs', '', () => set('all')],
    ['♥ My likes · ' + favs.liked.length, '', () => set('liked')],
    ...favs.lists.map(l => [l.name + ' · ' + l.keys.length, '', () => set(l.id)])
  ]);
}
function renderLists() {
  const el = $('#listSel');
  if (!el) return;
  if (bf.list !== 'all' && bf.list !== 'liked' && !favs.lists.some(l => l.id === bf.list)) bf.list = 'all';
  el.innerHTML =
    `<option value="all">All riffs</option><option value="liked">♥ My likes · ${favs.liked.length}</option>` +
    favs.lists.map(l => `<option value="${esc(l.id)}">${esc(l.name)} · ${l.keys.length}</option>`).join('');
  el.value = bf.list;
  const f = $('#listFace');
  if (f) {
    const pl = favs.lists.find(l => l.id === bf.list);
    f.className = bf.list === 'all' ? '' : 'on';
    f.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M12 20.3 4.2 12.6A4.9 4.9 0 0 1 12 6.4a4.9 4.9 0 0 1 7.8 6.2z"/></svg>' +
      (pl ? '<span>' + esc(pl.name) + '</span>' : '');
  }
}
async function listCode(name, keys) {
  const rs = keys
    .map(k => riffs.get(k))
    .filter(Boolean)
    .map(r => [r.key, r.file, r.label, r.num, r.bpm, r.bars]);
  const raw = new TextEncoder().encode(JSON.stringify({ n: name, r: rs }));
  return 'RIFFP1-' + b64u(await zip(raw, true));
}
async function shareList(id) {
  const name = id === 'liked' ? 'Liked riffs' : favs.lists.find(l => l.id === id)?.name,
    keys = [...listKeys(id)];
  if (!keys.length) {
    toast('That playlist is empty');
    return;
  }
  const code = await listCode(name, keys),
    out = hosted ? location.origin + location.pathname + '#list=' + code : code;
  try {
    await navigator.clipboard.writeText(out);
  } catch (e) {}
  openCode('out', out);
  $('#codeTitle').textContent = 'Share playlist';
  $('#codeHelp').textContent =
    'Copied. Send it to the band: opening the link (or pasting the code ' +
    tapTxt('with Ctrl+V', 'into Import') +
    ') adds "' +
    name +
    '" to their playlists. Audio is not included, so they need the same riff files.';
}
async function importList(t) {
  const m = t.replace(/\s+/g, '').match(/RIFFP1-([A-Za-z0-9_-]+)/);
  const o = JSON.parse(new TextDecoder().decode(await zip(unb64u(m[1]), false)));
  const keys = [];
  for (const a of o.r || []) {
    const key = String(a[0] || '');
    if (!key) continue;
    keys.push(key);
    if (!riffs.has(key))
      riffs.set(key, {
        key,
        file: String(a[1] || key),
        label: String(a[2] || key),
        num: a[3] == null ? null : +a[3],
        bpm: +a[4] || 120,
        bars: Math.max(1, +a[5] || 1),
        noBpm: false,
        buf: null
      });
  }
  let name = String(o.n || 'Shared playlist').slice(0, 40);
  if (favs.lists.some(l => l.name === name)) name += ' (shared)';
  const l = { id: 'p' + Date.now().toString(36), name, keys };
  favs.lists.push(l);
  bf.list = l.id;
  $('#codeDlg').hidden = true;
  favChanged();
  all();
  const miss = keys.filter(k => !hasA(riffs.get(k))).length;
  toast(
    'Added playlist "' +
      name +
      '"' +
      (miss ? `. ${miss} riff${miss > 1 ? 's are' : ' is'} not loaded here` : '')
  );
}
let bk = null,
  shown = [];
function browse(d) {
  if (!shown.length) return;
  const i = shown.indexOf(bk);
  goRiff(shown[(i + d + shown.length) % shown.length]);
}
const fAct = () => !!(bf.q.trim() || bf.t !== 'all' || bf.list !== 'all' || (opt.who || 'all') !== 'all'); // a filter narrows Browse and the dice
// a pick from the list: tries it in the selected slot, or shows it in Browse
function pickRiff(k) {
  if (!riffs.has(k)) return;
  if (ms.size === 1) {
    const b = blocks.find(x => x.id === sel);
    if (b) return audSet(b, k, freshClip);
  }
  if (ms.size) return swapIn(k);
  goRiff(k);
}
function goRiff(k) {
  bk = k;
  if ((pv || pvWant) && (pv?.k ?? pvWant) !== k && hasA(riffs.get(k))) {
    preview(k);
  } else renderBin();
  $('#binList .rc')?.focus({ preventScroll: true });
}
let pv = null,
  pvWant = null;
function renderBin() {
  if (swipeDlg.open) renderSwipe();
  if (zvHeld) {
    zvStale = true;
    return;
  }
  {
    // Browse replaces whatever is selected on the timeline; a new selection opens Browse on that riff
    const ids = ms.size ? blocks.filter(b => ms.has(b.id)).map(b => b.id) : null,
      rk = ids ? ids.join() : '';
    if (rk !== renderBin.rk) {
      renderBin.rk = rk;
      if (ids) bk = blocks.find(b => b.id === ids[0]).key;
    }
    rpl = null;
  }
  const G = tempoGroups(),
    gi = new Map();
  G.forEach(g => g.keys.forEach(k => gi.set(k, g)));
  const tb = r => (r.noBpm ? 'x' : String(Math.floor(r.bpm / 10) * 10));
  {
    const inL0 = listKeys(bf.list),
      cnt = new Map();
    let n = 0;
    for (const r of riffs.values()) {
      if ((inL0 && !inL0.has(r.key)) || !whoOk(r)) continue;
      n++;
      const k = tb(r);
      cnt.set(k, (cnt.get(k) || 0) + 1);
    }
    if (bf.t !== 'all' && !cnt.has(bf.t)) bf.t = 'all';
    const ks = [...cnt.keys()].sort((a, b) => (a === 'x') - (b === 'x') || a - b);
    const lb = k => (k === 'all' ? 'All tempos' : k === 'x' ? 'No bpm' : k + '–' + (+k + 9)),
      cc = k => (k === 'all' ? 'var(--ink)' : k === 'x' ? 'var(--mu)' : col(+k + 5));
    $('#tpoPop').innerHTML = ['all', ...ks]
      .map(
        k =>
          `<button class="pip${k === bf.t ? ' cur' : ''}" data-tk="${k}" role="option" aria-selected="${k === bf.t}" style="--c:${cc(k)}"><b>${lb(k)}</b><span>${k === 'all' ? n : cnt.get(k)}</span></button>`
      )
      .join('');
    const tb0 = $('#tpoBtn');
    tb0.style.setProperty('--c', cc(bf.t));
    tb0.setAttribute('aria-label', bf.t === 'all' ? 'Tempo: all' : lb(bf.t) + ' bpm');
    tb0.innerHTML = `<b>${bf.t === 'all' ? I('metro') : lb(bf.t)}${bf.t === 'all' || bf.t === 'x' ? '' : ' bpm'}</b>${bf.t === 'all' ? '' : `<span>${cnt.get(bf.t)}</span>`}<i class="car" aria-hidden="true"></i>`;
  }
  {
    const w = $('#whoSel');
    if (w && w.value !== (opt.who || 'all')) w.value = opt.who || 'all';
    const f = $('#whoFace'),
      v = opt.who || 'all';
    if (f && f.dataset.v !== v) {
      f.dataset.v = v;
      f.innerHTML =
        v === 'all'
          ? '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 19.5c0-3.4 2.7-5.6 6-5.6s6 2.2 6 5.6"/><path d="M15.2 5a3.2 3.2 0 0 1 0 6.2M17.5 14.2c2.1.6 3.5 2.5 3.5 5.3"/></svg>'
          : esc(v);
    }
  }
  const use = {};
  blocks.forEach(b => (use[b.key] = (use[b.key] || 0) + 1));
  const q = bf.q.trim().toLowerCase();
  const inL = listKeys(bf.list);
  let list = [...riffs.values()].filter(
    r =>
      (!inL || inL.has(r.key)) &&
      whoOk(r) &&
      (bf.t === 'all' || tb(r) === bf.t) &&
      (!q || (r.label + ' ' + r.file + ' ' + r.bpm).toLowerCase().includes(q))
  );
  const byNum = (a, b) => (a.num ?? 999) - (b.num ?? 999) || a.label.localeCompare(b.label) || a.bpm - b.bpm;
  list.sort(
    bf.sort === 'num'
      ? byNum
      : bf.sort === 'name'
        ? (a, b) => a.file.localeCompare(b.file)
        : bf.sort === 'use'
          ? (a, b) => (use[a.key] || 0) - (use[b.key] || 0) || a.bpm - b.bpm
          : (a, b) => a.noBpm - b.noBpm || a.bpm - b.bpm || byNum(a, b)
  );
  shown = list.map(r => r.key);
  if (!shown.includes(bk)) bk = shown[0] ?? null;
  const r = bk && riffs.get(bk),
    ix = shown.indexOf(bk),
    ck = ms.size === 1 ? blocks.find(b => b.id === sel)?.key : bk;
  let h = '',
    hs = '';
  const rb = rpl && rpl.map(id => blocks.find(x => x.id === id)).filter(Boolean);
  if (rpl && !rb.length) rpl = null;
  const ban = rpl
    ? `<div class="rplb"><button data-rback aria-label="Clear the selection" title="Clear the selection and just browse (Esc)">✕</button><span>Replacing <b>${rb.length === 1 ? esc(riffs.get(rb[0].key).label) : rb.length + ' riffs'}</b>. Pick one and press ⇄</span></div>`
    : '';
  if (r) {
    const on = pv?.k === r.key || pvWant === r.key || !!playing;
    h =
      ban +
      `<div class="deck" style="--c:${col(r.bpm)}"><button class="nav" data-step="-1" aria-label="Previous riff" ${shown.length > 1 ? '' : 'disabled'}>‹</button>
    <div class="rc big${pv?.k === r.key ? ' pv' : ''}" role="button" tabindex="0" draggable="true" data-k="${esc(r.key)}" title="${esc(r.file)}">${zvBrowse(r)}<div class="rt"><b>${esc(r.label)}${heart(r.key)}</b><span>${r.noBpm ? '? bpm' : rtstr(r) + ' bpm'}</span></div><span class="lenrow"><button class="blen" data-bars title="Change this riff's length">${rx(r.bars)} bar${r.bars > 1 ? 's' : ''}</button>${r.key in bfix ? `<button class="lrst" data-brst aria-label="Reset the length" title="Back to the recording's own length"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg></button>` : ''}</span><div class="ra"><button data-pv aria-label="${on ? 'Stop preview' : 'Preview'}" title="${on ? 'Stop preview' : 'Preview (loops in time)'}" ${hasA(r) ? '' : 'disabled'}>${on ? I('stop') : I('play')}</button><button data-add aria-label="Add at the playhead" title="Add at the playhead">${I('plus')}</button><button class="dz" data-rnd aria-label="Random riff" title="Preview a random riff (D)" ${shown.length > 1 ? '' : 'disabled'}>${I('dice')}</button></div></div>
    <button class="nav" data-step="1" aria-label="Next riff" ${shown.length > 1 ? '' : 'disabled'}>›</button></div>`;
    {
      const brw = true,
        sl = ms.size === 1 && !!playing,
        row = x => {
          const c = x.key === ck,
            p = pv?.k === x.key || (sl && c);
          /* one riff selected and playing: its row shows the slot playing */ let wv = miniWave(x);
          if (p)
            wv = wv.replace(
              /<path d="([^"]*)"([^>]*)\/><\/svg>$/,
              (m, d, a) =>
                `<path d="${d}"${a}/><clipPath id="pvl"><rect class="pvr" x="0" y="0" width="0" height="20"/></clipPath><path class="hl" clip-path="url(#pvl)" d="${d}"/><rect class="phl" x="0" y="0" width=".7" height="20"/></svg>`
            );
          return `<div class="lrow${brw ? ' b' : ''}${c ? ' cur' : ''}${p ? ' pv' : ''}${pvWant === x.key ? ' ld' : ''}" data-go="${esc(x.key)}" role="option" tabindex="${c ? 0 : -1}" aria-selected="${c}"${brw ? ' draggable="true"' : ''} style="--c:${col(x.bpm)}" title="${esc(x.file)}${brw ? (TOUCH() ? '. Tap to play' : '. Click to play, double-click to add') : ''}"><span class="ln"><b>${esc(x.label)}</b><span>${x.noBpm ? '? bpm' : fmt(x.bpm) + ' bpm'} · ${rx(x.bars)} bar${x.bars > 1 ? 's' : ''}</span></span>${wv}${brw ? `<span class="la">${heart(x.key)}<button class="ib" data-add aria-label="Add at the playhead" title="Add at the playhead (Enter)">${I('plus')}</button></span>` : ''}</div>`;
        };
      hs = $('#strip').hidden
        ? ''
        : `<div class="lst" role="listbox" aria-label="Riffs">${list.map(row).join('')}</div>`;
    }
  }
  const hadFocus =
    $('#binList').contains(document.activeElement) && !document.activeElement.matches('textarea,input');
  if (!$('#strip').hidden || !hs) $('#strip').innerHTML = hs;
  slotTick();
  {
    const st = $('#strip'),
      id = ms.size === 1 ? sel : null;
    if (id !== renderBin.sid) {
      const was = renderBin.sid;
      renderBin.sid = id;
      if (id != null && was != null && !st.hidden)
        requestAnimationFrame(() => {
          const c = st.querySelector('.lrow.cur');
          if (c) st.scrollTo({ top: Math.max(0, c.offsetTop - st.querySelector('.lst').offsetTop - 2) });
        });
    }
  } /* another riff picked on the timeline (← →) while the list is open: its riff goes to the top of the list */
  $('#deck').innerHTML =
    h ||
    (riffs.size
      ? '<p class="small">No riffs match.</p>'
      : '<p class="small">No riffs yet. Use Add recordings or drop files anywhere on the page.</p>');
  $('#fltB').classList.toggle('act', fAct());
  zvSync('b');
  if (hadFocus) $('#binList .rc.big')?.focus({ preventScroll: true });
  const all = [...riffs.values()],
    demo = all.some(r => r.demo),
    miss = all.some(r => !hasA(r));
  $('#binNote').textContent = demo
    ? 'Demo riffs, synthesised to show how it works. Add your recordings and they replace these.'
    : miss
      ? 'Some riffs are remembered from last time but their audio is not loaded. Drop the files again to hear them.'
      : '';
}
// a light waveform for the list rows (48 bars from the riff's stored peaks), kept per riff
function slotTick() {
  if (slotTick.r) return;
  const f = () => {
    slotTick.r = 0;
    const w = document.querySelector('#strip .lrow.pv svg');
    if (!w || pv || ms.size !== 1 || !playing) return;
    const i = blocks.findIndex(b => b.id === sel),
      L = layout().L[i];
    if (L && L.len > 0) {
      const x = (96 * Math.min(1, Math.max(0, (phNow() - L.t) / L.len))).toFixed(2);
      w.querySelector('.pvr')?.setAttribute('width', x);
      w.querySelector('.phl')?.setAttribute('x', x);
    }
    slotTick.r = requestAnimationFrame(f);
  };
  slotTick.r = requestAnimationFrame(f);
} /* the riff list's playing row follows the song playhead through the selected slot */
function miniWave(r) {
  const pk = peaks(r),
    c = (miniWave.c ||= new Map()),
    o = c.get(r.key);
  if (o && o[0] === pk) return o[1];
  let d = '';
  if (pk) {
    const n = 96;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = Math.floor((i * pk.length) / n); j < Math.floor(((i + 1) * pk.length) / n); j++)
        m = Math.max(m, pk[j]);
      const h = Math.max(0.5, m * 9);
      d += `M${i + 0.5} ${(10 - h).toFixed(1)}v${(2 * h).toFixed(1)}`;
    }
  } else d = 'M0 10H96';
  const h = `<svg viewBox="0 0 96 20" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"${pk ? '' : ' stroke-dasharray="2 2"'}/></svg>`;
  c.set(r.key, [pk, h]);
  return h;
}
function diceShow() {
  const s = $('#strip'),
    c = s?.querySelector('.lrow.cur');
  if (!c || s.hidden) return;
  const st = c.offsetHeight + 6,
    n = Math.max(1, Math.round(s.clientHeight / st)),
    i = [...c.parentNode.children].indexOf(c),
    tot = c.parentNode.children.length,
    lo = Math.max(0, i - (tot - n)),
    hi = Math.min(n - 1, i),
    j = lo + Math.floor(Math.random() * (hi - lo + 1));
  s.scrollTo({
    top: Math.max(0, (i - j) * st),
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  });
} /* the dice: the rolled riff lands in a random one of the rows on screen, not always the top or bottom */
function rndRiff() {
  if (ms.size === 1) {
    const lo = !$('#strip').hidden;
    swap();
    if (lo) {
      if (!playing) playPart();
      renderBin();
      requestAnimationFrame(diceShow);
    }
    return;
  }
  /* list open: roll into the slot and hear it, like tapping a row */ const pool = offPool(
    shown.filter(k => k !== bk)
  );
  if (!pool.length) return;
  const k = diceTake('b', pool, browsePick);
  recAdd(k);
  bk = k;
  if (hasA(riffs.get(k))) preview(k);
  else renderBin();
  $('#binList .rc.big')?.focus({ preventScroll: true });
  requestAnimationFrame(diceShow);
}
/* audition: the dice, ‹ › and the recent riffs try riffs in the selected slot. The first try saves the original; every roll is its own undo step;
   holding or right-clicking the dice puts the original back, as one more undo step. Selecting something else (or any other edit) keeps the current riff. */
let aud = null,
  rpl = null;
const recent = new Map(); // recent: block id -> riff keys that were in that slot, newest first
/* trying riffs: the dice, ‹ › and list picks put a candidate in the selected slot. It plays in place, but it isn't kept (saved, shared or in undo)
   until Use ✓, or until you edit it. ✕, Esc or selecting something else puts the original back. Undo steps back through the candidates. */
const AUDF = ['bpm', 'cl', 'off', 'ph', 'src'];
const audOn = b => !!(aud && b && aud.id === b.id && blocks.includes(b));
const audGet = b => {
  const o = { key: b.key };
  for (const f of AUDF) o[f] = b[f];
  return o;
};
function audPut(b, o) {
  b.key = o.key;
  for (const f of AUDF) {
    if (o[f] === undefined) delete b[f];
    else b[f] = o[f];
  }
}
function audNote(b, k) {
  const h = (recent.get(b.id) || []).filter(x => x !== b.key && x !== k);
  h.unshift(b.key);
  recent.set(b.id, h.slice(0, 5));
}
function audSet(b, k, fn) {
  if (!b || !riffs.has(k)) return;
  if (b.locked) {
    lkMsg();
    return;
  }
  if (b.id === freshId && !audOn(b)) {
    if (k === b.key) return;
    stopPv();
    const g = k.startsWith('co:') && coParse(k);
    /* a saved shaped clip: put its recipe on the recording, like Browse + does */ if (g && g.length === 1) {
      const c = g[0];
      b.key = c.key;
      for (const f of ['reps', 'src', 'off', 'cl', 'ph', 'bpm'])
        if (c[f] === undefined) delete b[f];
        else b[f] = c[f];
      audSet.co = b.id;
    } else {
      b.key = k;
      fn && fn(b);
      if (audSet.co === b.id) {
        b.reps = 1;
        audSet.co = null;
      }
    }
    bk = k;
    all();
    save();
    audJump(b);
    return;
  } /* a fresh clip: no try step, it just becomes the new riff */
  if (audOn(b)) {
    if (k === b.key) return;
    if (k === aud.o.key) return audBack();
    aud.h.push(audGet(b));
  } else {
    audRevert();
    if (k === b.key) return;
    aud = { id: b.id, o: audGet(b), h: [] };
  }
  stopPv();
  b.key = k;
  fn && fn(b);
  all();
  audJump(b);
}
function audRevert() {
  if (!aud) return;
  const b = blocks.find(x => x.id === aud.id);
  if (b) audPut(b, aud.o);
  aud = null;
} // no render
function audBack() {
  if (!aud) return;
  const k = aud.o.key,
    b = blocks.find(x => x.id === aud.id);
  audRevert();
  all();
  if (b) audJump(b);
  buzz(15);
  toast('Kept ' + (riffs.get(k)?.label || 'the original'));
}
function audUndo() {
  const b = blocks.find(x => x.id === aud?.id);
  if (!b) {
    aud = null;
    return;
  }
  if (!aud.h.length) return audBack();
  audPut(b, aud.h.pop());
  all();
  audJump(b);
}
function audUse() {
  const b = blocks.find(x => x.id === aud?.id);
  if (!b) {
    aud = null;
    return;
  }
  const k = b.key,
    o = aud.o.key;
  push(); // push keeps the original in undo and ends the try
  if (k !== o) {
    const x = b.key;
    b.key = o;
    audNote(b, x);
    b.key = x;
  }
  all();
  save();
  buzz(15);
  toast('Using ' + riffs.get(k).label);
}
// while the song plays, a new candidate plays from the start of its slot
function audJump(b) {
  if (!playing || !blocks.includes(b)) return;
  const a = startOf(b.id),
    part = playing.part;
  play.noCount = true;
  if (playing.pl != null) play(a, null, b.id);
  else if (part) play(a, a + blen(b));
  else play(a);
}
const freshClip = b => {
  delete b.bpm;
  delete b.cl;
  delete b.off;
  delete b.ph;
  delete b.src;
};
/* Part box arrows: swap the selected part to the previous/next riff NUMBER by the same bandmate.
   The two naming styles are two people: "110bpm riff 1" (tempo first) and "riff 1 64 bpm" (riff first). */
const who = r => (/^\s*\d+(?:\.\d+)?\s*bpm/i.test(r.file || r.key) ? 'bpmFirst' : 'riffFirst');
function partRiff(d) {
  const b = blocks.find(x => x.id === sel);
  if (!b || ms.size !== 1) return;
  const me = riffs.get(b.key),
    w = who(me);
  const order = [...new Set([...shown, b.key])]
    .map(k => riffs.get(k))
    .filter(r => r && who(r) === w)
    .sort((a, c) => (a.num ?? 1e9) - (c.num ?? 1e9) || a.label.localeCompare(c.label) || a.bpm - c.bpm)
    .map(r => r.key);
  if (order.length < 2) {
    toast(
      fAct() ? 'No other riffs by this player match the filters' : 'No other riffs from this naming style'
    );
    return;
  }
  const k = order[(order.indexOf(b.key) + d + order.length) % order.length];
  audSet(b, k, x => {
    delete x.bpm;
  });
}
function hasA(r) {
  if (cx(r))
    return leafKeys(r.key).every(k => {
      const x = riffs.get(k);
      return x !== r && !!(x && (x.buf || x.lazy));
    });
  return !!(r && (r.buf || r.lazy));
}
/* Edited riffs. Hearting a cut or trimmed clip (or adding it to a playlist) saves that cut as its own riff in the library, next to the
   original. The key is the recipe, 'ed:<riff key>|<from s>|<to s>|<bpm>', so likes and playlists carry it to every device and its audio is
   sliced from the original when needed (edAudio). The recording itself, on Drive or on disk, is never changed. */
function edKey(b) {
  const r = riffs.get(b.key);
  if (!r) return b.key;
  const off = boff(b),
    cl = clen(b);
  if (off < 1e-4 && Math.abs(cl - rbt(b)) < 1e-4) return b.key;
  const D = r.buf?.duration || r.dur || rlen(r);
  let a = osec(b, off),
    z = Math.min(D, osec(b, Math.min(off + cl, per(b)))),
    k = r.key;
  if (r.ed) {
    k = r.ed.k;
    a += r.ed.a;
    z += r.ed.a;
  }
  if (!(z - a > 0.05)) return b.key;
  let bpm = rsrc(b);
  if (r.tmap) {
    const s = rsrc(b) / r.bpm;
    for (const [q, t] of r.tmap) if (q * s <= off + 1e-6) bpm = t * s;
  }
  return 'ed:' + k + '|' + a.toFixed(3) + '|' + z.toFixed(3) + '|' + Math.round(bpm * 100) / 100;
}
function edParse(k) {
  if (!k.startsWith('ed:')) return null;
  const p = k.slice(3).split('|');
  if (p.length < 4) return null;
  const bpm = +p.pop(),
    z = +p.pop(),
    a = +p.pop();
  return z > a && bpm > 0 ? { k: p.join('|'), a, z, bpm } : null;
}
function edBits(k) {
  const e = edParse(k);
  return e ? { lazy: k, ed: { k: e.k, a: e.a, z: e.z }, dur: e.z - e.a } : {};
}
function edFill(r) {
  const e = r.ed,
    o = riffs.get(e.k);
  if (!o) return;
  const b0 = (e.a * r.bpm) / 60,
    b1 = (e.z * r.bpm) / 60;
  r.label =
    o.label +
    ' (bar' +
    (b1 - b0 > 4 + 1e-3 ? 's ' : ' ') +
    rx(1 + b0 / 4) +
    (b1 - b0 > 4 + 1e-3 ? '–' + rx(b1 / 4) : '') +
    ')';
  r.file = o.file;
  r.num = o.num;
  if (!r.peaks && !r.buf) {
    const pk = peaks(o),
      D = o.buf?.duration || o.dur;
    if (pk && D) {
      const i0 = (e.a / D) * pk.length,
        i1 = Math.min(pk.length, (e.z / D) * pk.length),
        out = [];
      let mx = 1e-6;
      for (let i = 0; i < 160; i++) {
        const j0 = Math.floor(i0 + ((i1 - i0) * i) / 160),
          j1 = Math.max(j0 + 1, Math.floor(i0 + ((i1 - i0) * (i + 1)) / 160));
        let m = 0;
        for (let j = j0; j < j1 && j < pk.length; j++) m = Math.max(m, pk[j]);
        out.push(m);
        mx = Math.max(mx, m);
      }
      r.peaks = out.map(v => v / mx);
    }
  }
}
function edMake(k) {
  let r = riffs.get(k);
  if (r) return r;
  const e = edParse(k);
  if (!e || !riffs.has(e.k)) return null;
  const o = riffs.get(e.k),
    d = e.z - e.a;
  r = {
    key: k,
    file: o.file,
    label: o.label,
    num: o.num,
    bpm: e.bpm,
    bars: Math.max(0.25, Math.round((d * e.bpm) / 60) / 4),
    noBpm: false,
    note: '',
    buf: null,
    ...(o.demo ? { demo: true } : {}),
    ...edBits(k)
  };
  edFill(r);
  riffs.set(k, r);
  return r;
}
function edSync() {
  const fk = [...favs.liked, ...favs.lists.flatMap(l => l.keys)];
  for (const k of fk) if (k.startsWith('ed:') && !riffs.has(k)) edMake(k);
  for (const k of fk) if (k.startsWith('co:') && !riffs.has(k)) coMake(k);
  for (const [k, r] of riffs)
    if (cx(r) && !r._cpk) {
      coPeaks(r);
      if (!r.dur) r.dur = rlen(r);
    }
  for (const [k, r] of riffs)
    if (k.startsWith('ed:')) {
      if (!r.ed) Object.assign(r, edBits(k));
      if (r.ed && (r.label === r.key || !r.peaks) && riffs.has(r.ed.k)) edFill(r);
    }
}
async function edAudio(r) {
  const o = riffs.get(r.ed.k);
  const buf = o && (o.buf || (await gdNeed(o, true)));
  if (!buf) throw Object.assign(new Error('missing'), { why: "the riff it was cut from isn't loaded" });
  const sr = buf.sampleRate,
    s0 = Math.min(buf.length - 1, Math.round(r.ed.a * sr)),
    s1 = Math.min(buf.length, Math.round(r.ed.z * sr)),
    n = Math.max(1, s1 - s0),
    out = ac().createBuffer(buf.numberOfChannels, n, sr);
  for (let c = 0; c < buf.numberOfChannels; c++)
    out.copyToChannel(buf.getChannelData(c).subarray(s0, s0 + n), c);
  return out;
}
const edNew = k => {
  if (k.startsWith('co:') && !riffs.has(k)) {
    const r = coMake(k);
    if (r)
      toast(
        r.rec.nm
          ? 'Saved the ' + r.label + ' section'
          : r.rec.b.length > 1
            ? 'Saved these ' + r.rec.b.length + ' riffs together as one collection'
            : 'Saved ' + r.label + ' as its own riff. The original stays as it is'
      );
    return;
  }
  if (!k.startsWith('ed:') || riffs.has(k)) return;
  const r = edMake(k);
  if (r) toast('Saved ' + r.label + ' as its own riff. The original stays as it is');
};
/* Collections. Hearting (or adding to a playlist) with several riffs selected saves those clips together as one library item:
   'co:' + base64url of their recipe (the clip data a song keeps: riff, cut, loops, tempo, gaps), so likes and playlists carry it to every
   device. In Browse it plays as one riff, straight from its clips like a consolidated riff (a container, leafClips); + or a drag puts the separate
   clips back on the timeline (putRiff). Nothing is written to the recordings. */
const isCn = k => k.startsWith('cn:') || k.startsWith('co:');
const coEnc = s => {
  let t = '';
  new TextEncoder().encode(s).forEach(c => (t += String.fromCharCode(c)));
  return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const coDec = s => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(t, c => c.charCodeAt(0)));
};
/* one clip's heart: a clip with loops or a tempo change is saved as its own item (a one-clip collection: the recipe on top of the original recording, so ↺ and back-to-original still work once it's added back); a plain cut is an edited riff; otherwise the riff itself */
function clipKey(b) {
  const t = eb(b),
    src = rsrc(b),
    rp = b.reps ?? 1;
  if (Math.abs(rp - 1) < 1e-6 && !b.ph && Math.abs(t - src) < 0.01) return edKey(b);
  const x = { key: b.key, src };
  if (Math.abs(rp - 1) > 1e-6) x.reps = rp;
  if (b.off) x.off = b.off;
  if (b.cl) x.cl = b.cl;
  if (b.ph) x.ph = b.ph;
  if (Math.abs(t - src) >= 0.01) x.bpm = t;
  return 'co:' + coEnc(JSON.stringify([x]));
}
/* nm: a section's name, kept on the first clip, so a hearted section shows as "Chorus" in Browse and comes back as that section */
function coKey(sb, nm) {
  if (sb.length < (nm ? 1 : 2)) return null;
  return (
    'co:' +
    coEnc(
      JSON.stringify(
        sb.map((b, j) => {
          const x = { ...bdata(b) };
          if (x.key.startsWith('ed:') || !x.src) x.src = rsrc(b);
          delete x.locked;
          delete x.sx;
          delete x.sec;
          delete x.sn;
          delete x.note;
          if (!j) delete x.gap;
          if (!j && nm) x.nm = nm;
          if (x.reps === 1) delete x.reps;
          return x;
        })
      )
    )
  );
}
function coParse(k) {
  if (!k.startsWith('co:')) return null;
  try {
    const a = JSON.parse(coDec(k.slice(3)));
    if (!(Array.isArray(a) && a.length && a.every(x => x && typeof x.key === 'string'))) return null;
    const g = a.map(({ nm, ...x }) => ({ reps: 1, ...x, locked: false }));
    if (typeof a[0].nm === 'string') g.nm = a[0].nm;
    return g;
  } catch (e) {
    return null;
  }
}
/* a hearted section put back on the timeline starts its section again */
function coSec(g) {
  if (g.nm && g[0]) g[0].sec = g.nm;
  return g;
}
function coPeaks(r) {
  const g = r.rec.b,
    o = new Array(160).fill(0);
  let s = 0;
  const st = g.map(b => {
    s += b.gap || 0;
    const a = s;
    s += nbt(b);
    return a;
  });
  if (!(s > 0)) return;
  let ok = true,
    mx = 1e-6;
  for (let i = 0; i < 160; i++)
    for (let u = 0; u < 4; u++) {
      const q = ((i + (u + 0.5) / 4) / 160) * s;
      let j = g.length - 1;
      while (j > 0 && st[j] > q) j--;
      const b = g[j],
        w = q - st[j];
      if (w < 0 || w >= nbt(b)) continue;
      const R = riffs.get(b.key),
        pk = R && peaks(R),
        D = R && (R.buf?.duration || R.dur);
      if (!pk || !D) {
        ok = false;
        continue;
      }
      const sec = osec(b, boff(b) + ((cph(b) + w) % clen(b))),
        v = pk[Math.min(pk.length - 1, Math.floor((sec / D) * pk.length))] || 0;
      if (v > o[i]) o[i] = v;
    }
  o.forEach(v => {
    if (v > mx) mx = v;
  });
  r.peaks = o.map(v => v / mx);
  r._pl = null;
  if (ok) r._cpk = 1;
}
const cxLabel = g => {
  const labs = [...new Set(g.map(b => riffs.get(b.key).label))];
  return labs.length === 1
    ? labs[0]
    : labs.slice(0, 2).join(' + ') + (labs.length > 2 ? ' + ' + (labs.length - 2) + ' more' : '');
};
/* a container riff from its clips g (gaps included, the first one dropped): tempo map, length and waveform worked out from them */
function cxRiff(k, g, label) {
  const tm = [];
  let bt = 0;
  g.forEach(b => {
    bt += b.gap || 0;
    for (const [p, t] of tchanges(b)) {
      const x = r4(bt + p);
      if (!tm.length || tm.at(-1)[1] !== t) tm.push([x, t]);
    }
    bt += nbt(b);
  });
  let end = 0;
  tm.forEach(([x, t], i) => (end += (((i + 1 < tm.length ? tm[i + 1][0] : bt) - x) * 60) / t));
  const same = tm.length < 2;
  const r = {
    key: k,
    file: label,
    label,
    num: 0,
    bpm: same ? tm[0][1] : Math.round(((60 * bt) / end) * 1000) / 1000,
    ...(same ? {} : { tmap: tm }),
    bars: r4(bt / 4),
    noBpm: false,
    note: '',
    rec: { b: g },
    buf: null,
    lazy: k,
    ...(g.every(b => riffs.get(b.key).demo) ? { demo: true } : {})
  };
  r.dur = rlen(r);
  coPeaks(r);
  return r;
}
function coMake(k) {
  let r = riffs.get(k);
  if (r) return r;
  const g = coParse(k);
  if (!g) return null;
  for (const x of g) if (x.key.startsWith('ed:')) edMake(x.key);
  if (g.some(x => !riffs.has(x.key))) return null;
  const one = g.length === 1 && g[0],
    label = g.nm
      ? g.nm
      : one
        ? riffs.get(one.key).label +
          ' (' +
          [
            one.off || one.cl ? 'cut' : '',
            Math.abs((one.reps ?? 1) - 1) > 1e-6 ? '×' + r4(one.reps) : '',
            one.bpm ? fmt(one.bpm) + ' bpm' : ''
          ]
            .filter(Boolean)
            .join(' · ') +
          ')'
        : cxLabel(g);
  r = cxRiff(k, g, label);
  r.co = true;
  if (g.nm) r.rec.nm = g.nm;
  riffs.set(k, r);
  return r;
}
/* Containers, like a Bitwig audio clip holding audio events. A consolidated riff (cn:) or a saved collection (co:) is its recipe,
   r.rec.b: the clips it was made from, with their trims, loops, tempos and gaps. No audio is rendered: it plays those clips
   straight from the band's riffs, each stretched on its own, so it works on every device that has the riffs. Its own clip edits
   (trim, loops, start, tempo) apply on top, so the outer clip is a window over the inner ones. */
function cxStarts(g) {
  let s = 0;
  return g.map(b => {
    s += b.gap || 0;
    const a = s;
    s += nbt(b);
    return a;
  });
}
/* the plain clips a block plays, through any containers: [{b: a clip of a real recording, t: seconds from the block's start, k: the block's loop piece}] */
function leafClips(b, dp = 0) {
  const r = riffs.get(b.key);
  if (!cx(r)) return [{ b, t: 0, k: 0 }];
  if (dp > 8) return [];
  const g = r.rec.b,
    st = cxStarts(g),
    kk = rsrc(b) / r.bpm,
    sc = eb(b) / rsrc(b),
    out = [],
    RB = rbt(b),
    CL = clen(b),
    NB = nbt(b),
    o0 = boff(b),
    h0 = cph(b);
  let p = 0;
  for (let k = 0; p < NB - 1e-6; k++) {
    const pc = (h0 + p) % CL,
      q = (o0 + pc) % RB,
      len = Math.min(RB - q, CL - pc, NB - p),
      a = q / kk,
      z = (q + len) / kk;
    g.forEach((x, j) => {
      if (x.muted || !riffs.has(x.key)) return;
      const u = Math.max(a, st[j]),
        v = Math.min(z, st[j] + nbt(x));
      if (v - u < 1e-6) return;
      const vb = { ...x, id: b.id, ph: cph(x) + (u - st[j]), reps: (v - u) / clen(x) };
      delete vb.gap;
      delete vb.muted;
      if (Math.abs(sc - 1) > 1e-6) vb.bpm = Math.round(eb(x) * sc * 1000) / 1000;
      if (vb.bpm && Math.abs(vb.bpm - rsrc(vb)) < 1e-3 && !riffs.get(vb.key)?.tmap) delete vb.bpm;
      const t = bTime(b, p + u * kk - q);
      for (const L of leafClips(vb, dp + 1)) out.push({ b: L.b, t: t + L.t, k });
    });
    p += len;
  }
  return out;
}
/* the recordings a riff is made of (itself, or every riff inside a container) */
function leafKeys(k, dp = 0) {
  const r = riffs.get(k);
  if (!cx(r) || dp > 8) return [k];
  return [...new Set(r.rec.b.flatMap(x => leafKeys(x.key, dp + 1)))];
}
function usedKeys() {
  const u = new Set();
  for (const b of blocks) for (const k of [b.key, ...leafKeys(b.key)]) u.add(k);
  return u;
} // the timeline's riffs, with the ones inside its containers
/* a container on the timeline (or in Browse) loads its riffs; resolves true once they are all decoded */
function cxNeed(r, quiet) {
  const rs = leafKeys(r.key)
    .map(k => riffs.get(k))
    .filter(x => x && x !== r);
  if (rs.some(x => !hasA(x))) return Promise.resolve(null);
  return (
    r._ld ||
    (r._ld = Promise.all(rs.map(x => gdNeed(x, quiet))).then(bs => {
      r._ld = null;
      return bs.every(Boolean) || null;
    }))
  );
}
/* unpack: put a container's clips back on the timeline in its place (only when its own clip is untouched) */
const cxPlain = b => cx(riffs.get(b.key)) && !b.off && !b.cl && !b.ph && !b.bpm && !b.src && b.reps === 1;
function cxUnpack(id) {
  const i = blocks.findIndex(b => b.id === id),
    b = blocks[i];
  if (!b || !cxPlain(b)) return;
  if (lkAny([b])) return;
  const r = riffs.get(b.key);
  const g = r.rec.b
    .filter(x => riffs.has(x.key))
    .map((x, j) => {
      const y = { ...x, id: nid++, locked: false };
      if (!j) {
        if (b.gap) y.gap = b.gap;
        else delete y.gap;
      }
      return y;
    });
  if (!g.length) return;
  if (b.note) g[0].note = [b.note, g[0].note].filter(Boolean).join('\n');
  if (b.sec) {
    g[0].sec = b.sec;
    if (b.sn) g[0].sn = b.sn;
  }
  if (b.sx) g[0].sx = b.sx;
  push();
  blocks.splice(i, 1, ...g);
  ms = new Set(g.map(x => x.id));
  sel = g.at(-1).id;
  anchor = g[0].id;
  all();
  save();
  toast('Unpacked into ' + g.length + ' riff' + (g.length > 1 ? 's' : ''));
}
/* put a riff (or a collection's clips, as one group) on the timeline at time t, on the grid */
function putRiff(k, t, grid) {
  const r = riffs.get(k);
  if (!r) return null;
  const g = k.startsWith('co:')
      ? coSec(coParse(k) || [])
          .filter(x => riffs.has(x.key))
          .map(x => ({ ...x, id: nid++ }))
      : [],
    grp = g.length ? g : [{ id: nid++, key: k, reps: 1, locked: false }];
  place(grp, planPlace([], t, grid, r.bpm, rlen(r)), true);
  setSel(grp[0].id);
  if (grp.length > 1) {
    ms = new Set(grp.map(b => b.id));
    sel = grp.at(-1).id;
    anchor = grp[0].id;
  }
  return grp;
}
// offline: only riffs whose audio is on this device can play, so the dice skip the rest
function offOk(r) {
  if (cx(r))
    return leafKeys(r.key).every(k => {
      const x = riffs.get(k);
      return x === r || offOk(x);
    });
  if (!r || r.buf || navigator.onLine !== false || !r.lazy?.startsWith('gd:')) return true;
  try {
    return gdHave.has(r.lazy.slice(3));
  } catch (e) {
    return true;
  }
}
function offPool(keys) {
  keys = (n => (n.length ? n : keys))(keys.filter(diceOk));
  const a = keys.filter(k => offOk(riffs.get(k)));
  return a.length ? a : keys;
}
function stopPv() {
  pvWant = null;
  if (pv) {
    try {
      pv.s.stop();
    } catch (e) {}
    pv = null;
    renderBin();
  }
}
function pvSrc(r) {
  const c = ac();
  const src = c.createBufferSource();
  const L = rlen(r);
  let bf = r.buf;
  if (L > bf.duration + 0.005) {
    if (r._pb?.length !== Math.ceil(L * bf.sampleRate) || r._pb.src !== bf) {
      const p = c.createBuffer(bf.numberOfChannels, Math.ceil(L * bf.sampleRate), bf.sampleRate);
      for (let ch = 0; ch < bf.numberOfChannels; ch++) p.copyToChannel(bf.getChannelData(ch), ch);
      p.src = bf;
      r._pb = p;
    }
    bf = r._pb;
  } // pad to the bar so the loop stays in time
  src.buffer = bf;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = Math.min(L, bf.duration);
  src.connect(c.destination);
  return src;
}
