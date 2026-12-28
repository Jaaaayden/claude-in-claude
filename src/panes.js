// The side chats on show: a grid of panes, each with its name, its actions and its frame, and lines
// between them to drag. A frame reloads when it moves in the page, so a pane stays put in the document
// and only its place on the screen changes.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const { h } = RH;

  // act: what a pane can ask for. icon(name), stage: where they go. busyWith(on): a drag is going on.
  RH.makePanes = function (stage, act, icon, busyWith) {
    const all = new Map(); // id -> { el, head, body, notice, frame, said }
    let shown = [];
    let cols = 1;
    let shares = [1]; // of the width, per column
    const heights = new Map(); // id -> share of its column
    const lines = []; // the dividers

    function pane(id) {
      let p = all.get(id);
      if (p) return p;
      const head = h('div', { class: 'head2', ondblclick: (e) => !e.target.closest('button') && act.only(id), onpointerdown: (e) => !e.target.closest('button') && act.focusChat(id) });
      const notice = h('div', { class: 'notice', hidden: true });
      const body = h('div', { class: 'pbody' }, notice);
      const el = h('section', { class: 'pane', 'data-id': id }, head, body);
      p = { id, el, head, body, notice, frame: null, said: null };
      all.set(id, p);
      stage.append(el);
      return p;
    }
    function drop(id) {
      const p = all.get(id);
      if (!p) return;
      p.el.remove();
      all.delete(id);
      heights.delete(id);
    }

    // --- places ----------------------------------------------------------------------------------

    const pct = (x) => (x * 100).toFixed(3) + '%';
    function place() {
      const col = RH.spread(shown.length, cols);
      const wide = shares.reduce((a, b) => a + b, 0) || 1;
      const want = [];
      let left = 0;
      for (let c = 0; c < cols; c++) {
        const w = shares[c] / wide;
        const ids = shown.filter((_, i) => col[i] === c);
        const tall = ids.reduce((a, id) => a + (heights.get(id) || 1), 0) || 1;
        let top = 0;
        ids.forEach((id, i) => {
          const t = (heights.get(id) || 1) / tall;
          Object.assign(pane(id).el.style, { left: pct(left), top: pct(top), width: pct(w), height: pct(t) });
          pane(id).el.classList.toggle('low', i > 0);
          pane(id).el.classList.toggle('right', c > 0);
          top += t;
          if (i < ids.length - 1) want.push({ kind: 'h', a: id, b: ids[i + 1], left: pct(left), top: pct(top), width: pct(w), height: '' });
        });
        left += w;
        if (c < cols - 1) want.push({ kind: 'v', a: c, b: c + 1, left: pct(left), top: '0', width: '', height: '100%' });
      }
      while (lines.length < want.length) lines.push(line());
      lines.splice(want.length).forEach((l) => l.remove());
      want.forEach((w, i) => {
        const l = lines[i];
        l.at = w;
        l.className = 'divider ' + w.kind;
        Object.assign(l.style, { left: w.left, top: w.top, width: w.width, height: w.height });
        l.setAttribute('aria-orientation', w.kind === 'v' ? 'vertical' : 'horizontal');
      });
    }

    // Moves the line between two neighbours by `by` of the whole, leaving each a usable part.
    function shift({ kind, a, b }, by) {
      const size = kind === 'v' ? stage.clientWidth : stage.clientHeight;
      const get = (k) => (kind === 'v' ? shares[k] : heights.get(k) || 1);
      const group = kind === 'v' ? shares.map((_, i) => i) : shown.filter((_, i, l) => RH.spread(l.length, cols)[i] === RH.spread(l.length, cols)[shown.indexOf(a)]);
      const sum = group.reduce((n, k) => n + get(k), 0);
      const both = get(a) + get(b);
      const least = Math.min(both / 2, ((kind === 'v' ? 280 : 150) / size) * sum);
      const next = Math.max(least, Math.min(both - least, get(a) + (by / size) * sum));
      const set = (k, v) => (kind === 'v' ? (shares[k] = v) : heights.set(k, v));
      set(a, next);
      set(b, both - next);
      place();
    }
    function line() {
      const l = h('div', { class: 'divider', role: 'separator', tabIndex: 0, 'aria-label': 'Space between side chats', title: 'Drag to resize, double-click to even out' });
      l.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        e.preventDefault();
        l.setPointerCapture(e.pointerId);
        busyWith(true); // the frames must not swallow the drag
        let was = l.at.kind === 'v' ? e.clientX : e.clientY;
        const move = (m) => {
          const now = l.at.kind === 'v' ? m.clientX : m.clientY;
          shift(l.at, now - was);
          const r = l.getBoundingClientRect(); // where it got to, so it does not run ahead at the end
          was = l.at.kind === 'v' ? r.left + r.width / 2 : r.top + r.height / 2;
        };
        l.addEventListener('pointermove', move);
        l.addEventListener('lostpointercapture', () => (l.removeEventListener('pointermove', move), busyWith(false)), { once: true });
      });
      l.addEventListener('dblclick', () => {
        if (l.at.kind === 'v') shares = shares.map(() => 1);
        else heights.clear();
        place();
      });
      l.addEventListener('keydown', (e) => {
        const by = (l.at.kind === 'v' ? { ArrowLeft: -24, ArrowRight: 24 } : { ArrowUp: -24, ArrowDown: 24 })[e.key];
        if (by) shift(l.at, by), e.preventDefault();
      });
      stage.append(l);
      return l;
    }

    // Shows these, in this order. enter: { id, from, way }: the new one grows out of a rect, or comes in
    // from a side; the others glide to their new places. still: nothing moves.
    function show(ids, columns, { id, from, way, still } = {}) {
      const before = new Map(shown.map((x) => [x, all.get(x)?.el.getBoundingClientRect()]));
      shown = [...ids];
      if (columns !== cols) shares = Array.from({ length: columns }, () => 1);
      cols = columns;
      shown.forEach(pane); // a new one must be there to be turned on
      for (const [x, p] of all) p.el.classList.toggle('on', shown.includes(x));
      for (const [x, p] of all) if (!p.frame && !shown.includes(x)) drop(x);
      place();
      if (still) return;
      for (const x of shown) {
        const { el } = pane(x);
        const to = el.getBoundingClientRect();
        const was = before.get(x);
        if (was) {
          const dx = was.left - to.left;
          const dy = was.top - to.top;
          if (Math.abs(dx) + Math.abs(dy) > 2) RH.motion.play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 320);
        } else if (x === id && to.width) {
          const start = from ? `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` : `translateX(${(way || 1) * 32}px)`;
          RH.motion.play(el, [{ transform: start, opacity: 0 }, { opacity: 1, offset: from ? 0.35 : 0.6 }, { transform: 'none', opacity: 1 }], 320);
        }
      }
    }

    // --- frames ----------------------------------------------------------------------------------

    function addFrame(id, url, name) {
      const p = pane(id);
      if (p.frame) p.frame.remove();
      p.frame = h('iframe', { class: 'frame', src: url, title: 'Side chat: ' + name });
      p.frame.inert = true;
      p.body.append(p.frame);
      return p.frame;
    }
    // Takes the frame `f` away, and its pane if that is not on show.
    function dropFrame(f) {
      f.remove();
      for (const [id, p] of all) {
        if (p.frame === f) p.frame = null;
        if (!p.frame && !shown.includes(id)) drop(id);
      }
    }

    // Over the frame: loading, or the chat is somewhere else. null shows the frame.
    // buttons: [[label, action]]
    function say(id, text, buttons = [], busy) {
      const p = pane(id);
      if (p.said === text) return;
      p.said = text;
      if (!text) {
        const gone = RH.motion.play(p.notice, [{ opacity: 1 }, { opacity: 0 }], 200);
        const hide = () => p.said || (p.notice.hidden = true);
        if (gone) gone.finished.then(hide, hide);
        else hide();
        return;
      }
      p.notice.replaceChildren(busy ? h('div', { class: 'pulse', 'aria-hidden': 'true' }) : '', h('p', { role: 'status' }, text),
        buttons.length ? h('div', { class: 'more' }, buttons.map(([label, go], i) => h('button', { class: i ? '' : 'go', onclick: go }, label))) : '');
      p.notice.hidden = false;
    }

    // --- the line above each ---------------------------------------------------------------------

    let menu = null; // { id, el, button }
    function closeMenu(back) {
      if (!menu) return false;
      const { el, button } = menu;
      menu = null;
      el.remove();
      button.setAttribute('aria-expanded', 'false');
      if (back) button.focus();
      return true;
    }
    function openMenu(id, button, items) {
      if (menu && menu.id === id) return closeMenu(true);
      closeMenu();
      const el = h('div', { class: 'menu', role: 'menu', 'aria-label': 'More' }, items.filter(Boolean).map(([name, label, key, go]) =>
        h('button', { role: 'menuitem', 'data-do': name, onclick: () => (closeMenu(), go()) }, h('span', {}, label), key ? h('kbd', {}, key) : '')));
      pane(id).el.append(el);
      menu = { id, el, button };
      button.setAttribute('aria-expanded', 'true');
      RH.motion.play(el, [{ transform: 'translateY(-4px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
      el.firstChild.focus();
    }

    // s: what panel.render gets. redraw(slot, make): draws and keeps the focus.
    function render(s, redraw) {
      if (menu && !shown.includes(menu.id)) closeMenu();
      for (const id of shown) {
        const c = s.chats.find((x) => x.id === id);
        if (!c) continue;
        const p = pane(id);
        const name = c.subject || 'Untitled';
        p.el.className = p.el.className.replace(/ (at|busy|new)\b/g, '') + (id === s.active && shown.length > 1 ? ' at' : '') + (s.busy.get(id) ? ' ' + s.busy.get(id) : '');
        p.el.setAttribute('aria-label', 'Side chat ' + c.n + ', ' + name);
        const tip = (text, key) => text + (key ? ' (' + key + ')' : '');
        redraw(p.head, () => [
          h('span', { class: 'num' }, c.n),
          h('div', { class: 'path', title: name + ': ' + (c.question || 'Please explain this.') },
            (s.paths.get(id) || []).slice(1, -1).flatMap((n) => [
              h('button', { 'data-key': id + 'p' + n.id, title: 'Open ' + (n.subject || 'Untitled'), onclick: () => act.open(n.id, {}) }, n.subject || 'Untitled'),
              h('span', { class: 'sep', 'aria-hidden': 'true' }, '\u203a')]),
            h('b', {}, name)),
          h('span', { class: 'dot', 'aria-hidden': 'true' }),
          h('button', { class: 'tool wide', 'data-key': id + 'source', 'data-do': 'source', title: tip('Go to the lines this is about', s.keys.source), onclick: () => act.toSource(id) }, icon('source'), 'Source'),
          h('button', {
            class: 'tool', 'data-key': id + 'more', 'data-do': 'more', title: 'More', 'aria-label': 'More for ' + name, 'aria-haspopup': 'menu', 'aria-expanded': String(!!menu && menu.id === id),
            onclick: (e) => openMenu(id, e.currentTarget, [
              ['back', 'Copy selected text into the main chat', s.keys.back, () => act.back(id)],
              ['link', 'Add context from another side chat', s.keys.link, () => act.link(id)],
              shown.length > 1 && ['only', 'Show only this one', '', () => act.only(id)],
              !s.popped.has(id) && ['pop', 'Move to its own window', '', () => act.popOut(id)],
              ['done', 'Understood, put it away', '', () => act.understood(id)],
            ]),
          }, icon('more')),
          h('button', { class: 'tool', 'data-key': id + 'hide', 'data-do': 'hide', title: 'Close this side chat (it stays in the row above)', 'aria-label': 'Close ' + name, onclick: () => act.hide(id) }, icon('close')),
        ]);
        if (menu && menu.id === id) menu.button = p.head.querySelector('[data-do=more]');
      }
    }

    // Keys inside an open menu. Returns true when it used the key.
    function key(e) {
      if (!menu) return false;
      const items = [...menu.el.children];
      const i = items.indexOf(e.composedPath()[0]);
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
      if (to !== undefined) items.at(to % items.length).focus();
      else if (e.key === 'Escape') closeMenu(true);
      else return false;
      return true;
    }

    return {
      show, addFrame, dropFrame, say, render, key, place, closeMenu,
      rect: (id) => all.get(id)?.el.getBoundingClientRect(),
      menuEl: () => menu && menu.el,
    };
  };
})();
