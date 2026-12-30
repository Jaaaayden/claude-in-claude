// The small buttons under a selection: ask about it, or keep it for later. In the main chat, and in
// each chat of the panel.
(function () {
  const RH = globalThis.RH;
  if (!RH.ROLE) return;

  RH.PILL_STYLE = `
.pill {
  --p-bg: #23211d; --p-ink: #fffefb; --p-key: #cfc9bb; --p-hover: #3d3a33;
  position: fixed; left: 0; top: 0; z-index: 2147482600; display: flex; padding: 3px; border-radius: 10px; background: var(--p-bg);
  box-shadow: 0 4px 16px rgba(0, 0, 0, .28); font: 13px/1.3 ui-sans-serif, system-ui, "Segoe UI", sans-serif; white-space: nowrap;
}
.pill[hidden] { display: none; }
.pill.dark { --p-bg: #f1eee6; --p-ink: #23211d; --p-key: #6b675e; --p-hover: #dcd7ca; }
.pill button { all: unset; box-sizing: border-box; color: var(--p-ink); padding: 5px 9px; border-radius: 7px; cursor: pointer; }
.pill button:hover { background: var(--p-hover); }
.pill button:first-child { font-weight: 600; }
.pill button:focus-visible { outline: 2px solid #f0b414; }
.pill kbd { font: 600 11px/1 ui-monospace, Consolas, monospace; color: var(--p-key); margin-left: 6px; border: 0; padding: 0; background: none; }
`;

  // look(): { keys, more, back, use, few } or null when Rabbit Hole is not there. more: there is a side chat to
  // add to. back: this is a side chat in a window of its own, without our panel around it. use: it is one in the
  // panel. few: only what a first question needs, the rest behind "...".
  // go(what): 'ask', 'into', 'add', 'back' or 'use'.
  RH.makePill = function (shadow, look, go) {
    const el = document.createElement('div');
    el.className = 'pill';
    el.hidden = true;
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Selected text');
    el.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the selection
    shadow.append(el);

    const hide = () => ((el.hidden = true), (wide = false));
    function button(label, key, what, title) {
      const b = document.createElement('button');
      b.textContent = label;
      b.title = title;
      b.dataset.do = what;
      if (key) {
        const k = document.createElement('kbd');
        k.textContent = key;
        b.append(k);
      }
      b.addEventListener('click', () => (hide(), go(what)));
      return b;
    }

    // What floats over the page at that place, such as its own Reply button or the arrow that scrolls down: its
    // buttons, and whatever else is there. solid: rects of those buttons.
    const NEAR = 6;
    let solid = [];
    function findSolid() {
      const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      solid = [...document.querySelectorAll('button, [role=button], [role=toolbar], [role=menu]')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.top < innerHeight && seen(e);
      }).map(floats).filter(Boolean);
    }
    function inTheWay(left, top, width, height) {
      const hit = solid.find((r) => r.left < left + width + NEAR && r.right > left - NEAR && r.top < top + height + NEAR && r.bottom > top - NEAR);
      if (hit) return hit;
      for (const x of [0, 0.25, 0.5, 0.75, 1]) {
        for (const y of [0, 0.5, 1]) {
          const at = document.elementsFromPoint(left - NEAR + (width + 2 * NEAR) * x, top - NEAR + (height + 2 * NEAR) * y).find((e) => e.localName !== RH.HOST);
          const over = at && floats(at);
          if (over) return over;
        }
      }
      return null;
    }
    function floats(x) {
      const texts = RH.page.messages();
      if (texts.some((m) => m.el.contains(x))) return null;
      for (let e = x; e && e !== document.body; e = e.parentElement) {
        if (!/fixed|absolute|sticky/.test(getComputedStyle(e).position)) continue;
        const r = e.getBoundingClientRect();
        return texts.some((m) => e.contains(m.el)) || (r.width > innerWidth * 0.9 && r.height > innerHeight * 0.9) ? null : r;
      }
      return null;
    }

    // Under the selection, else above it, else at the edge of a selection that fills the view: the first place
    // where nothing of the page is in the way. To the right end of it first, then to the right and left edge.
    let range = null;
    function place() {
      const area = RH.page.viewArea();
      const lines = [...range.getClientRects()].filter((r) => r.width > 1 && r.bottom > area.top && r.top < area.bottom);
      if (!lines.length) return false;
      const { width, height } = el.getBoundingClientRect();
      const low = Math.max(...lines.map((r) => r.bottom));
      const high = Math.min(...lines.map((r) => r.top));
      const fit = (x) => Math.max(8, Math.min(Math.min(innerWidth, area.right) - width - 8, x));
      const across = [lines[lines.length - 1].right - width / 2, Math.max(...lines.map((r) => r.right)) - width, Math.min(...lines.map((r) => r.left))].map(fit);
      const down = [low + 8, high - height - 8, area.bottom - height - 10, area.top + 10].filter((y) => y >= area.top + 4 && y + height <= area.bottom - 4);
      const spots = down.flatMap((top) => across.map((left) => ({ left, top })));
      if (!spots.length) return false;
      findSolid();
      let spot = spots.find((s) => !inTheWay(s.left, s.top, width, height));
      if (!spot) { // go down past what is there
        spot = spots[0];
        for (let i = 0; i < 4; i++) {
          const over = inTheWay(spot.left, spot.top, width, height);
          if (!over || over.bottom + 8 + height > innerHeight) break;
          spot = { left: spot.left, top: over.bottom + 8 };
        }
      }
      el.style.transform = `translate(${Math.round(spot.left)}px, ${Math.round(spot.top)}px)`;
      return true;
    }
    // The page's own buttons may come after ours.
    let again = [];
    function watch() {
      again.forEach(clearTimeout);
      again = [120, 400, 1000].map((ms) => setTimeout(() => {
        if (el.hidden) return;
        const r = el.getBoundingClientRect();
        findSolid();
        if (inTheWay(r.left, r.top, r.width, r.height)) place();
      }, ms));
    }

    let wide = false; // everything, after a click on "..."
    function show() {
      const sel = getSelection();
      range = sel.rangeCount && !sel.isCollapsed && sel.toString().trim() && sel.getRangeAt(0);
      const now = range && look();
      if (!now || !RH.page.messages().some((m) => range.intersectsNode(m.el)) || RH.page.messageBox()?.contains(range.startContainer)) return hide();
      const was = el.hidden;
      const few = now.few && !wide;
      const key = (name) => (few ? '' : now.keys[name]);
      const more = document.createElement('button');
      more.textContent = '\u22ef';
      more.title = more.ariaLabel = 'More';
      more.dataset.do = 'more';
      more.addEventListener('click', () => ((wide = true), show()));
      const use = now.back || (now.few && now.use);
      el.replaceChildren(
        ...(now.back ? [button('Use in main chat', key('back'), 'back', 'Puts this into the main chat\u2019s message box')] : []),
        button('Ask on the side', key('ask'), 'ask', 'Opens a side chat about this' + (few && now.keys.ask ? ' (' + now.keys.ask + ')' : '')),
        ...(use && !now.back ? [button('Use in main chat', key('back'), 'use', 'Puts this into the main chat\u2019s message box')] : []),
        ...(few ? [more] : [
          ...(now.more ? [button('Add to\u2026', now.keys.into, 'into', 'Adds this to a side chat you have')] : []),
          button('Pick', now.keys.add, 'add', 'Keeps this, so you can ask about several passages at once')]));
      el.classList.toggle('dark', RH.page.isDark());
      el.hidden = false;
      if (!place()) return hide();
      watch();
      if (was) RH.motion.play(el, [{ opacity: 0 }, { opacity: 1 }], 160);
    }

    // Once the selection is made, not while it is being dragged.
    let down = false;
    let due = 0;
    const soon = () => {
      clearTimeout(due);
      due = setTimeout(() => !down && show(), 180);
    };
    addEventListener('pointerdown', (e) => {
      if (e.composedPath().includes(el)) return;
      down = true;
      hide();
    }, true);
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => ((down = false), soon()), true);
    document.addEventListener('selectionchange', () => (getSelection().isCollapsed ? hide() : soon()));
    addEventListener('scroll', () => el.hidden || (hide(), soon()), { capture: true, passive: true });
    return { hide };
  };
})();
