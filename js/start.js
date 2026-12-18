/* Start-up: load saved state, Welcome back, service worker. Runs last.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- start ---------- */
let st = null;
try {
  st = JSON.parse(localStorage.getItem(LS));
} catch (e) {}
if (st?.favs)
  favs = {
    liked: [],
    lists: (st.favs.lists || [])
      .filter(l => l && l.id)
      .map(l => ({ id: String(l.id), name: String(l.name || 'Playlist'), keys: (l.keys || []).map(String), at: shAt(l) }))
  };
loadBallot();
if (st && st.opt) Object.assign(opt, st.opt);
setTMode(opt.tmode || 'move');
setTab();
$('#tabR').onclick = () => {
  songsShut();
};
$('#fltB').onclick = () => {
  if (!ms.size) {
    opt.flt = true;
    setTab();
    if (!TOUCH()) $('#q').focus({ preventScroll: true });
    return;
  }
  /* Browse: the row is always there, the magnifier just goes to the search box */ opt.flt = !opt.flt;
  setTab();
  save();
  if (opt.flt)
    tipOnce(
      'search',
      '#bhB',
      'Search or filter, then pick a riff from the list. The dice only roll from what it shows.'
    );
  if (opt.flt) {
    qShow(true);
    if (!TOUCH()) $('#q').focus({ preventScroll: true });
  }
};
opt.countIn = false;
opt.ring = false;
opt.autoFit = true;
if (st && st.songs)
  for (const k in st.songs) {
    const v = st.songs[k];
    songs[Array.isArray(v) ? 'l' + k : k] = clean(Array.isArray(v) ? { name: k, blocks: v, riffs: [] } : v);
  }
if (st && st.bfix && typeof st.bfix === 'object')
  for (const k in st.bfix) {
    const v = +st.bfix[k];
    if (v > 0 && v <= 256) bfix[k] = v;
  }
if (st && st.tmfix && typeof st.tmfix === 'object')
  for (const k in st.tmfix) {
    const v = tmClean(st.tmfix[k]);
    if (v.length) tmfix[k] = v;
  }
if (st && st.tfix && typeof st.tfix === 'object')
  for (const k in st.tfix) {
    const v = +st.tfix[k];
    if (v >= 20 && v <= 400) tfix[k] = v;
  }
if (st && st.pps) pps = st.pps;
if (st && st.songNotes) songNotes = st.songNotes;
$('#songNotes').value = songNotes;
if (st && st.songName) $('#songName').value = st.songName;
if (st && st.loadedId && songs[st.loadedId]) loadedId = st.loadedId;
const real = st && st.riffs && st.riffs.some(r => !r.demo);
if (real) {
  for (const r of st.riffs)
    if (!r.demo) riffs.set(r.key, { ...r, buf: null, ...(isCn(r.key) ? { lazy: r.key } : edBits(r.key)) });
} else makeDemo();
try {
  navigator.storage?.persist?.();
} catch (e) {}
if (st && st.blocks) blocks = st.blocks.filter(b => riffs.has(b.key)).map(b => ({ ...b, id: nid++ }));
if (!blocks.length && !real) {
  blocks = [
    ['riff 1 64 bpm', 1],
    ['riff 2 64 bpm', 2],
    ['110bpm riff 1', 2],
    ['115bpm riff 2', 2],
    ['115bpm riff 3', 1],
    ['riff 3 150 bpm', 2],
    ['riff 1 64 bpm', 1]
  ].map(([k, reps]) => ({ id: nid++, key: k, reps, locked: false }));
  blocks[0].locked = true;
}
$('#zoom').value = pps;
renderLists();
all();
fit();
startFolder();
gdStart();
shStart();
/* on load: ask to carry on or start fresh; with nothing to carry on, start fresh (once real riffs are in, if only demos so far) */
{
  const viaLink = /song=RIFF/.test(location.hash),
    had = real && blocks.length > 0,
    /* first visit on this browser (no saved track, tour never run): the tour starts by itself; skipping it rolls a fresh track */
    firstTour = !had && !localStorage.getItem('riffArranger.toured'),
    fresh = () => {
      newTrack();
      openBrowse();
    };
  openBrowse();
  if (!viaLink) {
    if (had) {
      const nm = (loadedId && songs[loadedId]?.name) || $('#songName').value.trim();
      tourAfter = () => {
        choiceBox(
          'Welcome back',
          'Keep working on ' +
            (nm ? '"' + nm + '"' : 'the track you had open') +
            ', or start a new track? (Your saved songs stay in Songs either way.)',
          'Keep going',
          'New track',
          () => {},
          () => newTrack()
        );
        $('#askDlg').classList.add('mid');
        $('#askTour').hidden = false;
      };
      tourAfter();
    } else if (real && !firstTour) newTrack();
    else if (real) tour(fresh);
    else {
      let done = false,
        tm = 0;
      const go = force => {
        if (done || ![...riffs.values()].some(r => !r.demo)) return;
        /* first visit: wait (up to 10 s) for Jack's Riff 1, which the tour starts on */
        if (
          firstTour &&
          !force &&
          ![...riffs.values()].some(r => r.num === 1 && !r.demo && whoOf(r) === 'Jack' && hasA(r))
        ) {
          if (!tm)
            tm = setTimeout(() => {
              try {
                go(true);
              } catch (e) {}
            }, 10000);
          return;
        }
        done = true;
        clearTimeout(tm);
        if (firstTour) {
          tour(fresh);
          return;
        }
        if (!blocks.some(b => !riffs.get(b.key)?.demo)) newTrack();
      };
      const _g = gdAdd,
        _f = addFiles;
      gdAdd = async function () {
        const v = await _g.apply(this, arguments);
        try {
          go();
        } catch (e) {}
        return v;
      };
      addFiles = async function () {
        const v = await _f.apply(this, arguments);
        try {
          go();
        } catch (e) {}
        return v;
      };
    }
  }
}
hashSong();
const memberDlg = $('#memberDlg');
memberDlg.oncancel = e => {
  if (!me) e.preventDefault();
};
memberDlg.onkeydown = e => e.stopPropagation();
memberDlg.onclick = e => {
  const name = e.target.closest('button')?.value;
  if (!FOLDERS.includes(name)) return;
  memberDlg.close();
  selectMember(name);
};
if (!me) memberDlg.showModal();
if (location.protocol === 'https:' && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
