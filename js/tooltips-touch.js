/* Hover tooltips and touch handling.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- tooltips: show after a short hover ---------- */
{
  const tip = $('#tip');
  let cur = null,
    h = null;
  const hide = () => {
    clearTimeout(h);
    tip.classList.remove('on');
    cur = null;
  };
  let lastPt = 'mouse';
  document.addEventListener(
    'pointerdown',
    e => {
      lastPt = e.pointerType;
    },
    true
  );
  document.addEventListener('mouseover', e => {
    if (lastPt !== 'mouse' && matchMedia('(hover:none)').matches) return;
    const el = e.target.closest('[title],[data-tip],button[aria-label]');
    if (el === cur) return;
    hide();
    if (!el) return;
    if (el.hasAttribute('title')) {
      el.dataset.tip = el.title;
      el.removeAttribute('title');
    }
    const t = el.dataset.tip || el.getAttribute('aria-label');
    if (!t) return;
    cur = el;
    h = setTimeout(() => {
      if (cur !== el || !el.isConnected) return;
      tip.textContent = t;
      const r = el.getBoundingClientRect();
      tip.style.left = '0px';
      tip.style.top = '0px';
      tip.classList.add('on');
      const w = tip.offsetWidth,
        ht = tip.offsetHeight;
      let y = r.bottom + 6;
      if (y + ht > innerHeight - 4) y = r.top - ht - 6;
      tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
      tip.style.top = y + 'px';
    }, 450);
  });
  document.addEventListener('mouseout', e => {
    if (cur && !cur.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('pointerdown', hide, true);
  addEventListener('scroll', hide, true);
  addEventListener('blur', hide);
}
/* ---------- touch ---------- */
{
  let lp = null,
    lastCtx = 0,
    swallow = false,
    lpAt = 0;
  document.addEventListener(
    'selectstart',
    e => {
      if (Date.now() - lpAt < 1500 || e.target.closest?.('#ctx') || e.target.parentElement?.closest('#ctx'))
        e.preventDefault();
    },
    true
  );
  /* long-press opens the menu only when the finger lifts; any movement while holding cancels it, so a hold-then-drag stays a drag */
  const LPT = '.rc,.pip,.song,#ruler,.sg,[data-fav],#bRnd,#saveSong';
  let synth = false,
    lastPt = 'mouse';
  document.addEventListener(
    'contextmenu',
    e => {
      if (synth) return;
      if (lastPt !== 'mouse' && e.target.closest?.(LPT + ',#lane')) {
        if (e.target.closest('#lane')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      lastCtx = Date.now();
    },
    true
  ); // the browser's own touch menu waits for the lift too
  const start = e => {
    lastPt = e.pointerType;
    if (e.pointerType === 'mouse') return;
    if (lp) {
      clearTimeout(lp.h);
      lp = null;
      return;
    } // a second finger (pinch) is not a long-press
    const t = e.target.closest(LPT);
    if (!t || zvDown) return;
    lp = {
      x: e.clientX,
      y: e.clientY,
      t: e.target,
      ready: false,
      h: setTimeout(() => {
        if (!lp) return;
        if (Date.now() - lastCtx < 800) {
          lp = null;
          return;
        }
        lp.ready = true;
        buzz(15);
        if (lp.t.closest?.('[draggable="true"]')) {
          const q = lp;
          lp = null;
          fire(q);
        }
      }, 520)
    };
  }; // HTML-draggable cards: the browser takes over the hold, so open at once as before
  const move = e => {
    if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) {
      clearTimeout(lp.h);
      lp = null;
    }
  };
  const end = e => {
    if (!lp) return;
    clearTimeout(lp.h);
    const p = lp;
    lp = null;
    if (!p.ready || e.type !== 'pointerup') return;
    fire(p);
  };
  function fire(p) {
    swallow = true;
    lpAt = Date.now();
    setTimeout(() => {
      synth = true;
      try {
        p.t.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y })
        );
      } finally {
        synth = false;
      }
      getSelection().removeAllRanges();
      setTimeout(() => (swallow = false), 400);
    }, 0);
  }
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
  document.addEventListener(
    'click',
    e => {
      if (swallow) {
        swallow = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );
  let sw = null,
    sw2 = null;
  $('#sel').addEventListener('pointerdown', e => {
    if (zvDown) return;
    if (
      e.pointerType !== 'mouse' &&
      ms.size === 1 &&
      e.target.closest('.rc.big') &&
      !e.target.closest('.zv,button')
    )
      sw2 = { x: e.clientX, y: e.clientY };
  }); /* swipe the Riffs card to step through riff numbers, like ‹ › */
  $('#sel').addEventListener('pointerup', e => {
    if (!sw2) return;
    const dx = e.clientX - sw2.x,
      dy = e.clientY - sw2.y;
    sw2 = null;
    if (Math.abs(dx) > 50 && Math.abs(dy) < 40) {
      swallow = true;
      setTimeout(() => (swallow = false), 350);
      partRiff(dx < 0 ? 1 : -1);
    }
  });
  $('#binList').addEventListener('pointerdown', e => {
    if (zvDown) return;
    if (e.pointerType !== 'mouse' && e.target.closest('.rc.big')) sw = { x: e.clientX, y: e.clientY };
  });
  $('#binList').addEventListener('pointerup', e => {
    if (!sw) return;
    const dx = e.clientX - sw.x,
      dy = e.clientY - sw.y;
    sw = null;
    if (Math.abs(dx) > 50 && Math.abs(dy) < 40) {
      swallow = true;
      setTimeout(() => (swallow = false), 350);
      browse(dx < 0 ? 1 : -1);
    }
  });
}
