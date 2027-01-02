// Small things on top: a chip for picked passages, one card at a time, and messages.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el && k !== 'role') el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
    return el;
  }
  const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  RH.h = h;
  RH.many = many;

  // act: what a card can ask for. See main.js.
  RH.makeCards = function (shadow, act) {
    const dock = h('div', { class: 'dock' });
    const cardSlot = h('div', { class: 'card', hidden: true });
    const toastSlot = h('div', { class: 'toast', role: 'status', hidden: true });
    const chip = h('button', { class: 'chip', hidden: true, onclick: () => act.showTray() });
    const ready = h('button', { class: 'ready', hidden: true }); // answers that came in while the panel is closed
    dock.append(cardSlot, chip, ready);
    const undoSlot = h('div', { class: 'undo', role: 'status', hidden: true });
    const notes = h('div', { class: 'notes' }, undoSlot, toastSlot); // every message, in one place
    shadow.append(dock, notes);

    let card = null; // { name, key(e) }
    let before = null; // gives the focus back to what had it before the card opened

    // A card stands at what it belongs to: the question at its text, the rest at the button they came from. With
    // the panel closed they are at the top, where the chip for picked passages is, clear of the message box.
    function place() {
      placeCard();
      placeNotes();
    }
    let by = null; // gives the rect of that, null when it is out of sight
    const WIDE = 360;
    function placeCard() {
      const at = !cardSlot.hidden && by && by();
      const whole = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      if (at) {
        const area = RH.inside((at.inPage ? null : act.panelRect()) || whole, 10);
        dock.style.width = Math.min(WIDE, area.right - area.left) + 'px'; // its height depends on that
        const size = { width: WIDE, height: cardSlot.offsetHeight + [...cardSlot.querySelectorAll('.body')].reduce((n, b) => n + b.scrollHeight - b.clientHeight, 0) };
        const to = RH.placeBy(at, size, area, 6, !!at.inPage);
        Object.assign(dock.style, { left: to.left + 'px', right: 'auto', top: to.top + 'px', width: to.width + 'px', maxHeight: to.height + 'px' });
        cardSlot.style.transformOrigin = to.origin;
        return;
      }
      const area = RH.freeArea({ width: innerWidth, height: innerHeight }, RH.page.boxArea(), WIDE);
      Object.assign(dock.style, { left: 'auto', right: '12px', top: area.top + 'px', width: `min(${WIDE}px, calc(100vw - 24px))`, maxHeight: Math.max(120, area.bottom - area.top) + 'px' });
      cardSlot.style.transformOrigin = '100% 0';
    }

    // from(): the rect it belongs to. inPage: true in that rect when it is text on the page.
    function openCard(name, title, body, foot, key, from) {
      if (!card) {
        before = act.focusNow();
        // Small windows have no room for both. One that nobody has seen yet, behind a menu, comes after the card.
        waits = showing(toastSlot) && (held || performance.now() - freed < 400);
        if (!waits) hush();
      }
      if (card && card.gone) card.gone();
      by = from || null;
      card = { name, key };
      cardSlot.replaceChildren(
        h('div', { class: 'head' }, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => close() }, '\u00d7')),
        body,
        ...(foot ? [h('div', { class: 'foot' }, foot)] : [])
      );
      cardSlot.setAttribute('role', 'dialog');
      cardSlot.setAttribute('aria-label', title);
      const fresh = cardSlot.hidden || cardSlot.inert;
      cardSlot.hidden = cardSlot.inert = false;
      if (fresh) RH.motion.enter(cardSlot, 'translateY(-8px) scale(.97)', 280);
      showChip();
      place();
      queueMicrotask(place); // some fill in their rows after this
    }
    // keep: leave the focus alone, because something else takes it next.
    function close(keep) {
      if (!card) return;
      if (card.gone) card.gone();
      card = null;
      waits = false;
      cardSlot.inert = true;
      RH.motion.leave(cardSlot, 'translateY(-6px) scale(.98)', 150, () => {
        if (card) return;
        by = null;
        cardSlot.hidden = true;
        cardSlot.replaceChildren();
        place();
      });
      showChip();
      if (before && !keep) before();
      before = null;
    }

    // --- messages ---
    // They stand at the bottom of the main text, above its message box, or above the message box of the
    // side chat when that covers the page. See noteArea in main.js. A message is never on an open menu:
    // it waits until the menu is closed, and its time starts then.
    const showing = (el) => !el.hidden && !el.inert;
    const meet = (a, b) => a.left < b.right + 8 && b.left < a.right + 8 && a.top < b.bottom + 8 && b.top < a.bottom + 8;
    let held = false;
    let freed = 0; // when a message that had to wait came out
    let waits = false; // it was not seen before the card opened, so it waits for that as well
    function placeNotes() {
      if (showing(toastSlot) || showing(undoSlot)) {
        const { left, right, top, bottom } = act.noteArea();
        notes.style.maxWidth = Math.min(600, right - left) + 'px';
        const width = notes.offsetWidth;
        const height = notes.offsetHeight;
        const x = Math.max(8, Math.min(innerWidth - width - 8, (left + right - width) / 2));
        const at = (y) => ({ left: x, right: x + width, top: y, bottom: y + height });
        const low = at(Math.max(8, bottom - height));
        const high = at(top);
        const menu = act.menuRect();
        const open = card && cardSlot.getBoundingClientRect();
        const under = (r) => (!!menu && meet(r, menu)) || (waits && !!open && meet(r, open));
        const free = (r) => !(menu && meet(r, menu)) && !(open && meet(r, open));
        const spot = [low, high].find(free) || low;
        notes.style.left = spot.left + 'px';
        notes.style.top = spot.top + 'px';
        hold(under(spot));
      } else hold(false);
    }
    function hold(on) {
      if (on === held) return;
      if (!on) freed = performance.now();
      held = notes.inert = on;
      notes.classList.toggle('held', on);
      for (const t of [toastTime, undoTime]) on ? t.stop() : t.go();
    }
    // Takes a message away after a while, but not while the pointer is on it or while it is held back.
    function clock(end) {
      let ms = 0;
      let id = 0;
      const stop = () => clearTimeout(id);
      const go = () => {
        stop();
        if (ms && !held) id = setTimeout(end, ms);
      };
      return { stop, go, set: (n) => ((ms = n), go()) };
    }
    const toastTime = clock(hush);
    const undoTime = clock(endUndo);
    for (const [el, time] of [[toastSlot, toastTime], [undoSlot, undoTime]]) {
      el.addEventListener('pointerenter', time.stop);
      el.addEventListener('pointerleave', time.go);
    }
    function enterNote(el) {
      const fresh = el.hidden || el.inert;
      el.hidden = el.inert = false;
      placeNotes();
      if (fresh) RH.motion.enter(el, 'translateY(12px) scale(.96)', 320);
    }
    function leaveNote(el, after) {
      el.inert = true;
      RH.motion.leave(el, 'translateY(8px) scale(.97)', 170, () => ((el.hidden = true), after && after(), placeNotes()));
    }

    // buttons: [[label, action, hotkey, often]]. often: clicked quickly several times, each click counts. Else a
    // double click is one click: the second one could already hit a button of the next message. ms 0 keeps the message until it is replaced or closed. closed():
    // the person closed it.
    function toast(text, { buttons = [], ms = 5000, bad = false, closed } = {}) {
      toastSlot.className = 'toast' + (bad ? ' bad' : '');
      toastSlot.replaceChildren(
        h('div', { class: 'say' }, h('span', {}, text),
          buttons.length ? h('div', { class: 'more' }, buttons.map(([label, run, k, often]) => h('button', { onclick: (e) => (often || e.detail < 2) && run() }, label, k ? h('kbd', {}, k) : ''))) : ''),
        ...(ms ? [] : [h('button', { class: 'icon', 'aria-label': 'Dismiss', onclick: () => (hush(), closed && closed()) }, '\u00d7')])
      );
      waits = false;
      enterNote(toastSlot);
      toastTime.set(ms);
    }
    function hush() {
      toastTime.set(0);
      if (showing(toastSlot)) leaveNote(toastSlot);
    }

    // Something is gone, and can come back: a message with Undo, for a few seconds.
    let undoing = null; // what brings it back
    function undo(text, run) {
      undoing = run;
      undoSlot.replaceChildren(h('div', { class: 'say' }, h('span', {}, text), h('div', { class: 'more' }, h('button', { onclick: () => takeBack() }, 'Undo'))));
      enterNote(undoSlot);
      undoTime.set(6500);
    }
    function endUndo() {
      undoTime.set(0);
      if (!undoing) return;
      undoing = null;
      leaveNote(undoSlot);
    }
    // Returns true if there was something to take back.
    function takeBack() {
      if (!undoing) return false;
      const run = undoing;
      endUndo();
      run();
      return true;
    }

    // list: ids of side chats with an answer nobody has looked at, while the panel is closed.
    function setReady(list, name) {
      const was = ready.hidden;
      ready.hidden = !list.length;
      if (!list.length) return;
      ready.replaceChildren(h('span', { class: 'bell' }, RH.icon('bell')), list.length === 1 ? 'Answer ready: ' + name : list.length + ' answers ready');
      ready.onclick = () => act.openReady(list);
      if (was) {
        place();
        RH.motion.enter(ready, 'translateY(-6px)', 280);
      }
    }

    let count = 0;
    let quiet = false; // the panel shows the picked passages itself
    const showChip = () => (chip.hidden = !count || quiet || (card && ['ask', 'tray', 'pick'].includes(card.name)));
    function setCount(n, askKey, inPanel) {
      count = n;
      quiet = inPanel;
      showChip();
      chip.replaceChildren(many(n, 'passage'), ' \u00b7 ', askKey ? h('kbd', {}, askKey) : 'click', ' to ask');
      if (n) place();
    }

    // --- picked passages ---
    const brief = (text) => {
      const t = text.replace(/^```.*\n|\n```$/g, '');
      return t.length > 160 ? t.slice(0, 160) + '\u2026' : t;
    };
    function showTray(passages, lost) {
      const list = passages.map((p, i) =>
        h('li', {},
          h('q', {}, brief(p.text),
            h('small', {}, lost[i] ? 'Not on the page right now' : p.path.join(' > ') || 'No heading above it')),
          h('button', { class: 'icon', 'aria-label': 'Remove passage ' + (i + 1), title: 'Remove', onclick: () => act.dropPassage(i) }, '\u00d7'))
      );
      openCard('tray', many(passages.length, 'passage'), h('div', { class: 'body' }, h('ul', { class: 'quotes' }, list)), [
        h('button', { class: 'go', onclick: () => act.ask() }, 'Ask about these'),
        act.others() ? h('button', { onclick: () => act.into() }, 'Add to a side chat') : '',
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: act.clearTray }, passages.length > 1 ? 'Clear all' : 'Clear'),
      ], null, () => act.anchor('count'));
      cardSlot.querySelector('.go').focus();
    }

    // --- the question ---
    // modes: which amounts of context to offer, first: the one that is picked, sizes: { mode: words },
    // guess: the size of the whole chat is one, cut: only its newest part goes along.
    // few: just the question. The name and what goes along are folded away, and say what they are set to.
    function showAsk({ spot: at, passages, subject, sizes, modes: offer, first, guess, cut, few, cancelled }) {
      const question = h('textarea', { id: 'q', rows: 2, ariaLabel: 'Your question', placeholder: 'e.g. Why does this step work?' });
      const name = h('input', { id: 's', type: 'text', value: subject, placeholder: 'e.g. Algebra. Else Claude\u2019s own name', onfocus: () => name.select() });
      const one = passages.length === 1;
      const labels = {
        passages: 'Just what I selected',
        sections: one ? 'The part it\u2019s in' : 'The parts they\u2019re in',
        answer: new Set(passages.map((p) => p.answer)).size === 1 ? 'This whole reply' : 'These whole replies',
        chat: cut ? 'The chat so far, newest part' : 'The whole chat so far',
      };
      const preview = (m) => card && card.name === 'ask' && act.preview(m); // a pointer that leaves comes late
      const count = (m) => (m === 'chat' && guess ? 'about ' + (+sizes[m].toPrecision(1)).toLocaleString('en') : sizes[m].toLocaleString('en')) + ' words';
      const modes = offer.map((m) =>
        h('label', { onpointerenter: () => preview(m), onpointerleave: () => preview(chosen()) },
          h('input', { type: 'radio', name: 'mode', value: m, checked: m === first, onchange: () => (preview(m), fold()), onfocus: () => preview(m) }), labels[m],
          h('span', { class: 'n' }, count(m)))
      );
      const chosen = () => cardSlot.querySelector('[name=mode]:checked')?.value;
      const go = h('button', { class: 'go', onclick: submit }, 'Open side chat');
      let busy = false;
      async function submit() {
        if (busy) return;
        busy = go.disabled = true;
        const mode = chosen();
        if (mode === 'chat' && guess) go.textContent = 'Reading the chat\u2026';
        await act.open({ question: question.value, subject: name.value.trim(), mode });
        busy = go.disabled = false;
        go.textContent = 'Open side chat';
      }
      const more = [h('label', { htmlFor: 's', class: 'named' }, 'Name of the side chat', h('i', {}, 'optional')), name,
        h('fieldset', { class: 'modes' }, h('legend', {}, 'Claude also reads'), modes)];
      const goes = h('span', {});
      const fold = () => (goes.textContent = labels[chosen()] + ', ' + count(chosen()));
      const folded = few && h('details', { class: 'fold', ontoggle: () => (preview(folded.open ? chosen() : null), place()) }, h('summary', {}, 'Claude also reads: ', goes), more);
      openCard('ask', one ? 'Ask on the side' : 'Ask about ' + many(passages.length, 'passage'),
        h('div', { class: 'body' }, few ? [question, folded] : [h('label', { htmlFor: 'q' }, 'Your question'), question, ...more]),
        [go, h('span', { class: 'hint' }, act.project()?.on ? 'In ' + RH.projectLabel(act.project()) + '. Then press Send there' : 'Then press Send there')],
        (e, at) => {
          if (e.key !== 'Enter' || e.isComposing || e.shiftKey || ['button', 'summary'].includes(at.localName)) return false;
          submit();
          return true;
        }, () => at || act.anchor('ask'));
      fold();
      card.gone = () => (act.preview(null), cancelled());
      if (!few) act.preview(first);
      question.focus();
    }

    // --- which side chat? ---
    // rows: [{ id, n, subject, question }]. first: the one Enter takes. what: the options for a link,
    // [[value, label]], or null. done(id, value)
    // by(): what it belongs to.
    function showPicker({ title, hint, rows, first, what, done, by: from }) {
      let at = Math.max(0, rows.findIndex((r) => r.id === first));
      let value = what && what[0][0];
      const take = (i) => rows[i] && done(rows[i].id, value);
      const list = h('div', { class: 'body pick', role: 'listbox', 'aria-label': title });
      const draw = () => {
        list.replaceChildren(...rows.map((r, i) =>
          h('button', { class: 'choice', role: 'option', 'aria-selected': String(i === at), tabIndex: i === at ? 0 : -1, onclick: () => take(i) },
            h('span', { class: 'num' }, r.n), h('span', { class: 'what' }, h('b', {}, RH.chatName(r)), h('span', {}, r.question || 'Please explain this.')),
            i < 9 ? h('kbd', {}, String(i + 1)) : null)));
        list.children[at].focus();
      };
      const choose = what && h('fieldset', { class: 'modes' }, h('legend', {}, 'What to bring'), what.map(([v, label]) =>
        h('label', {}, h('input', { type: 'radio', name: 'what', value: v, checked: v === value, onchange: () => { value = v; } }), label)));
      openCard('pick', title, h('div', { class: 'stack' }, choose && h('div', { class: 'body' }, choose), list), [h('span', { class: 'hint' }, hint)], (e, on) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return false;
        const digit = /^[1-9]$/.test(e.key) && +e.key <= rows.length ? +e.key - 1 : -1;
        if (digit >= 0) take(digit);
        else if (on.localName === 'input') return e.key === 'Enter' && (take(at), true);
        else if (e.key === 'ArrowDown') at = Math.min(rows.length - 1, at + 1), draw();
        else if (e.key === 'ArrowUp') at = Math.max(0, at - 1), draw();
        else if (e.key === 'Enter' && on.classList.contains('choice')) take(at);
        else return false;
        return true;
      }, from);
      draw();
    }

    // --- a side chat in Claude's own list ---
    // chat: { id, title, name, main, from }. from: see anchor() in panel.js.
    function showGroup(chat) {
      const copy = (text, what) => {
        const b = h('button', { 'data-do': 'copy-' + what, 'aria-label': 'Copy \u201c' + text + '\u201d', onclick: async () => (b.textContent = (await RH.page.copy(text)) ? 'Copied' : 'Could not copy') }, 'Copy');
        return b;
      };
      const way = (label, note, text, what) => h('li', {}, h('div', {}, h('b', {}, label), note, h('div', { class: 'paste' }, h('q', { class: 'grow' }, text), copy(text, what))));
      openCard('group', 'Group in Claude\u2019s list', h('div', { class: 'body' },
        h('p', {}, 'Click the dots next to \u201c', chat.title, '\u201d there, then:'),
        h('ul', { class: 'steps' },
          way('Move to section', ', one for this main chat:', chat.main || 'Side chats', 'main'),
          way('Rename', ', if there are no sections. This fills itself in:', chat.name, 'name'))), null, null, () => act.anchor(chat.from, chat.id));
      cardSlot.querySelector('[data-do=copy-main]').focus();
    }

    // --- the project for new side chats ---
    // from: the button it was opened with, see anchor() in panel.js.
    function showProject(from) {
      const now = act.project();
      const here = act.projectHere();
      const on = now && now.on;
      const label = now && RH.projectLabel(now);
      const link = h('input', { id: 'p', type: 'text', placeholder: 'e.g. https://claude.ai/project/0190\u2026', oninput: () => (why.hidden = true) });
      const why = h('p', { class: 'hint wrong', role: 'alert', hidden: true }, 'That is not the link of a project, e.g. https://claude.ai/project/0190\u2026');
      const take = (id, name) => (close(), act.useProject(id, name));
      const paste = () => {
        const id = RH.projectId(link.value);
        if (id) return take(id, here && here.id === id ? here.name : now && now.id === id ? now.name : '');
        why.hidden = false;
        link.focus();
      };
      const other = here && !(on && here.id === now.id) && h('button', { class: 'go', onclick: () => take(here.id, here.name) }, 'Use this project');
      const open = (url, text) => h('a', { href: url, target: '_blank', rel: 'noreferrer' }, text);
      const step = (n, ...kids) => h('li', {}, h('span', { class: 'num' }, String(n)), h('div', {}, kids));
      const pasteRow = h('div', { class: 'paste' }, link, h('button', { 'data-do': 'paste', onclick: paste }, 'Use'));
      openCard('project', 'Where new side chats start', h('div', { class: 'body' },
        on
          ? [h('p', {}, 'In ', h('b', {}, label), '. ', open(RH.projectUrl(now.id), 'Open it')),
            h('p', { class: 'hint' }, 'Leave its instructions and files empty: Claude would read them in every side chat.'),
            h('label', { htmlFor: 'p' }, 'Another project\u2019s link'), pasteRow, why]
          : [h('p', {}, 'As normal chats. A classic project, one without a coordinator, can keep them together:'),
            h('ol', { class: 'steps' },
              step(1, 'Go to ', open('https://claude.ai/projects', 'your projects'), ' and open one, e.g. \u201cSide chats\u201d.'),
              step(2, 'On its page click \u201cUse this project\u201d, or paste its link here:', pasteRow, why))]),
      other || now ? [other, now && h('button', { 'data-do': 'turn', class: on || other ? '' : 'go', onclick: () => (close(), act.turnProject(!on)) }, on ? 'Turn off' : 'Use ' + label + ' again')] : null,
      (e, at) => {
        if (e.key !== 'Enter' || at !== link) return false;
        paste();
        return true;
      }, () => act.anchor(from));
      (other || link).focus();
    }

    // --- hotkeys ---
    function showKeys() {
      let rec = null;
      const note = h('p', { class: 'hint' }, 'Click a hotkey, then press the new one, e.g. Alt+W');
      const grid = h('div', { class: 'keys' });
      const draw = () => {
        const keys = act.keys();
        grid.replaceChildren(...Object.entries(RH.KEYS).flatMap(([id, k]) => [
          h('span', {}, k.what),
          h('button', { class: rec === id ? 'rec' : '', 'data-key': id, onclick: () => { rec = id; draw(); } }, rec === id ? 'Press keys' : RH.keyLabel(id, keys)),
        ]));
        if (rec) grid.querySelector('.rec').focus();
      };
      openCard('keys', 'Hotkeys', h('div', { class: 'body' }, grid, note), [
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: () => { act.setKeys(RH.defaultKeys()); rec = null; draw(); } }, 'Reset'),
      ], (e) => {
        if (!rec) return false;
        const name = RH.keyName(e);
        if (e.key === 'Escape') rec = null;
        else if (!name) return true;
        else {
          const why = RH.keyProblem(name, rec, act.keys());
          note.textContent = why || name + ' set';
          if (!why) {
            act.setKeys({ ...act.keys(), [rec]: name });
            rec = null;
          }
        }
        draw();
        return true;
      }, () => act.anchor('options'));
      draw();
      grid.querySelector('button').focus();
    }

    // --- which selectors match ---
    function showCheck() {
      const items = RH.page.check();
      const list = items.map((it) =>
        h('div', {},
          h('h3', {}, it.what, h('b', { class: it.used >= 0 ? '' : it.absent ? 'maybe' : 'no' }, it.used >= 0 ? 'Matches' : it.absent ? 'Not now' : 'No match')),
          it.options.map((o, i) => h('div', { class: i === it.used ? 'used' : '' }, (i === it.used ? '\u2713 ' : '') + o.css, h('i', {}, String(o.count)))))
      );
      const report = () =>
        location.pathname.replace(/[\w-]{20,}/, '<id>') + '\nroom: ' + innerWidth + ' wide, panel ' + act.about() + '\n' +
        items.map((it) => it.name + ': ' + it.options.map((o) => o.css + ' = ' + o.count).join(', ')).join('\n');
      openCard('check', 'Check this page', h('div', { class: 'body checks' },
        h('p', { class: 'hint' }, 'Open a chat with an answer first. "No match" means a line to fix in src/selectors.js.'), list), [
        h('button', { class: 'go', onclick: async () => toast((await RH.page.copy(report())) ? 'Report copied' : 'Could not copy', { ms: 3000 }) }, 'Copy report'),
        h('button', { onclick: showCheck }, 'Check again'),
      ], null, () => act.anchor('options'));
      cardSlot.querySelector('.go').focus();
    }

    // Keys pressed while the focus is in a card. Returns true when it used the key.
    function key(e) {
      const at = e.composedPath()[0];
      if (card && card.key && card.key(e, at)) {
        e.preventDefault();
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        card ? close() : hush();
        return true;
      }
      return false;
    }

    addEventListener('resize', place);

    return { dock, notes, place, placeNotes, close, toast, hush, undo, takeBack, setReady, setCount, showTray, showAsk, showPicker, showGroup, showProject, showKeys, showCheck, key, name: () => card && card.name, rect: () => cardSlot.getBoundingClientRect() };
  };
})();
