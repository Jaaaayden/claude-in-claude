// Movement: springs on transform and opacity, 200 to 350 ms, reversible half way, none when the
// person asked their system for less motion.
(function () {
  const RH = globalThis.RH;
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // A damped spring, written as points for CSS linear(). It settles without a visible bounce.
  const damp = 0.88;
  const speed = 8.2;
  const swing = speed * Math.sqrt(1 - damp * damp);
  const at = (t) => 1 - Math.exp(-damp * speed * t) * (Math.cos(swing * t) + ((damp * speed) / swing) * Math.sin(swing * t));
  const SPRING = 'linear(' + Array.from({ length: 25 }, (_, i) => (i === 24 ? 1 : at(i / 24).toFixed(4))).join(', ') + ')';

  // Returns the animation, or null when nothing moves.
  function play(el, frames, ms = 300, more = {}) {
    if (!el || still.matches) return null;
    return el.animate(frames, { duration: ms, easing: SPRING, ...more });
  }

  // Takes `el` off the screen with a movement, then runs done(). Showing it again (enter) turns it
  // around from wherever it is.
  const leaving = new WeakMap();
  function leave(el, to, ms, done) {
    if (leaving.has(el)) return;
    const { opacity, transform } = getComputedStyle(el);
    const run = play(el, [{ opacity, transform }, { opacity: 0, transform: to }], ms, { easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' });
    if (!run) return done();
    leaving.set(el, run);
    el.style.pointerEvents = 'none';
    run.finished.then(() => {
      if (leaving.get(el) !== run) return;
      back(el);
      done();
    }, () => {});
  }
  function back(el) {
    const run = leaving.get(el);
    leaving.delete(el);
    el.style.pointerEvents = '';
    if (run) run.cancel();
  }
  function enter(el, from, ms) {
    let start = { opacity: 0, transform: from };
    if (leaving.has(el)) {
      const { opacity, transform } = getComputedStyle(el);
      start = { opacity, transform };
      back(el);
    }
    return play(el, [start, { opacity: 1, transform: 'none' }], ms);
  }

  // Runs change(), which draws the children of `box` anew. Those that stay (same data-key) glide from
  // where they were, new ones fade in, and the ones that are gone shrink away in their old place. Drawing
  // again half way does no harm: everything goes on from where it is.
  function flip(box, change) {
    if (still.matches) return change();
    const place = (el) => el.getBoundingClientRect();
    const before = new Map([...box.children].filter((e) => e.dataset.key).map((e) => [e.dataset.key, { e, r: place(e) }]));
    const at = place(box);
    const ghosts = [...box.children].filter((e) => e.classList.contains('ghost'));
    change();
    box.append(...ghosts);
    const now = new Set();
    for (const e of box.children) {
      const key = e.dataset.key;
      if (!key) continue;
      now.add(key);
      const was = before.get(key);
      if (!was) {
        if (before.size) play(e, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], 260);
        continue;
      }
      const r = place(e);
      const dx = was.r.left - r.left;
      const dy = was.r.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) > 1) play(e, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 340);
    }
    for (const [key, { e, r }] of before) {
      if (now.has(key) || !r.height) continue;
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.cssText = `left:${r.left - at.left + box.scrollLeft}px;top:${r.top - at.top + box.scrollTop}px;width:${r.width}px;height:${r.height}px`;
      e.style.margin = 0;
      ghost.append(...[e].map((x) => (x.removeAttribute('data-key'), x)));
      box.append(ghost);
      const run = play(ghost, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94, .3)' }], 220, { easing: 'cubic-bezier(.4, 0, .6, 1)' });
      const end = () => ghost.remove();
      if (run) run.finished.then(end, end);
      else end();
    }
  }

  // `sheet` grows out of `from` until it covers its own place, and `content` fades in on it. Both
  // need transform-origin 0 0.
  // Returns { back(), over } where back() turns it around from wherever it is now.
  function grow(sheet, content, from) {
    if (still.matches) return null;
    const to = sheet.getBoundingClientRect();
    if (!to.width) return null;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const small = `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    const base = { duration: 340, easing: SPRING, fill: 'both' };
    const list = [
      sheet.animate([{ transform: small, opacity: 0.4 }, { opacity: 1, offset: 0.2 }, { transform: 'none', opacity: 1 }], base),
      // The same path, so nothing shows outside the sheet.
      content.animate([{ transform: small, opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }], base),
    ];
    const run = {
      list,
      closing: false,
      back() {
        run.closing = !run.closing;
        list.forEach((a) => a.reverse());
      },
      drop: () => list.forEach((a) => a.cancel()),
      // Resolves with true when it ended closed. Reversing starts a new wait.
      async ended() {
        for (;;) {
          const was = run.closing;
          await Promise.all(list.map((a) => a.finished)).catch(() => {});
          if (was === run.closing) return was;
        }
      },
    };
    return run;
  }

  RH.motion = { on: () => !still.matches, SPRING, play, enter, leave, flip, grow };
})();
