/* Right-click / long-press menus, deleting from Browse.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* right-click menu */
const ctxEl = $('#ctx');
function openCtx(x, y, items) {
  ctxEl.innerHTML = items
    .map((it, i) =>
      it
        ? `<button data-i="${i}" role="menuitem"><span>${esc(it[0])}</span><kbd>${esc(it[1] || '')}</kbd></button>`
        : '<hr>'
    )
    .join('');
  ctxEl._items = items;
  ctxEl.hidden = false;
  const w = ctxEl.offsetWidth,
    h = ctxEl.offsetHeight;
  ctxEl.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  ctxEl.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  ctxEl.querySelector('button')?.focus();
}
function closeCtx() {
  ctxEl.hidden = true;
}
ctxEl.addEventListener('click', e => {
  const bt = e.target.closest('button');
  if (!bt) return;
  const it = ctxEl._items[+bt.dataset.i];
  closeCtx();
  it && it[2]();
});
ctxEl.addEventListener('keydown', e => {
  const bs = [...ctxEl.querySelectorAll('button')],
    i = bs.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    e.stopPropagation();
    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
  }
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeCtx();
  }
});
document.addEventListener('pointerdown', e => {
  if (!ctxEl.hidden && !ctxEl.contains(e.target)) closeCtx();
});
addEventListener('blur', closeCtx);
$('#tlScroll').addEventListener('scroll', closeCtx);
lane.addEventListener('contextmenu', e => {
  e.preventDefault();
  const el = e.target.closest('.blk');
  if (!el) {
    const t = tAt(e),
      ti = tempoAt(t),
      it = [];
    if (ti >= 0) it.push(['Add tempo change here…', '', () => tempoFrom(ti)]);
    if (clip.length) it.push(['Paste at end', 'Ctrl V', () => pasteAt(blocks.length, clip)]);
    if (blocks.length)
      it.push([
        'Select all',
        'Ctrl A',
        () => {
          ms = new Set(blocks.map(b => b.id));
          sel = blocks.at(-1).id;
          anchor = blocks[0].id;
          all();
        }
      ]);
    it.push(['Randomise', 'R', randomise]);
    openCtx(e.clientX, e.clientY, it);
    return;
  }
  blkMenu(+el.dataset.id, e.clientX, e.clientY);
});
function blkMenu(id, mx, my) {
  {
    const phT = phNow(),
      ci = blocks.findIndex(b => b.id === id),
      cL = layout().L[ci],
      phIn = cL && phT > cL.t + 1e-3 && phT < cL.t + cL.len - 1e-3;
    if (!ms.has(id)) {
      setSel(id);
      if (!playing) cursor = startOf(id);
      all();
    }
    const sb = selBlocks(),
      one = sb.length === 1,
      lk = sb.every(b => b.locked),
      n = sb.length > 1 ? ` ${sb.length} riffs` : '';
    const idx = blocks.map((b, i) => (ms.has(b.id) ? i : -1)).filter(i => i >= 0);
    const it = [
      ['Play from here', 'Enter', () => play(startOf(firstSel()))],
      null,
      ['Copy' + n, 'Ctrl C', copySel],
      [
        'Cut' + n,
        'Ctrl X',
        () => {
          copySel();
          delSel();
        }
      ]
    ];
    if (clip.length) it.push(['Paste after', 'Ctrl V', paste]);
    if (phIn)
      it.push([
        'Split at playhead',
        '',
        () => {
          if (!playing) cursor = phT;
          splitAt(inner.getBoundingClientRect().left + phT * pps, 1 / 256);
        }
      ]);
    it.push(
      ['Duplicate' + n, 'Ctrl D', dupSel],
      ['Consolidate' + n, 'Ctrl J', consolidate],
      ...(one && cxPlain(sb[0]) ? [['Unpack into its riffs', '', () => cxUnpack(sb[0].id)]] : []),
      null,
      ['More repeats', '+', () => reps(1)]
    );
    if (sb.some(b => b.reps > 1)) it.push(['Fewer repeats', '−', () => reps(-1)]);
    if (one) it.push(['Swap for another riff', 'S', swap]);
    it.push(
      [lk ? 'Unlock' : 'Lock' + (n ? ' all' : ''), 'L', lockSel],
      [sb.every(b => b.muted) ? 'Unmute' : 'Mute' + (n ? ' all' : ''), 'M', muteSel],
      ['Name section…', 'N', sectionSel],
      null,
      ['Tempo change from here…', '', () => tempoFrom(blocks.findIndex(b => b.id === id))],
      ['Tempo +1', 'Shift ↑', () => tempoSel(1)],
      ['Tempo −1', 'Shift ↓', () => tempoSel(-1)]
    );
    if (sb.some(b => b.bpm)) it.push(['Back to original tempo', '', tempoReset]);
    if (one && riffs.get(sb[0].key) && !riffs.get(sb[0].key).noBpm && !isCn(sb[0].key))
      it.push([
        'Source tempo…',
        '',
        () => {
          const e = document.querySelector('.blk[data-id="' + sb[0].id + '"]') || $('#sel');
          pPop.hidden = true;
          pToggle('src', e);
        }
      ]);
    if (sb.length > 1) it.push(['Match tempo to first', '', tempoMatch]);
    it.push(null);
    if (idx[0] > 0) it.push(['Move left', 'Alt ←', () => nudge(-1)]);
    if (idx.at(-1) < blocks.length - 1) it.push(['Move right', 'Alt →', () => nudge(1)]);
    it.push(null, ['Remove' + n, 'Delete', delSel]);
    if (matchMedia(PHONE).matches)
      it.unshift(
        [opt.loop ? 'Loop: on' : 'Loop: off', '', () => $('#loopB').click()],
        [opt.click ? 'Metronome: on' : 'Metronome: off', '', () => $('#clickB').click()],
        null
      );
    openCtx(mx, my, it);
  }
}
$('#more2').addEventListener('click', e => {
  e.stopPropagation();
  {
    const cs = secOn();
    if (cs) {
      const r = e.currentTarget.getBoundingClientRect();
      return secMenu(cs.k, r.right, r.bottom + 6);
    }
  }
  const id = ms.has(sel) ? sel : firstSel();
  if (id == null) {
    const r = e.currentTarget.getBoundingClientRect();
    return openCtx(r.right, r.bottom + 6, [
      [opt.loop ? 'Loop: on' : 'Loop: off', '', () => $('#loopB').click()],
      [opt.click ? 'Metronome: on' : 'Metronome: off', '', () => $('#clickB').click()]
    ]);
  }
  const r = e.currentTarget.getBoundingClientRect();
  blkMenu(id, r.right, r.bottom + 6);
});
$('#pbody').addEventListener('contextmenu', e => {
  const r = e.target.closest('.rc,[data-go]');
  if (!r || r.closest('#selWrap')) return;
  e.preventDefault();
  const k = r.dataset.k || r.dataset.go,
    j = lastSelIdx(),
    it = [];
  if (hasA(riffs.get(k))) it.push([pv?.k === k ? 'Stop preview' : 'Preview', '', () => preview(k)]);
  if (j >= 0) it.push(['Add after selection', '', () => insert(k, j + 1)]);
  it.push(['Add to end', '', () => insert(k, blocks.length)]);
  it.push(['Add at start', '', () => insert(k, 0)]);
  const dm = binDelItems(k);
  if (dm.length) it.push(null, ...dm);
  openCtx(e.clientX, e.clientY, it);
});
/* Deleting from Browse. A saved clip (ed:/co:, a cut or a shaped/collected recipe) only exists through likes and playlists,
   so deleting it takes it out of all of them and out of the library. An original recording is never deleted: in a playlist
   view it leaves that playlist; in Liked it leaves Liked and every playlist (a playlist riff is always liked too). */
const isSaved = k => /^(ed|co):/.test(k);
function binDelItems(k) {
  if ($('#tour')) return [];
  const it = [],
    v = bf.list,
    l = favs.lists.find(x => x.id === v),
    inAny = isLiked(k) || favs.lists.some(x => x.keys.includes(k));
  if (l && l.keys.includes(k)) it.push(['Remove from ' + l.name, 'Delete', () => binUnlist(k, l)]);
  if (isSaved(k) && inAny) it.push(['Delete saved clip…', l ? '' : 'Delete', () => binDelSaved(k)]);
  else if (!isSaved(k) && v === 'liked' && inAny)
    it.push(['Remove from Liked and playlists', 'Delete', () => binUnlike(k)]);
  return it;
}
function binUnlist(k, l) {
  const i = l.keys.indexOf(k);
  if (i < 0) return;
  l.keys.splice(i, 1);
  favChanged();
  toast('Removed from ' + l.name);
}
function binUnlike(k) {
  const n = favs.lists.filter(x => x.keys.includes(k)).length;
  favs.liked = favs.liked.filter(x => x !== k);
  for (const x of favs.lists) x.keys = x.keys.filter(y => y !== k);
  favChanged();
  toast('Removed from Liked' + (n ? ' and ' + n + ' playlist' + (n > 1 ? 's' : '') : ''));
}
function binDelSaved(k) {
  const r = riffs.get(k),
    nm = r?.label || 'this clip',
    ls = favs.lists.filter(x => x.keys.includes(k)).map(x => x.name);
  confirmBox(
    'Delete "' + nm + '"?',
    'This saved clip comes out of Liked' +
      (ls.length ? ' and ' + ls.join(', ') : '') +
      ', for the whole band. The original recording stays.',
    'Delete',
    () => {
      if (pv?.k === k) stopPv();
      favs.liked = favs.liked.filter(x => x !== k);
      for (const x of favs.lists) x.keys = x.keys.filter(y => y !== k);
      if (!blocks.some(b => b.key === k) && aud?.o?.key !== k) riffs.delete(k);
      favChanged();
      toast('Deleted "' + nm + '"');
    }
  );
}
