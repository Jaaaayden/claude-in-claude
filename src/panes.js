// The side chats on show: a grid of panes, each with its name, its actions and its frame, and lines
// between them to drag. A frame reloads when it moves in the page, so a pane stays put in the document
// and only its place on the screen changes.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const { h } = RH;

  // act: what a pane can ask for. icon(name), stage: where they go. busyWith(on): a drag is going on.
  RH.makePanes = function (stage, act, icon, busyWith) {
    const all = new Map(); // id -> { el, head, tip, body, notice, frame, said }
    let shown = [];
    let cols = 1;
    // Sizes belong to an arrangement, e.g. '2:3' for three in two columns, so they fit any conversation.
    let sizes = {}; // { '2:3': { cols: [1, 1.4], rows: [1, 1, 2] } }, as shares
    const GAP = 6; // between two boxes, and around them
    const mine = () => {
      const key = cols + ':' + shown.length;
      const s = sizes[key];
      return s && s.cols.length === cols && s.rows.length === shown.length ? s : (sizes[key] = { cols: Array(cols).fill(1), rows: Array(shown.length).fill(1) });
    };
    const lines = []; // the dividers

    function pane(id) {
      let p = all.get(id);
      if (p) return p;
      const head = h('div', { class: 'head2', ondblclick: (e) => !e.target.closest('button') && act.only(id), onpointerdown: (e) => !e.target.closest('button') && act.focusChat(id) });
      const notice = h('div', { class: 'notice', hidden: true });
      const body = h('div', { class: 'pbody' }, notice);
      const tip = h('div', { class: 'makes', role: 'status', hidden: true });
      const el = h('section', { class: 'pane', 'data-id': id }, head, tip, body);
      p = { id, el, head, tip, body, notice, frame: null, said: null };
      all.set(id, p);
      stage.append(el);
      return p;
    }
    function drop(id) {
      const p = all.get(id);
      if (!p) return;
      p.el.remove();
      all.delete(id);
    }

    // --- places ----------------------------------------------------------------------------------

    const pct = (x) => (x * 100).toFixed(3) + '%';
    function place() {
      const col = RH.spread(shown.length, cols);
      const { cols: shares, rows } = mine();
      const wide = shares.reduce((a, b) => a + b, 0) || 1;
      const want = [];
      let left = 0;
      for (let c = 0; c < cols; c++) {
        const w = shares[c] / wide;
        const list = shown.map((_, i) => i).filter((i) => col[i] === c);
        const tall = list.reduce((a, i) => a + rows[i], 0) || 1;
        let top = 0;
        list.forEach((i, k) => {
          const t = rows[i] / tall;
          const inset = (x) => `calc(${pct(x)} + ${GAP / 2}px)`;
          const less = (x) => `calc(${pct(x)} - ${GAP}px)`;
          Object.assign(pane(shown[i]).el.style, { left: inset(left), top: inset(top), width: less(w), height: less(t) });
          top += t;
          if (k < list.length - 1) want.push({ kind: 'h', a: i, b: list[k + 1], group: list, left: pct(left), top: pct(top), width: pct(w), height: '' });
        });
        left += w;
        if (c < cols - 1) want.push({ kind: 'v', a: c, b: c + 1, group: shares.map((_, i) => i), left: pct(left), top: '0', width: '', height: '100%' });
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
    function shift({ kind, a, b, group }, by) {
      const size = kind === 'v' ? stage.clientWidth : stage.clientHeight;
      const list = mine()[kind === 'v' ? 'cols' : 'rows'];
      const sum = group.reduce((n, k) => n + list[k], 0);
      const both = list[a] + list[b];
      const least = Math.min(both / 2, ((kind === 'v' ? 280 : 170) / size) * sum);
      const next = Math.max(least, Math.min(both - least, list[a] + (by / size) * sum));
      list[a] = next;
      list[b] = both - next;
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
        l.addEventListener('lostpointercapture', () => (l.removeEventListener('pointermove', move), busyWith(false), act.keepSizes(sizes)), { once: true });
      });
      l.addEventListener('dblclick', () => {
        const list = mine()[l.at.kind === 'v' ? 'cols' : 'rows'];
        glide(() => {
          for (const k of l.at.group) list[k] = 1;
          place();
        });
        act.keepSizes(sizes);
      });
      l.addEventListener('keydown', (e) => {
        const by = (l.at.kind === 'v' ? { ArrowLeft: -24, ArrowRight: 24 } : { ArrowUp: -24, ArrowDown: 24 })[e.key];
        if (by) shift(l.at, by), act.keepSizes(sizes), e.preventDefault();
      });
      stage.append(l);
      return l;
    }

    const moves = new Map(); // pane element -> its movement now
    function move(el, frames, ms) {
      moves.get(el)?.cancel();
      const run = RH.motion.play(el, frames, ms);
      if (run) moves.set(el, run);
      return run;
    }
    const over = (r, to) => `translate(${r.left - to.left}px, ${r.top - to.top}px) scale(${r.width / to.width}, ${r.height / to.height})`;
    const rectsNow = () => new Map([...all].filter(([x, p]) => shown.includes(x) || p.el.classList.contains('leaving')).map(([x, p]) => [x, p.el.getBoundingClientRect()]));
    // Those that stay go from where they are now, also half way through an earlier movement.
    function settle(before) {
      for (const x of shown) {
        const { el } = pane(x);
        const was = before.get(x);
        if (!was || !was.width) continue;
        moves.get(el)?.cancel();
        const to = el.getBoundingClientRect();
        if (Math.abs(was.left - to.left) + Math.abs(was.top - to.top) + Math.abs(was.width - to.width) + Math.abs(was.height - to.height) > 2) move(el, [{ transform: over(was, to) }, { transform: 'none' }], 340);
      }
    }
    function glide(change) {
      const before = rectsNow();
      change();
      settle(before);
    }

    // Shows these, in this order. enter: { id, from, way }: the new one grows out of a rect, or comes in
    // from a side; the others glide to their new places. to: where the one that leaves goes, e.g. its
    // marker. still: nothing moves.
    function show(ids, columns, { id, from, way, to: exit, still } = {}) {
      const before = rectsNow();
      const left = shown.filter((x) => !ids.includes(x));
      shown = [...ids];
      cols = columns;
      shown.forEach(pane); // a new one must be there to be turned on
      for (const [x, p] of all) {
        const up = shown.includes(x);
        if (up) p.el.classList.remove('leaving');
        if (up || still || !left.includes(x)) p.el.classList.toggle('on', up);
      }
      if (!still) left.forEach((x) => leave(x, exit));
      for (const [x, p] of all) if (!p.frame && !/\b(on|leaving)\b/.test(p.el.className)) drop(x);
      place();
      if (still) return;
      settle(before);
      for (const x of shown) {
        if (x !== id || before.get(x)) continue;
        const { el } = pane(x);
        moves.get(el)?.cancel();
        const at = el.getBoundingClientRect();
        if (at.width) move(el, [{ transform: from ? over(from, at) : `translateX(${(way || 1) * 32}px)`, opacity: 0 }, { opacity: 1, offset: from ? 0.35 : 0.6 }, { transform: 'none', opacity: 1 }], 340);
      }
    }
    // Shrinks into `to`, or fades where it is.
    function leave(x, to) {
      const p = all.get(x);
      const at = p.el.getBoundingClientRect();
      const end = () => {
        if (shown.includes(x) || all.get(x) !== p) return;
        p.el.classList.remove('on', 'leaving');
        if (!p.frame) drop(x);
      };
      p.el.classList.remove('on');
      if (!at.width) return end();
      p.el.classList.add('leaving');
      const run = move(p.el, [{ transform: 'none', opacity: 1 }, { transform: to ? over(to, at) : 'scale(.94)', opacity: 0 }], 260);
      if (run) run.finished.then(end, () => {});
      else end();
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
        if (!p.frame && !shown.includes(id) && !p.el.classList.contains('leaving')) drop(id);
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

    // Above the frame, which stays in use: what to do there. null takes it away.
    function tip(id, text, buttons = []) {
      const p = all.get(id);
      if (!p) return;
      p.tip.hidden = !text;
      p.tip.replaceChildren(...(text ? [h('p', {}, text), h('div', { class: 'more' }, buttons.map(([label, go]) => h('button', { onclick: go }, label)))] : []));
    }

    // --- the line above each ---------------------------------------------------------------------

    let menu = null; // { id, el, button }
    function closeMenu(back) {
      if (!menu) return false;
      const { el, button } = menu;
      menu = null;
      RH.motion.leave(el, 'translateY(-4px) scale(.97)', 130, () => el.remove());
      button.setAttribute('aria-expanded', 'false');
      if (back) button.focus();
      act.menuChanged();
      return true;
    }
    // groups: [[name, label, hotkey, action, title, small text]] each, with a line between two groups.
    function openMenu(id, button, groups, { label: called = 'More', hint } = {}) {
      const what = button.dataset.do;
      if (menu && menu.id === id && menu.what === what) return closeMenu(true);
      closeMenu();
      const el = h('div', { class: 'menu', role: 'menu', 'aria-label': called }, groups.flatMap((items, i) => [
        i ? h('hr') : null,
        ...items.filter(Boolean).map(([name, label, key, go, title, small]) =>
          h('button', { role: 'menuitem', 'data-do': name, title: title || '', onclick: () => (closeMenu(true), go()) }, h('span', {}, label, small ? h('small', {}, small) : ''), key ? h('kbd', {}, key) : '')),
      ]), hint ? h('p', { class: 'hint' }, hint) : null);
      // In the stage, not in the box: a low box would cut it off.
      const at = pane(id).el;
      stage.append(el);
      const below = at.offsetTop + 32;
      const edge = stage.getBoundingClientRect().right - button.getBoundingClientRect().right; // under its button
      el.style.right = Math.max(4, Math.min(what === 'more' ? stage.clientWidth - at.offsetLeft - at.offsetWidth + 6 : edge, stage.clientWidth - el.offsetWidth - 4)) + 'px';
      el.style.top = Math.max(4, Math.min(below, stage.clientHeight - el.offsetHeight - 6)) + 'px';
      menu = { id, el, button, what };
      button.setAttribute('aria-expanded', 'true');
      RH.motion.play(el, [{ transform: 'translateY(-4px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
      el.firstChild.focus();
      act.menuChanged();
    }

    // What of this side chat goes to the main chat?
    function askUse(id) {
      const button = all.get(id)?.head.querySelector('[data-do=use]');
      if (!button || !shown.includes(id)) return;
      openMenu(id, button, [[
        ['answer', 'Last answer', '', () => act.useAnswer(id), '', 'All of it'],
        ['summary', 'Short summary', '', () => act.useSummary(id), '', 'Asks for 3 lines here, and you press Send'],
      ]], { label: 'Use in main chat', hint: 'For less, select it first, e.g. one line' });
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
        const state = s.busy.get(id);
        redraw(p.head, () => [
          h('span', { class: 'num' }, c.n),
          h('div', { class: 'path', title: name + ': ' + (c.question || 'Please explain this.') },
            (s.paths.get(id) || []).slice(1, -1).flatMap((n) => [
              h('button', { 'data-key': id + 'p' + n.id, title: 'Open ' + (n.subject || 'Untitled'), onclick: () => act.open(n.id, {}) }, n.subject || 'Untitled'),
              h('span', { class: 'sep', 'aria-hidden': 'true' }, '\u203a')]),
            h('b', {}, name)),
          state === 'busy' ? h('span', { class: 'works', role: 'img', 'aria-label': 'Answering', title: 'Answering' }, h('i'), h('i'), h('i')) : '',
          state === 'new' ? h('span', { class: 'bell', role: 'img', 'aria-label': 'Answer ready', title: 'Answer ready' }, icon('bell')) : '',
          h('button', {
            class: 'tool wide use' + (s.sums.get(id)?.ready ? ' hot' : ''), 'data-key': id + 'use', 'data-do': 'use', 'aria-haspopup': 'menu', 'aria-expanded': String(!!menu && menu.id === id && menu.what === 'use'),
            title: tip(s.sums.get(id)?.ready ? 'Puts the summary into the main chat\u2019s message box' : 'Puts what you selected here into the main chat\u2019s message box, or the last answer', s.keys.back), onclick: (e) => e.detail < 2 && act.use(id), // a double click is one click
          }, s.sums.get(id)?.ready ? 'Use the summary' : 'Use in main chat'),
          h('button', { class: 'tool wide', 'data-key': id + 'source', 'data-do': 'source', title: tip('Go to the lines this is about', s.keys.source), 'aria-label': 'Source', onclick: () => act.toSource(id) }, icon('source'), h('span', {}, 'Source')),
          h('button', {
            class: 'tool', 'data-key': id + 'more', 'data-do': 'more', title: 'More', 'aria-label': 'More for ' + name, 'aria-haspopup': 'menu', 'aria-expanded': String(!!menu && menu.id === id && menu.what === 'more'),
            onclick: (e) => openMenu(id, e.currentTarget, [
              [['done', 'Mark as done', '', () => act.understood(id), 'Closes it and ticks it off. You can open it again.']],
              [['link', 'Add from another side chat', s.keys.link, () => act.link(id), 'Its passages or its latest answer, e.g. from Geometry into Algebra'],
                shown.length > 1 && ['only', 'Show only this one', '', () => act.only(id)],
                !s.popped.has(id) && ['pop', 'Open in its own window', '', () => act.popOut(id)]],
              [['remove', 'Remove from the list', '', () => act.remove(id), 'The chat itself stays on claude.ai']],
            ]),
          }, icon('more')),
          h('button', { class: 'tool', 'data-key': id + 'hide', 'data-do': 'hide', title: 'Close this side chat (it stays in the row above)', 'aria-label': 'Close ' + name, onclick: () => act.hide(id) }, icon('close')),
        ]);
        if (menu && menu.id === id) menu.button = p.head.querySelector(`[data-do=${menu.what}]`);
      }
    }

    // Keys inside an open menu. Returns true when it used the key.
    function key(e) {
      if (!menu) return false;
      const items = [...menu.el.querySelectorAll('[role=menuitem]')];
      const i = items.indexOf(e.composedPath()[0]);
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
      if (to !== undefined) items.at(to % items.length).focus();
      else if (e.key === 'Escape') closeMenu(true);
      else return false;
      return true;
    }

    return {
      show, setSizes: (s) => (sizes = s), addFrame, dropFrame, say, tip, render, key, place, closeMenu, askUse,
      rect: (id) => all.get(id)?.el.getBoundingClientRect(),
      menuEl: () => menu && menu.el,
    };
  };
})();
