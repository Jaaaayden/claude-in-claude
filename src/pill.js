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
    let bars = []; // those that are the page's own bar on the selection
    function findSolid() {
      const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      solid = [...document.querySelectorAll('button, [role=button], [role=toolbar], [role=menu]')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width && r.bottom > 0 && r.top < innerHeight && seen(e);
      }).map((e) => ({ e, r: floats(e) })).filter((x) => x.r);
      bars = solid.filter(({ e, r }) => RH.SELECTION_BAR.test(e.textContent.trim()) && r.height < 80).map((x) => x.r);
      solid = solid.map((x) => x.r);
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

    // Where the selected letters are. The range itself also counts whole cells and blocks, which reach further
    // than their text. In a long selection only what is in view matters.
    function textRects(area) {
      const top = range.commonAncestorContainer;
      const out = [];
      const add = (node, from, to) => {
        if (to <= from || !node.nodeValue.slice(from, to).trim()) return;
        const part = document.createRange();
        part.setStart(node, from);
        part.setEnd(node, to);
        for (const r of part.getClientRects()) if (r.width > 1 && r.height > 1 && r.bottom > area.top && r.top < area.bottom) out.push(r);
      };
      const each = (n) => add(n, n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : n.nodeValue.length);
      if (top.nodeType === 3) each(top);
      else {
        const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT, (n) => (range.intersectsNode(n) ? 1 : 2));
        while (walk.nextNode()) each(walk.currentNode);
      }
      return out;
    }

    // Beside the page's own bar, in line with it, so that the two are one row. Without it, or without room:
    // under the selected text, else above it, else at the edge of a selection that fills the view. It takes the
    // first place where nothing of the page is in the way.
    let range = null;
    let bar = null; // the page's own bar, when we last looked
    function place() {
      const area = RH.page.viewArea();
      const lines = textRects(area);
      if (!lines.length) return false;
      const { width, height } = el.getBoundingClientRect();
      const low = Math.max(...lines.map((r) => r.bottom));
      const high = Math.min(...lines.map((r) => r.top));
      const end = Math.min(innerWidth, area.right) - width - 8;
      const fit = (x) => Math.max(8, Math.min(end, x));
      const across = [lines[lines.length - 1].right - width / 2, Math.max(...lines.map((r) => r.right)) - width, Math.min(...lines.map((r) => r.left))].map(fit);
      const down = [low + 8, high - height - 8, area.bottom - height - 10, area.top + 10].filter((y) => y >= area.top + 4 && y + height <= area.bottom - 4);
      findSolid();
      bar = bars.filter((r) => r.bottom > high - 90 && r.top < low + 90).sort((a, b) => Math.abs(a.bottom - high) - Math.abs(b.bottom - high))[0] || null;
      const beside = !bar ? [] : [
        { left: bar.right + 8, top: (bar.top + bar.bottom - height) / 2 },
        { left: bar.left - 8 - width, top: (bar.top + bar.bottom - height) / 2 },
        { left: fit(bar.left), top: bar.top - 8 - height },
      ].filter((s) => s.left >= 8 && s.left <= end && s.top >= 4);
      const spots = [...beside, ...down.flatMap((top) => across.map((left) => ({ left, top })))];
      if (!spots.length) return false;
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
        const had = !!bar;
        findSolid();
        if (inTheWay(r.left, r.top, r.width, r.height) || had !== bars.length > 0) place();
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
