// The docked panel: tabs, the path of the open side chat, its actions, the frames, and the list.
// It only draws and reports clicks. main.js decides.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const { h, many } = RH;
  const { edge: EDGE } = RH.PANEL;

  const ICONS = {
    list: 'M3 4.5h10M3 8h10M3 11.5h6',
    close: 'M4 4l8 8M12 4l-8 8',
    source: 'M6 3.5 3 6.5l3 3M3 6.5h6.5a3.5 3.5 0 0 1 3.5 3.5v2.5',
    back: 'M13 3.5v9M10 8H3M6 5 3 8l3 3',
    link: 'M7 9.5a2.4 2.4 0 0 0 3.4 0l2-2A2.4 2.4 0 0 0 9 4.1l-.8.8M9 6.5a2.4 2.4 0 0 0-3.4 0l-2 2A2.4 2.4 0 0 0 7 11.9l.8-.8',
    pop: 'M9 3h4v4M13 3 8 8M6.5 4H4.2A1.2 1.2 0 0 0 3 5.2v6.6A1.2 1.2 0 0 0 4.2 13h6.6a1.2 1.2 0 0 0 1.2-1.2V9.5',
    done: 'M3.5 8.5l3 3 6-7',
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

  RH.makePanel = function (shadow, act) {
    const sheet = h('div', { class: 'sheet' });
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Side chats' });
    const listButton = h('button', { class: 'tool', 'data-do': 'list', onclick: () => act.toggleList() }, icon('list'));
    const closeButton = h('button', { class: 'tool', 'data-do': 'close', 'aria-label': 'Close the panel', onclick: () => act.closePanel() }, icon('close'));
    const path = h('div', { class: 'path' });
    const tools = h('div', { class: 'tools' });
    const sub = h('div', { class: 'sub' }, path, tools);
    const strip = h('div', { class: 'strip', hidden: true });
    const stage = h('div', { class: 'stage' });
    const notice = h('div', { class: 'notice', hidden: true });
    const list = h('div', { class: 'list', hidden: true });
    stage.append(notice);
    const inner = h('div', { class: 'inner' }, h('div', { class: 'bar' }, listButton, tabs, closeButton), sub, strip, stage, list);
    const grip = h('div', { class: 'grip', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Panel width', tabIndex: 0, title: 'Drag to resize' });
    const el = h('section', { class: 'panel', role: 'complementary', 'aria-label': 'Side chats', hidden: true }, sheet, inner, grip);
    const scrim = h('button', { class: 'scrim', hidden: true, onclick: () => act.closePanel() }, h('span', {}, 'Back to the chat'));
    shadow.append(scrim, el);

    let wanted = RH.PANEL.best;
    let size = RH.panelSize(innerWidth, wanted);
    let shown = false;
    let run = null; // the opening or closing movement

    // --- size, and making room -------------------------------------------------------------------

    const taken = (width) => width + 2 * EDGE;
    const room = (width) => {
      const t = taken(width);
      return `body { margin-right: ${t}px !important; width: auto !important; min-width: 0 !important; max-width: calc(100vw - ${t}px) !important; }
body > * { max-width: 100% !important; }`;
    };
    const boxNow = () => RH.page.boxArea();
    const middle = (b) => b && (b.left + b.right) / 2;

    // Moves the page's chat column aside, or covers it. See sharePanel in place.js.
    function fit() {
      size = shown
        ? RH.sharePanel(innerWidth, wanted, (width) => (RH.page.style(width ? room(width) : ''), boxNow()))
        : (RH.page.style(''), { ...RH.panelSize(innerWidth, wanted), dim: false });
      el.style.width = size.width + 'px';
      el.classList.toggle('over', size.side === 'over');
      if (size.dim && scrim.hidden) RH.motion.play(scrim, [{ opacity: 0 }, { opacity: 1 }], 240);
      scrim.hidden = !size.dim;
      scrim.style.right = taken(size.width) + 'px';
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
      if (glide && was && now && Math.abs(was - now) > 1 && RH.motion.play(RH.page.column(), [{ transform: `translateX(${was - now}px)` }, { transform: 'none' }], 340)) act.moved(400);
      else act.moved(0);
    }
    // The page changed: claude.ai may have opened or closed its own panel or sidebar.
    function check() {
      if (!shown || run || el.classList.contains('sizing')) return;
      const b = boxNow();
      if (!b || (last && Math.abs(b.left - last.left) < 24 && Math.abs(b.right - last.right) < 24)) return;
      makeRoom(false);
    }

    function setWidth(px, done) {
      wanted = RH.panelSize(innerWidth, px).width;
      makeRoom(false);
      grip.setAttribute('aria-valuenow', String(size.width));
      if (done) act.keepWidth(wanted);
    }
    grip.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      el.classList.add('sizing'); // the frames must not swallow the drag
      const off = e.clientX - el.getBoundingClientRect().left;
      const move = (m) => setWidth(innerWidth - EDGE - m.clientX + off);
      grip.addEventListener('pointermove', move);
      grip.addEventListener('lostpointercapture', () => {
        el.classList.remove('sizing');
        grip.removeEventListener('pointermove', move);
        setWidth(wanted, true);
      }, { once: true });
    });
    addEventListener('resize', () => makeRoom(false));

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
        return makeRoom(true);
      }
      el.hidden = false;
      makeRoom(from !== 'still');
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

    // --- frames ----------------------------------------------------------------------------------
    // A frame reloads when it moves in the page, so once added it stays put until it is dropped.

    let front = null;
    function addFrame(url, name) {
      const f = h('iframe', { class: 'frame', src: url, title: 'Side chat: ' + name });
      f.inert = true;
      stage.append(f);
      return f;
    }
    // from: a rect it grows out of. way: 1 or -1, the side it comes in from. Otherwise it just shows.
    function showFrame(f, { from, way } = {}) {
      if (front === f) return;
      const old = front;
      front = f;
      if (old) old.inert = true;
      for (const x of stage.querySelectorAll('.frame')) if (x !== old && x !== f) x.classList.remove('on', 'top');
      const away = () => old && old !== front && old.classList.remove('on');
      if (old) old.classList.remove('top');
      if (!f) return away();
      f.classList.add('on', 'top');
      const to = f.getBoundingClientRect();
      const start = from ? `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` : way ? `translateX(${way * 32}px)` : null;
      const anim = start && shown && !run && RH.motion.play(f, [{ transform: start, opacity: 0 }, { opacity: 1, offset: from ? 0.35 : 0.6 }, { transform: 'none', opacity: 1 }], 320);
      if (anim) anim.finished.then(away, away);
      else away();
    }
    function dropFrame(f) {
      if (front === f) front = null;
      f.remove();
    }

    // Over the frame: loading, or the chat is somewhere else. null shows the frame.
    // buttons: [[label, action]]
    let said = null;
    function say(text, buttons = [], busy) {
      if (said === text) return;
      said = text;
      if (!text) {
        const gone = RH.motion.play(notice, [{ opacity: 1 }, { opacity: 0 }], 200);
        const hide = () => said || (notice.hidden = true);
        if (gone) gone.finished.then(hide, hide);
        else hide();
        return;
      }
      notice.replaceChildren(busy ? h('div', { class: 'pulse', 'aria-hidden': 'true' }) : '', h('p', { role: 'status' }, text),
        buttons.length ? h('div', { class: 'more' }, buttons.map(([label, go], i) => h('button', { class: i ? '' : 'go', onclick: go }, label))) : '');
      notice.hidden = false;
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

    // s: { chats, active, view: 'chat' | 'list', all, query, groups, self, popped, busy, tray, keys, path }
    let state = null;
    let scrolledTo = null;
    function render(s) {
      state = s;
      const at = s.chats.find((c) => c.id === s.active);
      redraw(tabs, () => s.chats.filter((c) => !c.understood || c.id === s.active).map((c) =>
        h('button', {
          class: 'tab ' + (s.busy.get(c.id) || ''), role: 'tab', 'data-key': c.id, 'data-id': c.id, tabIndex: c.id === s.active ? 0 : -1,
          'aria-selected': String(c.id === s.active && s.view === 'chat'), title: (c.subject || 'Untitled') + ': ' + (c.question || 'Please explain this.'),
          onclick: () => act.open(c.id, {}),
        }, h('span', { class: 'num' }, c.n), h('span', { class: 'name' }, c.subject || 'Untitled'), h('span', { class: 'dot', 'aria-hidden': 'true' }))));
      const on = tabs.querySelector('[aria-selected=true]');
      if (on && scrolledTo !== s.active) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      scrolledTo = s.active;
      listButton.setAttribute('aria-pressed', String(s.view === 'list'));
      listButton.setAttribute('aria-label', s.view === 'list' && at ? 'Back to the side chat' : 'List of side chats');
      listButton.title = tipFor('List', s.keys.map);
      closeButton.title = tipFor('Close', s.keys.panel);

      const chat = s.view === 'chat' && at;
      sub.hidden = !chat;
      stage.classList.toggle('off', s.view === 'list');
      list.hidden = s.view !== 'list';
      if (chat) {
        redraw(path, () => s.path.flatMap((n, i) => {
          const end = i === s.path.length - 1;
          const name = n.subject || 'Untitled';
          return [
            i ? h('span', { class: 'sep', 'aria-hidden': 'true' }, '\u203a') : null,
            end ? h('b', { title: name }, name) : h('button', { 'data-key': 'p' + n.id, title: i ? name : 'To the main chat', onclick: () => (i ? act.open(n.id, {}) : act.toMain()) }, name),
          ].filter(Boolean);
        }));
        const tool = (name, label, key, go, text) => h('button', { class: 'tool' + (text ? ' wide' : ''), 'data-key': name, 'data-do': name, title: tipFor(label, key), 'aria-label': label, onclick: go }, icon(name), text || '');
        redraw(tools, () => [
          tool('source', 'Go to the source passage', s.keys.source, () => act.toSource(at.id), 'Source'),
          tool('back', 'Bring the selected text back to the main chat', s.keys.back, () => act.back(at.id)),
          tool('link', 'Link another side chat into this one', s.keys.link, () => act.link(at.id)),
          s.popped.has(at.id) ? null : tool('pop', 'Pop out into its own window', '', () => act.popOut(at.id)),
          tool('done', 'Understood: put this side chat away', '', () => act.understood(at.id)),
        ].filter(Boolean));
      }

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
    let forget = null; // waiting for a second press before it is removed
    const search = h('input', { type: 'text', class: 'search', placeholder: 'Search, e.g. algebra', 'aria-label': 'Search side chats', oninput: () => act.search(search.value) });
    const rowsBox = h('div', { class: 'rows', role: 'tree', 'aria-label': 'Side chats' });
    const scope = h('div', { class: 'scope', role: 'group', 'aria-label': 'Which side chats' });
    list.append(h('div', { class: 'top' }, scope, search), rowsBox, h('div', { class: 'foot' }, h('span', { class: 'grow' }),
      h('button', { class: 'plain', onclick: () => act.showKeys() }, 'Hotkeys'), h('button', { class: 'plain', onclick: () => act.showCheck() }, 'Check this page')));

    const groupsNow = () => (state.all ? state.groups : state.chats.length ? [{ chat: null, rows: state.chats }] : []);
    const rowsNow = () => groupsNow().flatMap((g) => g.rows);

    function drawList() {
      const s = state;
      const rows = rowsNow();
      if (!rows.some((r) => r.id === picked)) picked = (rows.find((r) => r.id === s.active) || rows[0] || {}).id || null;
      search.hidden = !s.all;
      if (search.value !== s.query) search.value = s.query;
      redraw(scope, () => [['This conversation', false], ['All conversations', true]].map(([label, all]) =>
        h('button', { 'data-key': label, 'aria-pressed': String(s.all === all), onclick: () => act.showAll(all) }, label)));
      redraw(rowsBox, () => {
        if (!rows.length) {
          return [s.all && s.query
            ? h('p', { class: 'hint' }, 'Nothing found for \u201c' + s.query + '\u201d')
            : h('p', { class: 'hint' }, 'No side chats here yet. Select a line, then press ', h('kbd', {}, RH.keyLabel('ask', s.keys)), '.')];
        }
        return groupsNow().flatMap((g) => [
          g.chat && h('button', { class: 'group', 'data-key': 'g' + g.chat.id, title: 'Go to this conversation', onclick: () => act.toConversation(g.chat.id) },
            h('span', {}, g.chat.subject || 'Untitled'), g.chat.id === s.self ? h('i', {}, 'on screen') : ''),
          ...g.rows.map(row),
        ].filter(Boolean));
      });
    }

    function row(r) {
      const s = state;
      const on = r.id === picked;
      const word = r.understood ? 'Understood' : s.popped.has(r.id) ? 'In a window' : r.id === s.active ? 'Open' : r.url ? '' : 'Not sent';
      const acts = on && [
        h('button', { 'data-key': 'o' + r.id, onclick: () => act.open(r.id, {}) }, 'Open', h('kbd', {}, 'Enter')),
        h('button', { 'data-key': 's' + r.id, onclick: () => act.toSource(r.id) }, 'Source', h('kbd', {}, 'J')),
        r.understood ? '' : h('button', { 'data-key': 'u' + r.id, onclick: () => act.understood(r.id) }, 'Understood', h('kbd', {}, 'U')),
        h('button', { 'data-key': 'd' + r.id, onclick: () => drop(r.id) }, forget === r.id ? 'Press again to remove' : 'Remove', forget === r.id ? '' : h('kbd', {}, 'Del')),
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
      forget = null;
      drawList();
      focusList();
    }
    function drop(id) {
      if (forget !== id) {
        forget = id;
        return drawList();
      }
      forget = null;
      act.remove(id);
    }
    function focusList() {
      (rowsBox.querySelector('.row[aria-selected=true]') || scope.querySelector('[aria-pressed=true]')).focus();
    }

    // Keys pressed while the focus is on the panel's own parts. Returns true when it used the key.
    function key(e) {
      const on = e.composedPath()[0];
      if (e.ctrlKey || e.altKey || e.metaKey) return false;
      if (e.key === 'Escape') {
        if (state.view === 'list' && state.active) act.toggleList();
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
        else if (/^u$/i.test(e.key)) act.understood(picked);
        else if (e.key === 'Delete') drop(picked);
        else return false;
      } else return false;
      e.preventDefault();
      return true;
    }

    return {
      el, open, close, render, addFrame, showFrame, dropFrame, say, key, focusList, setWidth, check,
      isOpen: () => shown,
      covers: () => !!size.dim, // the chat behind cannot be used
      focusTab: () => (tabs.querySelector('[aria-selected=true]') || closeButton).focus(),
      // Where cards and messages go while the panel is open.
      area: () => (shown ? { right: EDGE + 10, width: Math.min(380, size.width - 20), top: EDGE + 92, bottom: innerHeight - EDGE - 10 } : null),
    };
  };
})();
