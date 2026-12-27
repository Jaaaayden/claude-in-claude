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

  // `sheet` grows out of `from` until it covers its own place, while `content` fades in on top.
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
      content.animate(
        [
          { transform: `translate(${dx * 0.12}px, ${dy * 0.12}px) scale(.94)`, opacity: 0 },
          { opacity: 0, offset: 0.15 },
          { transform: 'none', opacity: 1 },
        ],
        base
      ),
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

  // Moves `el` from where it was (left edge `was`) to where the layout has just put it.
  function slideFrom(el, was) {
    if (!el) return null;
    const dx = was - el.getBoundingClientRect().left;
    return Math.abs(dx) < 1 ? null : play(el, [{ transform: `translateX(${dx}px)` }, { transform: 'none' }], 340);
  }

  RH.motion = { on: () => !still.matches, SPRING, play, grow, slideFrom };
})();
