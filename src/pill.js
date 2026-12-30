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

  // look(): { keys, more, back } or null when Rabbit Hole is not there. more: there is a side chat to add to.
  // back: this is a side chat in a window of its own, without our panel around it.
  // go(what): 'ask', 'into', 'add' or 'back'.
  RH.makePill = function (shadow, look, go) {
    const el = document.createElement('div');
    el.className = 'pill';
    el.hidden = true;
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Selected text');
    el.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the selection
    shadow.append(el);

    const hide = () => (el.hidden = true);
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

    // Below the selection, and below anything the page itself shows there, such as its own Reply button.
    function place(range) {
      const lines = [...range.getClientRects()].filter((r) => r.width > 1);
      const end = lines[lines.length - 1];
      if (!end) return false;
      const { width, height } = el.getBoundingClientRect();
      const left = Math.max(8, Math.min(innerWidth - width - 8, end.right - width / 2));
      let top = end.bottom + 8;
      for (let i = 0; i < 4; i++) {
        const under = [0.02, 0.5, 0.98].flatMap((x) => [0, 1].map((y) => document.elementFromPoint(left + width * x, top + height * y)))
          .map((x) => x && x.localName !== RH.HOST && x.closest('button, [role=toolbar], [role=menu]')).find((x) => x && floats(x));
        if (!under) break;
        top = under.getBoundingClientRect().bottom + 6;
      }
      const area = RH.page.viewArea();
      if (end.bottom < area.top || end.top > area.bottom) return false;
      if (top + height > area.bottom) top = Math.max(area.top + 4, lines[0].top - height - 8);
      el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      return true;
    }
    function floats(x) {
      for (let e = x; e && e !== document.body; e = e.parentElement) if (/fixed|absolute/.test(getComputedStyle(e).position)) return !RH.page.messages().some((m) => e.contains(m.el));
      return false;
    }

    function show() {
      const sel = getSelection();
      const range = sel.rangeCount && !sel.isCollapsed && sel.toString().trim() && sel.getRangeAt(0);
      const now = range && look();
      if (!now || !RH.page.messages().some((m) => range.intersectsNode(m.el)) || RH.page.messageBox()?.contains(range.startContainer)) return hide();
      const was = el.hidden;
      el.replaceChildren(
        ...(now.back ? [button('Use in main chat', now.keys.back, 'back', 'Puts this into the main chat\u2019s message box')] : []),
        button('Ask on the side', now.keys.ask, 'ask', 'Opens a side chat about this'),
        ...(now.more ? [button('Add to\u2026', now.keys.into, 'into', 'Adds this to a side chat you have')] : []),
        button('Pick', now.keys.add, 'add', 'Keeps this, so you can ask about several passages at once'));
      el.classList.toggle('dark', RH.page.isDark());
      el.hidden = false;
      if (!place(range)) return hide();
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
