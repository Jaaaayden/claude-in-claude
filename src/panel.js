// The section of the window for side chats: a row with all of them, the open ones below it (panes.js),
// and the list.
// It only draws and reports clicks. main.js decides.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const { h, many } = RH;

  const ICONS = {
    list: 'M3 4.5h10M3 8h10M3 11.5h6',
    close: 'M4 4l8 8M12 4l-8 8',
    source: 'M6 3.5 3 6.5l3 3M3 6.5h6.5a3.5 3.5 0 0 1 3.5 3.5v2.5',
    more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
    columns: 'M3 3.5h10v9H3zM8 3.5v9',
    stack: 'M3 3.5h10v9H3zM3 8h10',
    bell: 'M8 2.6a3.6 3.6 0 0 0-3.6 3.6c0 3.2-1.4 4.4-1.4 4.4h10s-1.4-1.2-1.4-4.4A3.6 3.6 0 0 0 8 2.6zM6.8 12.8a1.3 1.3 0 0 0 2.4 0',
  };
  function icon(name) {
    const make = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      return el;
    };
    const svg = make('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' });
    svg.append(make('path', { d: ICONS[name] }));
    return svg;
  }

  RH.icon = icon;

  RH.makePanel = function (shadow, act) {
    const sheet = h('div', { class: 'sheet' });
    const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Side chats' });
    const wayButton = h('button', { class: 'tool', 'data-do': 'way', hidden: true, onclick: () => act.setStacked(!stacked) });
    const listButton = h('button', { class: 'tool wide', 'data-do': 'list', onclick: () => act.toggleList() }, icon('list'), 'List');
    const closeButton = h('button', { class: 'tool', 'data-do': 'close', 'aria-label': 'Close the panel', onclick: () => act.closePanel() }, icon('close'));
    const strip = h('div', { class: 'strip', hidden: true });
    const stage = h('div', { class: 'stage' });
    const list = h('div', { class: 'list', hidden: true });
    const inner = h('div', { class: 'inner' }, h('div', { class: 'bar' }, tabs, wayButton, listButton, closeButton), strip, stage, list);
    const grip = h('div', { class: 'grip', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Panel width', tabIndex: 0, title: 'Drag to resize, double-click to fill the free space' });
    const el = h('section', { class: 'panel', role: 'complementary', 'aria-label': 'Side chats', hidden: true }, sheet, inner, grip);
    const scrim = h('button', { class: 'scrim', hidden: true, onclick: () => act.closePanel() }, h('span', {}, 'Back to the chat'));
    shadow.append(scrim, el);
    const panes = RH.makePanes(stage, act, icon, (on) => el.classList.toggle('sizing', on));

    let wanted = null; // the width the person chose for one side chat; null: what is free
    let stacked = false; // the person wants them on top of each other
    let ids = []; // the side chats on show
    let size = { side: 'beside', width: RH.PANEL.best, cols: 1, dim: false };
    let shown = false;
    let run = null; // the opening or closing movement

    // --- size, and making room -------------------------------------------------------------------

    const boxNow = () => RH.page.boxArea();
    const middle = (b) => b && (b.left + b.right) / 2;

    // Moves the page's chat column aside, or covers it. See sharePanel in place.js.
    const share = (n, way) => RH.sharePanel(innerWidth, wanted, (width) => (RH.page.giveRoom(width), boxNow()), { n, rows: RH.rowsIn(innerHeight), stacked: way });
    let slide = null; // the chat column on its way: where it is then says nothing about its place
    function fit() {
      if (slide) slide.cancel();
      slide = null;
      const n = Math.max(1, ids.length);
      const both = shown && n > 1 && !el.classList.contains('sizing') && share(n, !stacked).cols; // could they stand the other way as well?
      if (shown) size = share(n, stacked);
      else RH.page.giveRoom(0);
      if (!el.classList.contains('sizing')) wayButton.hidden = !both || both === size.cols;
      el.style.width = size.width + 'px';
      el.classList.toggle('over', size.side === 'over');
      if (size.dim && shown && scrim.hidden) RH.motion.play(scrim, [{ opacity: 0 }, { opacity: 1 }], 240);
      scrim.hidden = !(size.dim && shown);
      scrim.style.right = size.width + 'px';
    }
    // Is there room for this many at once?
    function canHold(n) {
      if (n > RH.PANEL.most) return false;
      if (!shown) return n <= RH.rowsIn(innerHeight);
      if (slide) slide.cancel();
      const { cols } = share(n, stacked);
      fit(); // trying it moved the page
      return Math.ceil(n / cols) <= RH.rowsIn(innerHeight);
    }
    let last = null; // the message box after the last fit
    let watched = null;
    const sizes = new ResizeObserver(() => check());
    function makeRoom(glide) {
      const was = middle(boxNow());
      fit();
      last = boxNow();
      const now = middle(last);
      if (last && RH.page.messageBox() !== watched) {
        sizes.disconnect();
        sizes.observe((watched = RH.page.messageBox()));
      }
      if (glide && was && now && Math.abs(was - now) > 1) slide = RH.motion.play(RH.page.column(), [{ transform: `translateX(${was - now}px)` }, { transform: 'none' }], 340);
      if (slide) act.moved(400);
      else act.moved(0);
    }
    // The page changed: claude.ai may have opened or closed its own panel or sidebar.
    function check() {
      if (!shown || run || el.classList.contains('sizing')) return;
      const b = boxNow();
      if (!b || (last && Math.abs(b.left - last.left) < 24 && Math.abs(b.right - last.right) < 24)) return;
      relayout();
    }

    function relayout() {
      makeRoom(false);
      panes.show(ids, size.cols, { still: true });
      const most = size.cols * RH.rowsIn(innerHeight);
      if (shown && ids.length > most) act.trim(most);
    }

    // px: the width of the whole panel.
    function setWidth(px, done) {
      wanted = Math.round(Math.max(RH.PANEL.min, Math.min(innerWidth - 56, px)) / size.cols);
      relayout();
      grip.setAttribute('aria-valuenow', String(size.width));
      if (done) act.keepWidth(wanted);
    }
    grip.addEventListener('dblclick', () => {
      wanted = null;
      act.keepWidth(null);
      makeRoom(true);
      panes.show(ids, size.cols);
    });
    grip.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      el.classList.add('sizing'); // the frames must not swallow the drag
      const off = e.clientX - el.getBoundingClientRect().left;
      let moved = false; // a click is not a choice of width
      const move = (m) => {
        if (!moved && Math.abs(m.clientX - e.clientX) < 3) return;
        moved = true;
        setWidth(innerWidth - m.clientX + off);
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('lostpointercapture', () => {
        el.classList.remove('sizing');
        grip.removeEventListener('pointermove', move);
        if (moved) setWidth(size.width, true);
      }, { once: true });
    });
    addEventListener('resize', () => {
      relayout();
    });
    function setStacked(on) {
      stacked = on;
      makeRoom(shown);
      panes.show(ids, size.cols);
      if (state) render(state);
    }

    // --- opening and closing ---------------------------------------------------------------------

    // Out of `from` (a marker), or in from the right edge.
    const edge = () => {
      const r = el.getBoundingClientRect();
      return { left: r.left + 48, top: r.top + 12, width: r.width - 48, height: r.height - 24 };
    };
    async function settle() {
      const mine = run;
      const closed = await mine.ended();
      if (run !== mine) return;
      if (closed) el.hidden = true;
      mine.drop();
      run = null;
      check();
    }
    function open(from) {
      if (shown) return;
      shown = true;
      if (run) { // it was on its way out: turn around
        run.back();
        makeRoom(true);
        return panes.show(ids, size.cols, { still: true });
      }
      el.hidden = false;
      makeRoom(from !== 'still');
      panes.show(ids, size.cols, { still: true });
      if (from === 'still') return;
      run = RH.motion.grow(sheet, inner, from || edge());
      if (run) settle();
    }
    function close(to) {
      if (!shown) return;
      shown = false;
      makeRoom(true);
      if (run) return run.back();
      run = RH.motion.grow(sheet, inner, to || edge());
      if (!run) return void (el.hidden = true);
      run.list.forEach((a) => a.finish());
      run.back();
      settle();
    }

    // The side chats on show, in order. enter: see panes.js.
    function setPanes(next, enter = {}) {
      const grew = next.length !== ids.length;
      ids = [...next];
      if (grew && shown) makeRoom(!enter.still);
      panes.show(ids, size.cols, shown && !run ? enter : { still: true });
    }

    // --- drawing ---------------------------------------------------------------------------------

    // Draws `make()` into `slot`, keeping the focus on the same item.
    function redraw(slot, make) {
      const at = shadow.activeElement;
      const key = at && slot.contains(at) && at.dataset.key;
      slot.replaceChildren(...make());
      const again = key && slot.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (again) again.focus({ preventScroll: true });
    }
    const tipFor = (text, key) => text + (key ? ' (' + key + ')' : '');

    // s: { chats, active, view: 'chat' | 'list', all, query, groups, self, popped, busy, tray, keys, paths }
    let state = null;
    const WORD = { busy: 'Answering', new: 'Answer ready' };
    let scrolledTo = null;
    function render(s) {
      state = s;
      RH.motion.flip(tabs, () => redraw(tabs, () => s.chats.filter((c) => !c.understood || ids.includes(c.id)).map((c) => {
        const up = ids.includes(c.id) && s.view === 'chat';
        const state = s.busy.get(c.id);
        return h('button', {
          class: 'tab ' + (up ? 'up ' : '') + (state || ''), 'data-key': c.id, 'data-id': c.id,
          'aria-pressed': String(up), 'aria-current': String(up && c.id === s.active), title: (c.subject || 'Untitled') + ': ' + (c.question || 'Please explain this.') + (state ? '\n' + WORD[state] : ''),
          onclick: () => act.toggleChat(c.id, null, true),
        }, h('span', { class: 'num' }, c.n), h('span', { class: 'name' }, c.subject || 'Untitled'), state ? h('span', { class: 'dot', role: 'img', 'aria-label': WORD[state] }) : '');
      })));
      const on = tabs.querySelector('[aria-current=true]');
      if (on && scrolledTo !== s.active) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      scrolledTo = s.active;
      listButton.setAttribute('aria-pressed', String(s.view === 'list'));
      listButton.title = tipFor(s.view === 'list' && ids.length ? 'Back to the side chats' : 'All side chats, also of other conversations', s.keys.map);
      closeButton.title = tipFor('Close', s.keys.panel);
      wayButton.replaceChildren(icon(stacked ? 'columns' : 'stack'));
      wayButton.title = stacked ? 'Put them side by side' : 'Stack them';
      wayButton.setAttribute('aria-label', wayButton.title);
      stage.classList.toggle('off', s.view === 'list');
      list.hidden = s.view !== 'list';
      panes.render(s, redraw);

      strip.hidden = !s.tray;
      if (s.tray) {
        redraw(strip, () => [
          h('button', { class: 'plain count', 'data-key': 't', onclick: () => act.showTray() }, many(s.tray, 'passage') + ' picked'), h('span', { class: 'grow' }),
          h('button', { 'data-key': 'i', onclick: () => act.into() }, 'Add to a side chat', s.keys.into ? h('kbd', {}, s.keys.into) : ''),
          h('button', { 'data-key': 'a', onclick: () => act.ask() }, 'New', s.keys.ask ? h('kbd', {}, s.keys.ask) : ''),
        ]);
      }
      if (s.view === 'list') drawList();
    }

    // --- the list --------------------------------------------------------------------------------

    let picked = null;
    const search = h('input', { type: 'text', class: 'search', placeholder: 'Search, e.g. algebra', 'aria-label': 'Search side chats', oninput: () => act.search(search.value) });
    const rowsBox = h('div', { class: 'rows', role: 'tree', 'aria-label': 'Side chats' });
    const scope = h('div', { class: 'scope', role: 'group', 'aria-label': 'Which side chats' });
    const projectButton = h('button', { class: 'plain where', 'data-do': 'project', title: 'Where new side chats start', onclick: () => act.showProject() });
    list.append(h('div', { class: 'top' }, scope, search), rowsBox, h('div', { class: 'foot' }, projectButton, h('span', { class: 'grow' }),
      h('button', { class: 'plain', onclick: () => act.showKeys() }, 'Hotkeys'), h('button', { class: 'plain', onclick: () => act.showCheck() }, 'Check this page')));

    let scopeWas = null;
    const groupsNow = () => (state.all ? state.groups : state.chats.length ? [{ chat: null, rows: state.chats }] : []);
    const rowsNow = () => groupsNow().flatMap((g) => g.rows);

    function drawList() {
      const s = state;
      const rows = rowsNow();
      if (!rows.some((r) => r.id === picked)) picked = (rows.find((r) => r.id === s.active) || rows[0] || {}).id || null;
      search.hidden = !s.all;
      projectButton.textContent = s.home === 'new' ? 'New ones get a project' : s.home ? 'New ones start in ' + RH.projectLabel(s.home) : 'New ones are normal chats';
      if (search.value !== s.query) search.value = s.query;
      redraw(scope, () => [['This conversation', false], ['All conversations', true]].map(([label, all]) =>
        h('button', { 'data-key': label, 'aria-pressed': String(s.all === all), onclick: () => act.showAll(all) }, label)));
      // Only a change of the list itself moves things, not typing in the search or another scope.
      const same = scopeWas === s.all + s.query;
      scopeWas = s.all + s.query;
      (same ? (f) => RH.motion.flip(rowsBox, f) : (f) => f())(() => redraw(rowsBox, () => {
        if (!rows.length) {
          return [s.all && s.query
            ? h('p', { class: 'hint' }, 'Nothing found for \u201c' + s.query + '\u201d')
            : h('p', { class: 'hint' }, 'No side chats here yet. Select a line in the chat, then click Ask or press ', h('kbd', {}, RH.keyLabel('ask', s.keys)), '.')];
        }
        return groupsNow().flatMap((g) => [
          g.chat && h('button', { class: 'group', 'data-key': 'g' + g.chat.id, title: 'Go to this conversation', onclick: () => act.toConversation(g.chat.id) },
            h('span', {}, g.chat.subject || 'Untitled'), g.chat.id === s.self ? h('i', {}, 'on screen') : ''),
          ...g.rows.map(row),
        ].filter(Boolean));
      }));
    }

    function row(r) {
      const s = state;
      const on = r.id === picked;
      const word = r.understood ? 'Done' : s.popped.has(r.id) ? 'In a window' : s.busy.get(r.id) ? WORD[s.busy.get(r.id)] : ids.includes(r.id) ? 'Open' : r.url ? '' : 'Not sent';
      const acts = on && [
        h('button', { 'data-key': 'o' + r.id, onclick: () => act.open(r.id, {}) }, 'Open', h('kbd', {}, 'Enter')),
        h('button', { 'data-key': 's' + r.id, onclick: () => act.toSource(r.id) }, 'Source', h('kbd', {}, 'J')),
        r.understood ? '' : h('button', { 'data-key': 'u' + r.id, title: 'Closes it and ticks it off', onclick: () => act.understood(r.id) }, 'Done', h('kbd', {}, 'D')),
        h('button', { 'data-key': 'd' + r.id, onclick: () => drop(r.id) }, 'Remove', h('kbd', {}, 'Del')),
      ];
      return h('div', {
        class: 'row' + (r.understood ? ' done' : ''), role: 'treeitem', tabIndex: on ? 0 : -1, 'data-key': r.id, 'data-id': r.id,
        'aria-selected': String(on), 'aria-level': String(r.depth + 1), style: 'margin-left:' + Math.min(r.depth, 5) * 18 + 'px',
        onclick: (e) => !e.target.closest('button') && pick(r.id),
        ondblclick: (e) => !e.target.closest('button') && act.open(r.id, {}),
      },
        h('span', { class: 'num' }, r.understood ? '\u2713' : r.n),
        h('div', { class: 'what' }, h('div', { class: 'line' }, h('b', {}, r.subject || 'Untitled'), h('span', { class: 'state' }, word)),
          h('div', { class: 'q' }, r.question || 'Please explain this.'), acts && h('div', { class: 'acts' }, acts)));
    }
    function pick(id) {
      picked = id;
      drawList();
      focusList();
    }
    function drop(id) {
      // The next one is picked, so that several can go one after the other.
      const rows = rowsNow();
      const i = rows.findIndex((r) => r.id === id);
      const under = (r) => r && r.depth > rows[i].depth;
      let k = i + 1;
      while (under(rows[k])) k++;
      picked = (rows[k] || rows[i - 1] || {}).id || null;
      act.remove(id);
    }
    // After a removal the focus was on something that is gone.
    const refocus = () => state && state.view === 'list' && shown && (!shadow.activeElement || !el.contains(shadow.activeElement)) && focusList();
    function focusList() {
      (rowsBox.querySelector('.row[aria-selected=true]') || scope.querySelector('[aria-pressed=true]')).focus();
    }

    // Keys pressed while the focus is on the panel's own parts. Returns true when it used the key.
    function key(e) {
      const on = e.composedPath()[0];
      if ((e.ctrlKey || e.metaKey) && /^z$/i.test(e.key) && on !== search && act.undo()) return e.preventDefault(), true;
      if (e.ctrlKey || e.altKey || e.metaKey) return false;
      if (panes.key(e)) return e.preventDefault(), true;
      if (e.key === 'Escape') {
        if (state.view === 'list' && ids.length) act.toggleList();
        else act.closePanel();
      } else if (on === grip && /^Arrow(Left|Right)$/.test(e.key)) setWidth(size.width + (e.key === 'ArrowLeft' ? 24 : -24), true);
      else if (on.closest('.tabs') && /^Arrow(Left|Right)$/.test(e.key)) act.step(e.key === 'ArrowRight' ? 1 : -1, true);
      else if (on === search) {
        if (e.key !== 'ArrowDown' && e.key !== 'Enter') return false;
        focusList();
      } else if (state.view === 'list' && on.closest('.rows') && rowsNow().length) {
        const rows = rowsNow();
        const i = rows.findIndex((r) => r.id === picked);
        const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
        if (to !== undefined) pick(rows[Math.max(0, Math.min(rows.length - 1, to))].id);
        else if (e.key === 'Enter' && on.localName !== 'button') act.open(picked, {});
        else if (/^j$/i.test(e.key)) act.toSource(picked);
        else if (/^[du]$/i.test(e.key)) act.understood(picked); // U: as in 0.4
        else if (e.key === 'Delete') drop(picked);
        else return false;
      } else return false;
      e.preventDefault();
      return true;
    }

    // A click elsewhere closes an open menu.
    shadow.addEventListener('pointerdown', (e) => {
      const menu = panes.menuEl();
      if (menu && !menu.contains(e.target) && !e.target.closest('[aria-haspopup=menu]')) panes.closeMenu();
    }, true);

    return {
      el, open, close, render, setPanes, canHold, key, focusList, setWidth, check, setStacked, refocus, setSizes: panes.setSizes,
      addFrame: panes.addFrame, dropFrame: panes.dropFrame, say: panes.say, tip: panes.tip, paneRect: panes.rect, closeMenu: panes.closeMenu, askUse: panes.askUse,
      setColumn: (width) => (wanted = width),
      isOpen: () => shown,
      menuRect: () => panes.menuEl()?.getBoundingClientRect() || null,
      chipRect: (id) => tabs.querySelector(`[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect() || null,
      rect: () => el.getBoundingClientRect(),
      // One gentle ring where an answer has just come in.
      ring(id) {
        const { play } = RH.motion;
        play(el.querySelector(`.pane.on[data-id="${CSS.escape(id)}"] .bell svg`), [0, -16, 13, -8, 5, 0].map((d) => ({ transform: `rotate(${d}deg)` })), 900, { easing: 'ease-in-out' });
        play(tabs.querySelector(`[data-id="${CSS.escape(id)}"] .dot`), [{ transform: 'none' }, { transform: 'scale(1.9)' }, { transform: 'none' }], 900, { easing: 'ease-in-out' });
      },
      covers: () => shown && !!size.dim, // the chat behind cannot be used
      focusTab: () => (tabs.querySelector('[aria-current=true]') || closeButton).focus(),
      about: () => size.side + ' ' + size.width + ' x' + size.cols,
      // Where cards and messages go while the panel is open: over the side chat in use.
      area() {
        if (!shown) return null;
        const p = state && state.view === 'chat' && state.active && !run && panes.rect(state.active);
        const at = p && p.width ? p : { right: innerWidth, width: size.width, top: RH.PANEL.bar };
        return { right: innerWidth - at.right + 10, width: Math.min(380, at.width - 20), top: at.top + 38, bottom: innerHeight - 10 };
      },
    };
  };
})();
