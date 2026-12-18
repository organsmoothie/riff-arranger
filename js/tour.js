/* New song, choice prompt, the spotlight tour, one-off tips, opening view, fresh track.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* new song: name it, roll a fresh arrangement (a new running order, whatever the dice mode) and save it under that name */
$('#newSong').onclick = () =>
  askFolder(
    'New song',
    'Name the new song and pick its folder. The timeline gets a fresh roll of the dice to start from.',
    'Song ' + (listSongs().length + 1),
    (v, f) => {
      v = v.trim().slice(0, 60);
      if (!v || !riffs.size) return;
      opt.songFolder = f;
      stop();
      const md = opt.mode;
      opt.mode = 'new';
      loadedId = null;
      try {
        randomise();
      } finally {
        opt.mode = md;
      }
      songNotes = '';
      $('#songNotes').value = '';
      $('#songName').value = v;
      setSel(null);
      cursor = 0;
      const id = 'l' + Date.now().toString(36);
      songs[id] = payload(v);
      loadedId = id;
      all();
      save();
      renderSongs();
      fit();
      toast('New song "' + v + '"');
    }
  );
$('#codeGo').onclick = () => importCode($('#codeTxt').value);
$('#codeClose').onclick = () => {
  $('#codeDlg').hidden = true;
};
$('#askClose').onclick = () => {
  $('#askDlg').hidden = true;
};
/* two-way choice on the same prompt: ok is the filled button (Enter), alt the quiet one; × does nothing */
function choiceBox(title, help, ok, alt, okCb, altCb) {
  confirmBox(title, help, ok, okCb);
  const a = $('#askAlt');
  a.textContent = alt;
  a.hidden = false;
  a.onclick = () => {
    $('#askDlg').hidden = true;
    altCb();
  };
}
/* spotlight tour, opened by ? on the Welcome back prompt. Four parts, each a run of small "try it" steps: doing the thing moves on (Next skips it).
   Wording follows the device. The dim layer has holes over the target and any open prompt or menu, and clicks go through the holes.
   Everything done during the tour is put back at the end (timeline and undo history), so it's a sandbox. */
let tourAfter = null;
function tour(after) {
  if ($('#tour')) return;
  {
    const ids =
      !tour.dl && GD.synced && navigator.onLine !== false
        ? pfMissing().filter(id => GD.cfg.pre !== true || !pfOkd(id))
        : []; /* ask once before step one to save every riff, unless they're all on the device */
    if (ids.length) {
      tour.dl = 1;
      pfAsked = true;
      const n = ids.length,
        sz = pfSize(ids);
      let w = 0,
        gone = 0;
      const on = () => {
        if (gone) return;
        gone = 1;
        clearInterval(w);
        tour(after);
      };
      setTimeout(() => {
        choiceBox(
          'Download all the riffs first?',
          n +
            ' riff' +
            (n === 1 ? '' : 's') +
            (sz ? ', ' + sz : '') +
            ' still to download. Then every riff starts instantly, even offline. It runs in the background while you do the tour.',
          'Download all',
          'Not now',
          () => {
            GD.cfg.pre = true;
            pfOk(ids);
            pfFill();
            on();
          },
          on
        );
        w = setInterval(() => {
          if ($('#askDlg').hidden) on();
        }, 300);
      }, 0);
      return;
    }
    tour.dl = 0;
  }
  const T = TOUCH(),
    pn = $('#pane'),
    dlg = $('#askDlg'),
    q = s => document.querySelector(s),
    qa = s => [...document.querySelectorAll(s)],
    isSheet = () => matchMedia(PHONE).matches;
  const was = {
    snap: snap(),
    u: undo.length,
    redo: redo.slice(),
    tab: opt.tab,
    open: pn.classList.contains('open'),
    q: $('#q').value,
    lid: loadedId,
    notes: songNotes,
    name: $('#songName').value
  };
  dlg.hidden = true;
  $('#tip1')?.remove();
  stop();
  audRevert();
  rpl = null;
  try {
    localStorage.setItem('riffArranger.toured', '1');
  } catch (e) {}
  qShow(false);
  opt.flt = false;
  newTrack();
  {
    /* the first riff is always Riff 1 from Jack's riffs, played as recorded, so every tour starts the same */ const all0 =
        [...riffs.values()]
          .filter(r => !/^(cn|co|ed):/.test(r.key))
          .sort(
            (x, y) =>
              (x.demo ? 1 : 0) - (y.demo ? 1 : 0) ||
              (hasA(x) ? 0 : 1) - (hasA(y) ? 0 : 1) ||
              (x.num || 999) - (y.num || 999) ||
              x.key.localeCompare(y.key)
          ),
      r = all0.find(r => r.num === 1 && whoOf(r) === 'Jack') || all0.find(r => r.num === 1) || all0[0];
    /* always exactly one riff: Jack's Riff 1 if it's there, else the nearest thing (any Riff 1, then the lowest-numbered riff), whatever the dice rolled */
    blocks = r ? [{ id: nid++, key: r.key, reps: 1, locked: false }] : [];
    cursor = 0;
    setSel(null);
    all();
  } /* only Riff 1 until you add riffs; the big dice fills the rest */ /* the tour works on a fresh roll; the user's track comes back at the end */
  const bstr = () => JSON.stringify(blocks.map(b => [b.id, b.key, b.reps, b.gap, b.off, b.cl, b.ph])),
    tstr0 = () => JSON.stringify(blocks.map(b => b.bpm)),
    sstr = () => JSON.stringify(blocks.map(b => b.sec));
  const openSheet = t => {
      setTab(t);
      if (isSheet()) pn.classList.add('open');
    },
    shut = () => pn.classList.remove('open');
  const needSel = () => {
    if (!blocks.some(b => b.id === sel) && blocks.length) {
      setSel(blocks[0].id);
      all();
    }
  };
  const R = () => {
      needSel();
      setTab();
      if (isSheet()) pn.classList.add('open');
    },
    UL = () => {
      if (!blocks.some(b => !b.locked)) {
        const k =
          [...riffs.keys()].find(x => !x.startsWith('co:') && !riffs.get(x).demo) ||
          [...riffs.keys()].find(x => !x.startsWith('co:'));
        if (k) {
          putRiff(k, songLen(), opt.grid);
          all();
        }
      }
    },
    FR = () => {
      if (!blocks.some(b => b.id === freshId)) addEndOpen();
      else if (sel !== freshId) {
        setSel(freshId);
        ms = new Set([freshId]);
        all();
      }
    },
    RL = () => {
      freshId = null;
      /* from here the riff is in the song: the dice tries riffs with ✕ / ✓ */ if (
        !blocks.some(b => b.id === sel) &&
        blocks.length
      ) {
        qShow(false);
        setSel(blocks.at(-1).id);
        all();
      }
      setTab();
      if (isSheet()) pn.classList.add('open');
    },
    B = () => {
      if (ms.size) {
        setSel(null);
        all();
      }
      opt.flt = true;
      setTab();
      if (isSheet()) pn.classList.add('open');
    };
  const tt = tapTxt,
    lst = () => !$('#strip').hidden && !!$('#strip .lrow');
  const dph = s => {
    if (!s) return 0;
    if (aud) {
      s.rolled = true;
      s.dec = false;
      s.k0 ??= aud.o.key;
    } else if (s.rolled) s.dec = true;
    /* ✓ or ✕ pressed: the step moves on to the lock */ if (
      !aud &&
      s.rolled &&
      !s.used &&
      blocks.find(b => b.id === sel)?.key !== s.k0
    )
      s.used = true;
    /* kept a new riff (Use ✓, Enter or another edit) */ return blocks.find(b => b.id === sel)?.locked
      ? 2
      : aud
        ? 1
        : s.used
          ? 3
          : s.rolled
            ? 1
            : 0;
  }; /* dice step phase: 0 play+dice, 1 trying (undo, Use, ✕), 3 kept with Use ✓ (heart, lock), 2 locked (→) */
  /* steps: h title, t text, el targets, prep, done: {click:selector} | {ev:'input'|'change', on:selector} | {ok:()=>bool}; skipIf */
  const lk = () => !!blocks.find(b => b.id === sel)?.locked,
    sb0 = () => blocks.find(b => b.id === sel),
    blk = () => (sel != null ? '.blk[data-id="' + sel + '"]' : '#none');
  const svR = () => (pl.k && riffs.get(pl.k)) || null,
    pl = {},
    FRb = () => blocks.find(b => b.id === pl.fr) || null,
    plI = () => favs.lists.find(l => /^interludes$/i.test(l.name.trim())),
    plIn = () => {
      const l = plI(),
        k = q('#sel [data-fav]')?.dataset.fav;
      return !!(l && k && l.keys.includes(k));
    }; /* the Interludes playlist step: adding a riff that's already there does nothing */
  const tgt = s => (s.bp * 2 <= 400 ? s.bp * 2 : s.bp / 2),
    near = s => {
      const b = sb0();
      return !!b && Math.abs(eb(b) - tgt(s)) < 0.5;
    };
  const CI = n => () => {
    const it = $('#ctx').hidden ? null : $('#ctx')._items,
      k = it ? it.findIndex(x => x && n.test(x[0].trim())) : -1;
    return k >= 0 ? '#ctx button[data-i="' + k + '"]' : '#none';
  }; /* a menu item, by its label, as a step target */
  const P = [
    {
      name: 'Shape',
      steps: [
        {
          h: 'Select a riff',
          t: tt('Click the first riff to select it.', 'Tap the first riff to select it.'),
          el: [() => (blocks[0] ? '.blk[data-id="' + blocks[0].id + '"]' : '#tlScroll')],
          at: 'right',
          prep: () => {
            shut();
            setSel(null);
            all();
          },
          done: { ok: () => sel != null }
        },
        {
          h: 'Play it',
          t: 'Press play to hear it.',
          el: [blk, '#bPlay'],
          at: 'right',
          prep: R,
          done: { ok: () => !!playing }
        },
        {
          h: 'Make it longer',
          t: tt('Click the bar length, then ×2.', 'Tap the bar length, then ×2.'),
          el: [blk, '#bLen', '#pPop [data-a="Ld"]'],
          at: 'right',
          prep: R,
          done: {
            ok: s => {
              const b = sb0(),
                d = !!b && nbt(b) >= 2 * s.nb - 0.01;
              if (d && pPop._k === 'len') pPop.hidden = true;
              return d;
            }
          }
        },
        {
          h: 'Time stretch',
          t: s =>
            near(s)
              ? 'Stretched. It plays at the new tempo.'
              : s.bp * 2 <= 400
                ? tt(
                    'Click the tempo, then ×2 to play it twice as fast.',
                    'Tap the tempo, then ×2 to play it twice as fast.'
                  )
                : tt(
                    'Click the tempo, then ×½ to play it at half speed.',
                    'Tap the tempo, then ×½ to play it at half speed.'
                  ),
          el: [blk, '#tNum', () => '#pPop [data-a="' + (st.s.bp * 2 <= 400 ? 'Td' : 'Th') + '"]'],
          at: 'right',
          prep: R,
          done: {
            ok: s => {
              const d = near(s);
              if (d) pPop.hidden = true;
              return d;
            }
          }
        },
        {
          h: 'Trim it',
          t: 'Hold the red end line in the mini timeline, then drag it to the glowing line to cut the riff in half.',
          el: [blk, '#sel .zv .ze'],
          at: 'right',
          fl: 1,
          prep: () => {
            R();
            const b = sb0();
            if (b && !pl.nb) pl.nb = nbt(b);
            pl.tg = Math.max(1, Math.round(pl.nb / 2));
          },
          tick: () => {
            /* while the end line is held it stops pulsing and a pulsing line shows where to drop it; let go anywhere else and it pulses again */
            const h = zvHeld || !!q('#sel .zv .hold,#sel .zv .armed'),
              ze = q('#sel .zv .ze'),
              o = ZV.r.o;
            document.documentElement.classList.toggle('zvh', !!h);
            let g = q('.ztg');
            if (!h || !ze || !o || !pl.tg) {
              g?.remove();
              return;
            }
            if (!g || g.parentNode !== ze.parentNode) {
              g?.remove();
              g = document.createElement('u');
              g.className = 'ztg';
              ze.parentNode.appendChild(g);
            }
            g.style.left = (o.sec(pl.tg) / (o.s1 - o.s0)) * 100 + '%';
          },
          done: {
            ok: () => {
              const b = sb0();
              return !!b && !!pl.tg && !zvHeld && Math.abs(nbt(b) - pl.tg) <= 0.26;
            }
          }
        },
        {
          h: 'Lock it',
          t: 'Lock it so the dice leave it alone.',
          el: [blk, '#bLock'],
          at: 'right',
          prep: R,
          done: { ok: lk }
        },
        {
          h: 'Save it to a playlist',
          t: () =>
            tt('Right-click the heart, then pick Interludes.', 'Hold the heart, then pick Interludes.'),
          el: [
            blk,
            '#sel [data-fav]',
            () => {
              const it = $('#ctx').hidden ? null : $('#ctx')._items,
                n = it ? it.findIndex(x => x && /Interludes$/i.test(x[0].trim())) : -1;
              return n >= 0 ? '#ctx button[data-i="' + n + '"]' : '#none';
            }
          ],
          at: 'right',
          prep: () => {
            R();
            if (!plI()) {
              favs.lists.push({ id: 'p' + Date.now().toString(36), name: 'Interludes', keys: [] });
              favChanged();
            }
            pl.t0 = Date.now();
            pl.k = q('#sel [data-fav]')?.dataset.fav;
          },
          done: {
            ok: () => {
              const d = (toggleIn.t || 0) > pl.t0 && plIn();
              if (d) pl.k = q('#sel [data-fav]')?.dataset.fav;
              return d;
            }
          }
        }
      ]
    },
    {
      name: 'Add',
      steps: [
        {
          h: 'Add a riff',
          t: tt(
            'Click the big + at the end of the timeline. It adds a riff and opens the riff list.',
            'Tap the big + at the end of the timeline. It adds a riff and opens the riff list.'
          ),
          el: ['#addEnd'],
          prep: () => {
            shut();
            if (playing) stop();
            stopPv();
            /* no filters, so + adds Riff 1 and the list shows everything */ bf.list = 'all';
            bf.t = 'all';
            bf.q = '';
            $('#q').value = '';
            opt.who = 'all';
            const w = $('#whoSel');
            if (w) w.value = 'all';
            if (sel != null || ms.size) setSel(null);
            renderLists();
            setTab();
            all();
            pl.ids = new Set(blocks.map(b => b.id));
            pl.fr = null;
            requestAnimationFrame(() => {
              const sc = $('#tlScroll');
              sc && sc.scrollTo({ left: sc.scrollWidth });
            });
          },
          done: {
            ok: () => {
              const b = blocks.find(x => !pl.ids?.has(x.id));
              if (b && !pl.fr) pl.fr = b.id;
              return !!b;
            }
          }
        },
        {
          h: 'Your playlists',
          t: tt('Click the heart, then Interludes.', 'Tap the heart, then Interludes.'),
          el: [
            '#tabR',
            '#listFace',
            () => {
              const it = $('#ctx').hidden ? null : $('#ctx')._items,
                n = it ? it.findIndex(x => x && /^Interludes · /i.test(x[0].trim())) : -1;
              return n >= 0 ? '#ctx button[data-i="' + n + '"]' : '#none';
            }
          ],
          box: '#pane',
          fl: 1,
          prep: () => {
            shut();
            if (playing) stop();
            /* the new riff stays selected, the filter row open so the heart shows */ const f = FRb();
            if (f && sel !== f.id) setSel(f.id);
            opt.flt = true;
            renderLists();
            setTab();
            all();
            qShow(true);
            if (isSheet()) pn.classList.add('open');
          },
          skipIf: () => !plI(),
          done: { ok: () => bf.list === plI()?.id }
        },
        {
          h: 'Pick your riff',
          t: () => {
            const r = svR();
            return r
              ? tt(
                  'Click ' + r.label + ', the riff you saved, to hear it in your new slot.',
                  'Tap ' + r.label + ', the riff you saved, to hear it in your new slot.'
                )
              : tt('Click a riff to hear it in your new slot.', 'Tap a riff to hear it in your new slot.');
          },
          el: ['#tabR', () => (svR() ? '#strip .lrow[data-go="' + CSS.escape(pl.k) + '"]' : '#strip')],
          box: '#pane',
          prep: () => {
            const f = FRb();
            if (f && sel !== f.id) setSel(f.id);
            bk = f ? f.key : bk;
            pl.bk = bk;
            if (!opt.flt) {
              opt.flt = true;
              setTab();
            }
            if (svR() && !shown.includes(pl.k)) {
              bf.list = 'all';
              renderLists();
              renderBin();
            }
            qShow(true);
            if (isSheet()) pn.classList.add('open');
            requestAnimationFrame(
              () =>
                svR() &&
                q('#strip .lrow[data-go="' + CSS.escape(pl.k) + '"]')?.scrollIntoView({ block: 'center' })
            );
          },
          done: {
            ok: () => {
              const k = pv?.k || pvWant;
              return svR() ? bk === pl.k || k === pl.k : bk !== pl.bk || !!k;
            }
          }
        },
        {
          h: 'Try others',
          t: tt(
            'Roll the dice or click other riffs to try them in the slot. Click + on the one you like to keep it.',
            'Roll the dice or tap other riffs to try them in the slot. Tap + on the one you like to keep it.'
          ),
          el: ['#tabR', '#bDice', '#strip', '#lane', '#strip .lrow.cur [data-add]'],
          box: '#pane',
          fl: 1,
          prep: () => {
            const f = FRb();
            if (f && sel !== f.id) setSel(f.id);
            if (bf.list !== 'all') {
              bf.list = 'all';
              renderLists();
              renderBin();
            }
            /* the playlist may hold only your riff: try them all */ if (!opt.flt) {
              opt.flt = true;
              setTab();
            }
            qShow(true);
            pl.n = blocks.length;
            if (isSheet()) pn.classList.add('open');
          },
          done: { ok: () => !opt.flt || blocks.length > pl.n }
        } /* + keeps it and closes the list; a drag adds another */,
        {
          h: 'Lock it',
          t: 'Lock it to keep it.',
          el: ['#tabR', '#bLock'],
          box: '#pane',
          fl: 1,
          prep: () => {
            stopPv();
            const b =
              blocks.find(x => x.id === sel && !pl.ids?.has(x.id)) ||
              blocks.filter(x => !pl.ids?.has(x.id)).at(-1) ||
              blocks.filter(x => !x.locked).at(-1);
            if (b && sel !== b.id) {
              setSel(b.id);
            }
            opt.flt = false;
            qShow(false);
            setTab();
            all();
            if (isSheet()) pn.classList.add('open');
          },
          done: { ok: () => lk() }
        }
      ]
    },
    {
      name: 'Build a song',
      steps: [
        {
          h: 'Duplicate',
          t: tt('Press duplicate to copy the unlocked riff.', 'Tap duplicate to copy the unlocked riff.'),
          el: ['#bDup'],
          box: '#pane',
          prep: () => {
            shut();
            setTMode('move');
            UL();
            const u = blocks.filter(b => !b.locked).at(-1);
            if (u && sel !== u.id) {
              setSel(u.id);
              all();
            }
            pl.ids = new Set(blocks.map(b => b.id));
            if (isSheet()) pn.classList.add('open');
          },
          done: { ok: () => blocks.some(b => !pl.ids?.has(b.id)) }
        },
        {
          h: 'Move it',
          t: tt(
            'Drag the copy somewhere else on the timeline.',
            "This is the tools button. It's on Move, so you can drag riffs around. Hold the copy, then drag it away."
          ),
          el: [
            () => {
              const b = blocks.find(x => !pl.ids?.has(x.id));
              return b ? '.blk[data-id="' + b.id + '"]' : '#none';
            },
            '#tmode'
          ],
          fl: 1,
          prep: () => {
            setTMode('move');
            const b = blocks.find(x => !pl.ids?.has(x.id));
            if (!b) {
              pl.mv = null;
              return;
            }
            pl.mv = b.id;
            pl.mb = layout().L[blocks.indexOf(b)].bt;
          },
          skipIf: () => !blocks.some(b => !pl.ids?.has(b.id)),
          done: {
            ok: () => {
              const i = blocks.findIndex(b => b.id === pl.mv);
              return i < 0 || (!down && Math.abs(layout().L[i].bt - pl.mb) > 0.01);
            }
          }
        },
        {
          h: 'Tools',
          t: 'Tap the tools button and switch to Cut.',
          el: ['#tmode'],
          skipIf: () => !TOUCH(),
          prep: () => {
            shut();
            setTMode('move');
            UL();
            if (sel != null) setSel(null);
            all();
            if (isSheet()) pn.classList.add('open');
          },
          done: { ok: () => opt.tmode === 'cut' }
        },
        {
          h: 'Cut a riff',
          t: tt(
            'Hold Alt and click the unlocked riff to cut it in two.',
            'Tap the unlocked riff to cut it in two.'
          ),
          el: [
            () =>
              blocks
                .filter(b => !b.locked)
                .map(b => '.blk[data-id="' + b.id + '"]')
                .join(',') || '#none'
          ],
          prep: () => {
            UL();
            if (opt.tmode !== 'cut') setTMode('cut');
            pl.un = blocks.filter(b => !b.locked).length;
          },
          done: { ok: () => blocks.filter(b => !b.locked).length > pl.un }
        },
        {
          h: 'Select tool',
          t: 'Cut goes back to Move after one cut. Tap the tools button until it shows Select.',
          el: ['#tmode'],
          skipIf: () => !TOUCH(),
          prep: () => {
            if (isSheet()) pn.classList.add('open');
          },
          done: { ok: () => opt.tmode === 'sel' }
        },
        {
          h: 'Select your locked riffs',
          t: tt(
            'Click your first locked riff, then Shift+click the last one.',
            'Drag across your locked riffs to select them.'
          ),
          el: ['#lane'],
          prep: () => {
            if (TOUCH() && opt.tmode !== 'sel') setTMode('sel');
            setSel(null);
            all();
          },
          done: {
            ok: () => {
              const k = blocks.filter(b => b.locked);
              return k.length > 0 && k.every(b => ms.has(b.id)) && !down;
            }
          }
        },
        {
          h: 'Make a section',
          t: tt('Click + Section and name it.', 'Tap + Section and name it.'),
          el: ['#secLane [data-addsec]', '#askDlg'],
          prep: () => {
            const k = blocks.filter(b => b.locked);
            if (k.length && !k.every(b => ms.has(b.id))) {
              const a = blocks.indexOf(k[0]),
                z = blocks.indexOf(k.at(-1));
              ms = new Set(blocks.slice(a, z + 1).map(b => b.id));
              sel = k.at(-1).id;
              all();
            }
          },
          done: { ok: () => secSpans().length > 0 && $('#askDlg').hidden }
        },
        {
          h: 'The big dice',
          t: 'Fills out the rest of the song. Locked riffs stay.',
          el: ['#go', '#rndPop'],
          prep: () => {
            shut();
            setTMode('move');
          },
          done: { click: '#go' }
        },
        {
          h: 'Songs',
          t: 'Save or share your track here, after the tour.',
          el: ['.top .sbh', '#songBar', '#songTog'],
          prep: shut,
          done: { click: '#songTog' }
        },
        {
          h: 'Google Drive',
          t: tt(
            "The band's riffs come from Google Drive. Click it any time to check for new ones. Press → to go on.",
            "The band's riffs come from Google Drive. Tap it any time to check for new ones. Tap → to go on."
          ),
          el: ['#gdBtn'],
          prep: () => {
            shut();
            songsShut();
          },
          done: {}
        },
        {
          h: 'Export your track',
          t: tt(
            'Click ⋯, then Export audio (MP3). The tempo map (MIDI) for your DAW is in there too.',
            'Tap ⋯, then Export audio (MP3). The tempo map (MIDI) for your DAW is in there too.'
          ),
          el: ['#expBtn', CI(/^Export audio/), CI(/^Export tempo map/), '#wavBtn', '#mapBtn'],
          fl: 1,
          prep: () => {
            shut();
            songsShut();
          },
          done: { click: '#wavBtn' }
        }
      ]
    }
  ];
  const LOOP = new Set(['Shape']); /* parts on one riff: it slides left and play loops it */
  const TABS = { Shape: '#tabR' }; /* light the tab name so it's clear which box you're in */
  const flat = [];
  P.forEach((p, pi) =>
    p.steps.forEach((s, si) =>
      flat.push({
        ...s,
        el: TABS[p.name] ? [TABS[p.name], ...s.el] : s.el,
        box: s.box || (TABS[p.name] ? '#pane' : null),
        pi,
        si
      })
    )
  ); /* Riffs and Browse steps light the whole box; the things to press get a ring */
  const POPS = ['#ctx', '#askDlg', '#codeDlg', '#mapDlg', '#keys', '#rndPop', '#pPop', '#tpoPop'];
  const vis = e => e && !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const popOpen = () => POPS.map(q).filter(vis);
  const ov = document.createElement('div');
  ov.id = 'tour';
  ov.innerHTML = '<svg aria-hidden="true"><path class="dim" fill-rule="evenodd"/><g></g></svg>';
  const cd = document.createElement('div');
  cd.id = 'tourCard';
  cd.setAttribute('role', 'dialog');
  cd.setAttribute('aria-labelledby', 'tourH');
  cd.innerHTML =
    '<div class="hd"><span class="tst" id="tourN"></span><button id="tourSkip">Skip</button></div><div class="hd"><h2 id="tourH"></h2><button id="tourBack" class="ar" aria-label="Back"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button id="tourNext" class="ar nx" aria-label="Next"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div><p id="tourT"></p>';
  document.body.append(ov, cd);
  let i = -1,
    raf = 0,
    last = '',
    st = null,
    hit = false,
    down = false,
    adv = 0;
  const pd = () => {
      down = true;
    },
    pu = () => {
      down = false;
    };
  const learned = new Set(),
    tkey = e =>
      e.id ||
      [...e.attributes]
        .filter(a => a.name.startsWith('data-') && a.name !== 'data-id')
        .map(a => a.name)
        .join() ||
      e.className.replace(/\b(ton|tfl|on)\b/g, '').trim();
  const onAct = e => {
    if (!st || cd.contains(e.target)) return;
    const d = st.done;
    {
      const t = e.type === 'click' && e.target.closest?.('.ton');
      if (t) learned.add(tkey(t));
    }
    if (e.type === 'click' && e.target.closest?.('#tryUse')) st.s.used = true;
    if (e.type === 'click' && d.click && e.target.closest?.(d.click)) hit = true;
    if (d.ev === e.type && e.target.closest?.(d.on)) hit = true;
  };
  const isDone = () => hit || (st.done.ok && st.done.ok(st.s));
  /* merge holes that touch or nearly touch, so rings never overlap */
  const merge = rs => {
    let a = rs.slice(),
      ch = true;
    while (ch) {
      ch = false;
      for (let x = 0; x < a.length && !ch; x++)
        for (let y = x + 1; y < a.length; y++) {
          const p = a[x],
            r = a[y];
          if (p.x <= r.r + 2 && r.x <= p.r + 2 && p.y <= r.b + 2 && r.y <= p.b + 2) {
            a[x] = {
              x: Math.min(p.x, r.x),
              y: Math.min(p.y, r.y),
              r: Math.max(p.r, r.r),
              b: Math.max(p.b, r.b)
            };
            a.splice(y, 1);
            ch = true;
            break;
          }
        }
    }
    return a;
  };
  const draw = () => {
    raf = requestAnimationFrame(draw);
    if (!st) return;
    const vw = innerWidth,
      vh = innerHeight,
      M = 4,
      pops = popOpen();
    const box = e => {
      const r = e.getBoundingClientRect();
      return {
        x: Math.max(2, r.left - M),
        y: Math.max(2, r.top - M),
        r: Math.min(vw - 2, r.right + M),
        b: Math.min(vh - 2, r.bottom + M)
      };
    };
    const main = merge(
        st.el
          .flatMap(s => qa(typeof s === 'function' ? s() : s))
          .filter(vis)
          .map(box)
          .filter(r => r.r > r.x + 4 && r.b > r.y + 4)
      ),
      bx = st.box
        ? [q(st.box)].filter(vis).map(e => {
            const r = box(e);
            return { ...r, x: r.x + M, y: r.y + M, r: r.r - M, b: r.b - M };
          })
        : [],
      rs = merge(main.concat(bx, pops.map(box))),
      ring = bx.length
        ? main.filter(
            m =>
              m.x >= bx[0].x - M - 1 &&
              m.r <= bx[0].r + M + 1 &&
              m.y >= bx[0].y - M - 1 &&
              m.b <= bx[0].b + M + 1
          )
        : [];
    {
      /* in a lit box, the buttons that don't matter yet go dark; the ones for this step stay bright */ const on =
        new Set(
          st.el
            .flatMap(x => qa(typeof x === 'function' ? x() : x))
            .filter(e => !e.matches('.blk,.rc,#tabR,#none'))
        );
      pn.classList.toggle('tdim', !!st.box); /* .ton also makes the step's buttons pulse */
      document.querySelectorAll('.ton').forEach(e => {
        if (!on.has(e)) e.classList.remove('ton', 'tfl');
      });
      on.forEach(e => {
        e.classList.add('ton');
        e.classList.toggle('tfl', (st.fl || !learned.has(tkey(e))) && !e.matches('#strip'));
      });
      const gl = new Set(st.glow ? qa(st.glow) : []);
      document.querySelectorAll('.tbx').forEach(e => {
        if (!gl.has(e)) e.classList.remove('tbx');
      });
      gl.forEach(e => e.classList.add('tbx'));
    } /* a button stops pulsing once you've used it */
    if (
      LOOP.has(P[st.pi].name) &&
      playing?.pl != null &&
      sel != null &&
      sel !== playing.pl &&
      ms.size === 1 &&
      blocks.some(b => b.id === sel)
    ) {
      play.noCount = true;
      play(startOf(sel), null, sel);
    } /* moved to another riff while looping: loop that one */
    if (LOOP.has(P[st.pi].name) && sel != null && sel !== st.ls) {
      st.ls = sel;
      const e = q('.blk[data-id="' + sel + '"]'),
        sc =
          q(
            '#tlScroll'
          ); /* the riff you're on slides to the far left, leaving the rest of the timeline for this card */
      if (e && sc) {
        const dx = e.getBoundingClientRect().left - sc.getBoundingClientRect().left - 8;
        if (Math.abs(dx) > 4) sc.scrollTo({ left: Math.max(0, sc.scrollLeft + dx), behavior: 'smooth' });
      }
    }
    cd.classList.toggle('busy', pops.length > 0);
    if (typeof st.t === 'function') {
      const tx = st.t(st.s);
      if ($('#tourT').textContent !== tx) {
        $('#tourT').textContent = tx;
        last = '';
      }
    }
    if (st.tick) st.tick(st.s);
    if (!adv && isDone() && !pops.length && !down) {
      adv = setTimeout(() => {
        adv = 0;
        go(i + 1, 1);
      }, 120);
    }
    const k =
      vw +
      ',' +
      vh +
      '|' +
      rs
        .concat([{ x: -1, y: -1, r: -1, b: -1 }], ring)
        .map(r => [r.x, r.y, r.r, r.b].map(Math.round).join())
        .join('|');
    if (k === last) return;
    last = k;
    const rr = r => {
      const w = r.r - r.x,
        h = r.b - r.y,
        c = Math.min(10, w / 2, h / 2);
      return `M${r.x + c},${r.y}H${r.r - c}Q${r.r},${r.y} ${r.r},${r.y + c}V${r.b - c}Q${r.r},${r.b} ${r.r - c},${r.b}H${r.x + c}Q${r.x},${r.b} ${r.x},${r.b - c}V${r.y + c}Q${r.x},${r.y} ${r.x + c},${r.y}Z`;
    };
    ov.querySelector('.dim').setAttribute(
      'd',
      `M0,0H${vw}V${vh}H0Z` + rs.map(rr).join('')
    ); /* lit areas show through the dim; inside a lit box the things to press get a ring */
    const cw = cd.offsetWidth,
      ch = cd.offsetHeight,
      m = 10,
      a = main.length
        ? main.reduce((u, r) => ({
            x: Math.min(u.x, r.x),
            y: Math.min(u.y, r.y),
            r: Math.max(u.r, r.r),
            b: Math.max(u.b, r.b)
          }))
        : { x: vw / 2, y: vh / 2, r: vw / 2, b: vh / 2 };
    /* first choice: on the timeline, near what's lit and clear of it, so the eyes stay in one place */
    const av = main.concat(bx),
      ovl = (l, t) =>
        av.reduce(
          (n, r) =>
            n +
            Math.max(0, Math.min(r.r, l + cw) - Math.max(r.x, l)) *
              Math.max(0, Math.min(r.b, t + ch) - Math.max(r.y, t)),
          0
        );
    const tl = q('#tlScroll'),
      tr = vis(tl) && tl.getBoundingClientRect(),
      cx = (a.x + a.r) / 2,
      cy = (a.y + a.b) / 2;
    let tlPos = null;
    if (tr && Math.min(vh, tr.bottom) - Math.max(0, tr.top) >= 60) {
      const y0 = Math.max(m, tr.top + 4),
        y1 = Math.max(y0, Math.min(vh - m, tr.bottom) - ch - 4),
        cl = l => Math.round(Math.min(Math.max(m, l), vw - cw - m));
      const xs = [...new Set([cl(cx - cw / 2), cl(a.x), cl(a.r - cw), cl(m), cl(vw - cw - m)])];
      let best = 1e18;
      for (let t = y0; t <= y1 + 0.5; t += 8)
        for (const l of xs) {
          const sc = ovl(l, t) * 50 + Math.hypot(l + cw / 2 - cx, (t + ch / 2 - cy) * 1.5);
          if (sc < best) {
            best = sc;
            tlPos = [l, t];
          }
        }
      if (tlPos && ovl(...tlPos) > cw * ch * 0.08) tlPos = null;
    }
    const below = vh - a.b - m,
      above = a.y - m;
    let top;
    if (tlPos) top = tlPos[1];
    else if (below >= ch + m) top = a.b + m;
    else if (above >= ch + m) top = a.y - ch - m;
    else {
      /* holes far apart (e.g. a riff on the timeline and a button in the sheet): use the biggest free band between them */
      const ys = main.map(r => [r.y, r.b]).sort((p, q) => p[0] - q[0]);
      let y0 = 0,
        best = null;
      for (const [t, bm] of ys.concat([[vh, vh]])) {
        if (t - y0 > (best ? best[1] - best[0] : 0)) best = [y0, t];
        y0 = Math.max(y0, bm);
      }
      if (best && best[1] - best[0] >= ch + m * 2) top = best[0] + (best[1] - best[0] - ch) / 2;
      else {
        /* nowhere clear: top or bottom, whichever hides less of the lit areas */
        const cov = y =>
          main.reduce(
            (n, r) =>
              n +
              Math.max(0, Math.min(r.b, y + ch) - Math.max(r.y, y)) *
                Math.max(
                  0,
                  Math.min(r.r, Math.min(Math.max(m, a.x), vw - cw - m) + cw) -
                    Math.max(r.x, Math.min(Math.max(m, a.x), vw - cw - m))
                ),
            0
          );
        top = cov(m) <= cov(vh - ch - m) ? m : vh - ch - m;
      }
    }
    {
      /* when the page itself moved (scroll, sheet opening), the box moves with it instead of gliding */ const ty =
        tr ? Math.round(tr.top) : 0;
      cd.style.transition = draw.ty != null && ty !== draw.ty ? 'none' : '';
      draw.ty = ty;
    }
    {
      /* the box sits beside this step's button: under, over, right or left of it, whichever covers nothing lit and is closest.
     It stays put while it's still next to the new button and clear of everything lit, so neighbouring controls barely move it */
      cd.style.width = '';
      const W = cd.offsetWidth,
        H = cd.offsetHeight,
        g = 12;
      const an = st.el
          .flatMap(x => qa(typeof x === 'function' ? x() : x))
          .filter(vis)
          .filter(e => !e.matches('#tabR,#none,#strip,#pane')),
        ctl = an.filter(e => !e.matches('.blk')),
        use = ctl.length ? ctl : an;
      const A = use.length
        ? use
            .map(e => e.getBoundingClientRect())
            .reduce(
              (u, r) => ({
                x: Math.min(u.x, r.left),
                y: Math.min(u.y, r.top),
                r: Math.max(u.r, r.right),
                b: Math.max(u.b, r.bottom)
              }),
              { x: 1e9, y: 1e9, r: -1e9, b: -1e9 }
            )
        : a;
      const avoid = main.concat(pops.map(box)),
        clp = (l, t) => [
          Math.round(Math.min(Math.max(m, l), vw - W - m)),
          Math.round(Math.min(Math.max(m, t), vh - H - m))
        ];
      const cover = ([l, t]) =>
        avoid.reduce(
          (n, r) =>
            n +
            Math.max(0, Math.min(r.r, l + W) - Math.max(r.x, l)) *
              Math.max(0, Math.min(r.b, t + H) - Math.max(r.y, t)),
          0
        );
      const gap = ([l, t]) =>
        Math.hypot(Math.max(0, A.x - (l + W), l - A.r), Math.max(0, A.y - (t + H), t - A.b));
      const ax = (A.x + A.r) / 2,
        ay = (A.y + A.b) / 2,
        P0 = draw.pos;
      let pos = null;
      if (P0) {
        const q0 = clp(...P0);
        if (cover(q0) < 1 && gap(q0) <= 90) pos = q0;
      }
      if (!pos) {
        let best = 1e18;
        for (const c of [
          clp(ax - W / 2, A.b + g),
          clp(ax - W / 2, A.y - H - g),
          clp(A.r + g, ay - H / 2),
          clp(A.x - W - g, ay - H / 2),
          clp(A.r + g, A.y),
          clp(A.x - W - g, A.y),
          clp(A.r - W, A.b + g),
          clp(A.x, A.b + g),
          clp(A.r - W, A.y - H - g),
          clp(A.x, A.y - H - g)
        ]) {
          const sc = cover(c) * 50 + gap(c) * 3 + (P0 ? Math.hypot(c[0] - P0[0], c[1] - P0[1]) * 0.3 : 0);
          if (sc < best) {
            best = sc;
            pos = c;
          }
        }
      }
      draw.pos = pos;
      cd.style.left = pos[0] + 'px';
      cd.style.top = pos[1] + 'px';
    }
  };
  const go = (n, dir) => {
    clearTimeout(adv);
    adv = 0;
    q('.ztg')?.remove();
    document.documentElement.classList.remove('zvh');
    while (n >= 0 && n < flat.length) {
      const s = flat[n];
      try {
        s.prep?.();
      } catch (e) {}
      if (!(s.skipIf && s.skipIf())) break;
      n += dir;
    }
    if (n >= flat.length) return end(true);
    if (n < 0) n = 0;
    if (!isSheet()) {
      scrollTo({ top: 0 });
      /* computer: keep the timeline in view, unless this step's button sits below the fold (short windows): then scroll just enough to show it */ requestAnimationFrame(
        () => {
          if (!st || i !== n) return;
          let b = 0;
          for (const x of st.el)
            for (const e of qa(typeof x === 'function' ? x() : x))
              if (!e.matches('#tabR,#none,#pane,#strip') && vis(e))
                b = Math.max(b, e.getBoundingClientRect().bottom);
          if (b > innerHeight - 8) scrollTo({ top: b - innerHeight + 40 });
        }
      );
    }
    i = n;
    const s = flat[i];
    hit = false;
    tourLoop = LOOP.has(P[s.pi].name);
    {
      /* Shape part: the zoom holds still (the riff takes half the timeline), so ×2 length and ×2 tempo show on the timeline */ const K =
        P[s.pi].name === 'Shape' ? 0.5 : 0;
      /* half: doubled it fills the timeline, + column included */ if (fitPps.k !== K) {
        fitPps.k = K;
        opt.autoFit = true;
        fit();
      }
      if (K) opt.autoFit = false;
    }
    {
      const b = sb0();
      st = {
        ...s,
        s: {
          b: bstr(),
          t: tstr0(),
          s: sstr(),
          n: blocks.length,
          c: cursor,
          sel,
          nb: b ? nbt(b) : 0,
          bp: b ? eb(b) : 0
        }
      };
    }
    const els = s.el.map(x => q(typeof x === 'function' ? x() : x)).filter(vis),
      e0 = els[0];
    if (e0 && isSheet()) e0.scrollIntoView({ block: 'nearest' });
    $('#tourN').textContent = s.pi + 1 + ' of ' + P.length + ' · ' + P[s.pi].name;
    $('#tourH').textContent = s.h;
    $('#tourT').textContent = typeof s.t === 'function' ? s.t(st.s) : s.t;
    $('#tourBack').style.visibility = i ? '' : 'hidden';
    $('#tourNext').setAttribute('aria-label', i === flat.length - 1 ? 'Done' : 'Next');
    last = '';
  };
  const kd = e => {
    if (!cd.contains(document.activeElement) && e.key !== 'Escape') return;
    if (e.key === 'Escape') {
      if (popOpen().length) return;
      end();
    } else if (e.key === 'ArrowRight') go(i + 1, 1);
    else if (e.key === 'ArrowLeft') {
      if (i) go(i - 1, -1);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /* during the tour only this step's controls (and the tour box, any open prompt or menu, stop and the sheet grip) can be used: every other control is untouchable */
  const ACT =
      'button,input,select,textarea,a,label,[role=button],[role=option],[role=menuitem],.blk,.lrow,.nav,.zv,[data-fav],[data-go],#ruler,#secLane,#addEnd',
    SYS = '#tourCard,' + POPS.join(',') + ',#stop,#tlGrip';
  const guard = e => {
    if (!st) return;
    const t = e.target;
    if (!t || !t.closest || t.closest(SYS)) return;
    if (st.el.flatMap(x => qa(typeof x === 'function' ? x() : x)).some(el => el.contains(t))) return;
    if (e.type !== 'contextmenu' && !t.closest(ACT)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const evs = [
    ['pointerdown', guard],
    ['mousedown', guard],
    ['touchstart', guard],
    ['click', guard],
    ['dblclick', guard],
    ['contextmenu', guard],
    ['click', onAct],
    ['input', onAct],
    ['change', onAct],
    ['pointerdown', pd],
    ['pointerup', pu],
    ['pointercancel', pu],
    ['keydown', kd]
  ];
  evs.forEach(([t, f]) => document.addEventListener(t, f, true));
  const end = keep => {
    cancelAnimationFrame(raf);
    q('.ztg')?.remove();
    document.documentElement.classList.remove('zvh');
    fitPps.k = 0;
    autoZoom.hard = 1;
    opt.autoFit = true;
    tourLoop = false;
    pn.classList.remove('tdim');
    document.querySelectorAll('.ton').forEach(e => e.classList.remove('ton', 'tfl'));
    document.querySelectorAll('.tbx').forEach(e => e.classList.remove('tbx'));
    clearTimeout(adv);
    ov.remove();
    cd.remove();
    evs.forEach(([t, f]) => document.removeEventListener(t, f, true));
    stop();
    POPS.forEach(s => {
      const e = q(s);
      if (e && s !== '#tpoPop' && s !== '#rndPop') e.hidden = true;
    });
    try {
      rndShow(false);
    } catch (e) {}
    try {
      tpoShow(false);
    } catch (e) {}
    audRevert();
    rpl = null;
    if (keep !== true) {
      /* skipped: put the old track back */ restore(was.snap);
      loadedId = was.lid;
      songNotes = was.notes;
      $('#songNotes').value = was.notes;
      $('#songName').value = was.name;
      undo = undo.slice(0, was.u);
      redo = was.redo;
      setTab(was.tab);
    } /* finished: keep the tour's track, unsaved (undo still steps back to the old one) */
    if ($('#q').value !== was.q) {
      $('#q').value = was.q;
      $('#q').dispatchEvent(new Event('input'));
    }
    qShow(false);
    all();
    save();
    renderSongs();
    fit();
    pn.classList.toggle('open', keep === true ? pn.classList.contains('open') : was.open && isSheet());
    openBrowse();
    if (after && keep !== true) after();
  };
  $('#tourNext').onclick = () => go(i + 1, 1);
  $('#tourBack').onclick = () => i && go(i - 1, -1);
  $('#tourSkip').onclick = end;
  go(0, 1);
  draw();
}
$('#askTour').onclick = () => tour(tourAfter);
$('#helpBtn').onclick = () => {
  if ($('#tour')) return;
  confirmBox(
    'Did dumb dumb forget?',
    'No shame. Run the tour again. Skip any time and your track comes back.',
    'Show me',
    () => {
      stop();
      tour(null);
    }
  );
}; /* ? next to Drive: the tour any time, after a yes */
/* one-off tips: shown once per device, next to the thing they're about, the first time you meet it (not during the tour). Any tap closes them */
function tipOnce(k, sel, txt) {
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem('riffArranger.tips')) || {};
  } catch (e) {}
  if (seen[k] || $('#tour')) return;
  setTimeout(() => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length || $('#tour')) return;
    seen[k] = 1;
    $('#tip1')?.remove();
    try {
      localStorage.setItem('riffArranger.tips', JSON.stringify(seen));
    } catch (e) {}
    const t = document.createElement('div');
    t.id = 'tip1';
    t.setAttribute('role', 'status');
    t.textContent = txt;
    document.body.appendChild(t);
    const r = el.getBoundingClientRect(),
      w = t.offsetWidth,
      h = t.offsetHeight,
      vw = innerWidth,
      vh = innerHeight;
    t.style.left = Math.round(Math.min(Math.max(8, r.left), vw - w - 8)) + 'px';
    t.style.top = Math.round(r.bottom + h + 10 < vh ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
    const bye = () => {
        t.remove();
        clearTimeout(tm);
        removeEventListener('pointerdown', off, true);
      },
      off = () => setTimeout(bye, 0),
      tm = setTimeout(bye, 9000);
    setTimeout(() => addEventListener('pointerdown', off, true), 400);
  }, 250);
}
/* opening view: nothing selected, the magnifier lit and the riff list showing */
function openBrowse() {
  if ($('#tour')) return;
  setSel(null);
  opt.flt = true;
  setTab();
  all();
  if (matchMedia(PHONE).matches) $('#pane').classList.add('open');
  requestAnimationFrame(() => qShow(true));
}
/* fresh track: a new running order from the dice, unnamed and not saved as a song until Save */
function newTrack() {
  if ($('#tour')) return;
  /* never re-roll under a running tour (e.g. Drive riffs arriving) */ stop();
  const md = opt.mode,
    pre = snap();
  opt.mode = 'new';
  loadedId = null;
  blocks = [];
  try {
    randomise();
  } finally {
    opt.mode = md;
  }
  if (undo.length) undo[undo.length - 1] = pre;
  songNotes = '';
  $('#songNotes').value = '';
  $('#songName').value = '';
  setSel(null);
  cursor = 0;
  all();
  save();
  renderSongs();
  fit();
}
$('#askOk').onclick = () => {
  const d = $('#askDlg');
  d.hidden = true;
  d._cb && d._cb($('#askIn').value);
};
$('#askIn').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    $('#askOk').click();
  }
});
document.addEventListener('paste', e => {
  if (e.target.closest?.('input,textarea')) return;
  const t = e.clipboardData?.getData('text') || '';
  if (/RIFF([01]|P1)-/.test(t)) {
    e.preventDefault();
    importCode(t);
  }
});
const copyOrder = async () => {
  const { L, end, endBeat } = layout();
  const lines = blocks.map((b, i) => {
    const r = riffs.get(b.key),
      x = L[i];
    return `${i + 1}. ${b.sx ? '[' + b.sx.map(x => x.sec).join(', ') + '] ' : ''}${r.label} (${fmt(eb(b))} bpm)${b.reps !== 1 ? ' x' + rx(b.reps) : ''}, bar ${barLbl(x.bt)} to ${barLbl(x.bt + x.beats)}, at ${mmss(x.t)}${b.gap ? ', after ' + fmt(b.gap) + ' beat' + (b.gap === 1 ? '' : 's') + ' of silence' : ''}   [${r.file}]`;
  });
  lines.push(`Total: ${Math.round((endBeat / 4) * 100) / 100} bars, ${mmss(end)}`);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    toast('Running order copied');
  } catch (e) {
    toast('Copy was blocked by the browser');
  }
};
