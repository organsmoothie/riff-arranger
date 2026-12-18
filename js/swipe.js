/* Blind listening session. Only the vote API persists changes. */
const swipeDlg = $('#swipeDlg'), swipeWave = $('#swipeWave');
let swipeDeck = [], swipeHistory = [], swipeKey, swipeDrag, swipeOffset;

function swipeEligible(k) {
  const r = riffs.get(k);
  return r && !r.demo && !isCn(k) && !k.startsWith('ed:') && !myVotes[k] && hasA(r) && offOk(r);
}

$('#swipeOpen').onclick = () => {
  if (!me || swipeDlg.open) return;
  stop();
  stopPv();
  ac().resume();
  swipeDeck = [...riffs.keys()].filter(swipeEligible);
  for (let i = swipeDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [swipeDeck[i], swipeDeck[j]] = [swipeDeck[j], swipeDeck[i]];
  }
  swipeHistory = [];
  swipeDlg.showModal();
  dealSwipe();
};

function dealSwipe(restore) {
  resetSwipeDrag();
  stopPv();
  swipeOffset = 0;
  swipeWave.style.removeProperty('--position');
  // A sync or library refresh can change eligibility while the deck is open.
  swipeKey = restore || swipeDeck.pop();
  while (!restore && swipeKey && !swipeEligible(swipeKey)) swipeKey = swipeDeck.pop();
  if (swipeKey) preview(swipeKey);
  renderSwipe();
  // Replay the deal-in animation for each new card.
  swipeWave.classList.remove('deal');
  void swipeWave.offsetWidth;
  swipeWave.classList.add('deal');
}

function renderSwipe() {
  const r = riffs.get(swipeKey), last = swipeHistory.at(-1);
  $('#swipeUndo').disabled = !last;
  const marks = last?.vote ? voteMarks(last.key) : '';
  $('#swipeResult').innerHTML = marks ? 'Previous ' + marks : '';
  for (const id of ['#swipeLeft', '#swipeSkip', '#swipeRight']) $(id).disabled = !r;
  swipeWave.disabled = !r;
  swipeWave.innerHTML = r ? wave(r, false) + '<span class="swStamp" aria-hidden="true"></span>' : '';
  const active = !!(pv || pvWant);
  swipeWave.setAttribute('aria-label', active ? 'Pause preview' : 'Play preview');
  $('#swipeStatus').textContent = !r ? 'No more recordings to play' :
    pvWant ? 'Loading…' : pv ? 'Tap to pause' : 'Tap to play';
}

function swipeChoose(vote) {
  if (!swipeKey || !swipeDlg.open) return;
  const key = swipeKey, previous = myVotes[key] || 0;
  if (vote) {
    setVote(key, vote);
    if (myVotes[key] !== vote) return;
  }
  swipeHistory.push({ key, vote, previous });
  dealSwipe();
}

$('#swipeUndo').onclick = () => {
  const last = swipeHistory.at(-1);
  if (!last) return;
  if (last.vote) {
    setVote(last.key, last.previous);
    if ((myVotes[last.key] || 0) !== last.previous) return;
  }
  swipeHistory.pop();
  if (swipeKey) swipeDeck.push(swipeKey);
  dealSwipe(last.key);
};
$('#swipeLeft').onclick = () => swipeChoose(-1);
$('#swipeRight').onclick = () => swipeChoose(1);
$('#swipeSkip').onclick = () => swipeChoose(0);

function toggleSwipeAudio() {
  if (!swipeKey) return;
  if (pv || pvWant) {
    if (pv) swipeOffset = Math.max(0, ac().currentTime - pv.t0) % pv.len;
    stopPv();
    renderSwipe();
  } else preview(swipeKey, swipeOffset);
}

function resetSwipeDrag() {
  swipeDrag = null;
  swipeWave.style.transform = '';
  swipeWave.style.removeProperty('--pull');
  delete swipeDlg.dataset.lean;
  $('#swipeLeft').classList.remove('on');
  $('#swipeRight').classList.remove('on');
}
swipeWave.onpointerdown = e => {
  if (!e.isPrimary || e.button || !swipeKey) return;
  swipeWave.setPointerCapture(e.pointerId);
  swipeDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
};
function swipeDirection(dx, dy) {
  return Math.abs(dx) > Math.max(Math.abs(dy), Math.min(100, swipeWave.clientWidth * 0.2))
    ? Math.sign(dx) : 0;
}
swipeWave.onpointermove = e => {
  if (e.pointerId !== swipeDrag?.id) return;
  const dx = e.clientX - swipeDrag.x, dy = e.clientY - swipeDrag.y;
  if (Math.hypot(dx, dy) > 9) swipeDrag.moved = true;
  const direction = swipeDirection(dx, dy);
  swipeWave.style.transform = 'translateX(' + dx + 'px) rotate(' + Math.max(-6, Math.min(6, dx / 40)) + 'deg)';
  // --pull runs 0 to 1 as the card nears the vote threshold; colours and the stamp follow it.
  const reach = Math.max(1, Math.min(100, swipeWave.clientWidth * 0.2));
  swipeWave.style.setProperty('--pull', Math.min(1, Math.abs(dx) / reach).toFixed(3));
  if (Math.abs(dx) > 9) swipeDlg.dataset.lean = dx > 0 ? 'like' : 'nope';
  else delete swipeDlg.dataset.lean;
  $('#swipeLeft').classList.toggle('on', direction < 0);
  $('#swipeRight').classList.toggle('on', direction > 0);
};
swipeWave.onpointerup = e => {
  if (e.pointerId !== swipeDrag?.id) return;
  const dx = e.clientX - swipeDrag.x, dy = e.clientY - swipeDrag.y;
  const tap = !swipeDrag.moved && Math.hypot(dx, dy) <= 9;
  resetSwipeDrag();
  const direction = swipeDirection(dx, dy);
  if (direction) swipeChoose(direction);
  else if (tap) toggleSwipeAudio();
};
swipeWave.onlostpointercapture = swipeWave.onpointercancel = resetSwipeDrag;
// Keyboard and assistive clicks have no pointer sequence.
swipeWave.onclick = e => {
  if (!e.detail) toggleSwipeAudio();
};
swipeDlg.onkeydown = e => {
  e.stopPropagation();
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  if (!e.repeat) swipeChoose(e.key === 'ArrowLeft' ? -1 : 1);
};
$('#swipeClose').onclick = () => {
  swipeDlg.close();
  resetSwipeDrag();
  stopPv();
  swipeDeck = [];
  swipeHistory = [];
  swipeKey = null;
};
swipeDlg.oncancel = e => {
  e.preventDefault();
  $('#swipeClose').click();
};
