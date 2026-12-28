// Small things on top: a chip for picked passages, one card at a time, and a message line.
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
    dock.append(cardSlot, chip, toastSlot);
    shadow.append(dock);

    let card = null; // { name, key(e) }
    let before = null; // gives the focus back to what had it before the card opened
    let timer = 0;

    // The question card stands by the text it is about. The rest goes over the top of the panel when it is
    // open, else clear of the page's message box.
    let spot = null;
    function place() {
      if (spot && card && card.name === 'ask') {
        const width = Math.min(360, innerWidth - 24);
        const height = cardSlot.offsetHeight;
        const left = Math.max(12, Math.min(innerWidth - width - 12, spot.left));
        const below = spot.bottom + 10;
        const top = below + height < innerHeight - 12 ? below : spot.top - 10 - height > 12 ? spot.top - 10 - height : Math.max(12, innerHeight - height - 12);
        Object.assign(dock.style, { top: top + 'px', right: innerWidth - left - width + 'px', width: width + 'px', maxHeight: innerHeight - top - 12 + 'px' });
        return;
      }
      const area = act.area() || { right: 12, width: 340, ...RH.freeArea({ width: innerWidth, height: innerHeight }, RH.page.boxArea(), 340) };
      dock.style.top = area.top + 'px';
      dock.style.right = area.right + 'px';
      dock.style.width = `min(${area.width}px, calc(100vw - 24px))`;
      dock.style.maxHeight = Math.max(120, area.bottom - area.top) + 'px';
    }

    function open(name, title, body, foot, key) {
      if (!card) {
        before = act.focusNow();
        hush(); // small windows have no room for both
      }
      card = { name, key };
      cardSlot.replaceChildren(
        h('div', { class: 'head' }, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => close() }, '\u00d7')),
        body,
        ...(foot ? [h('div', { class: 'foot' }, foot)] : [])
      );
      cardSlot.setAttribute('role', 'dialog');
      cardSlot.setAttribute('aria-label', title);
      if (cardSlot.hidden) RH.motion.play(cardSlot, [{ transform: 'translateY(-8px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], 240);
      cardSlot.hidden = false;
      showChip();
      place();
    }
    // keep: leave the focus alone, because something else takes it next.
    function close(keep) {
      if (!card) return;
      card = spot = null;
      cardSlot.hidden = true;
      cardSlot.replaceChildren();
      showChip();
      if (before && !keep) before();
      before = null;
    }

    // buttons: [[label, action]]. ms 0 keeps the message until it is replaced or closed.
    function toast(text, { buttons = [], ms = 5000, bad = false } = {}) {
      clearTimeout(timer);
      toastSlot.className = 'toast' + (bad ? ' bad' : '');
      toastSlot.replaceChildren(
        h('span', {}, text),
        ...(ms ? [] : [h('button', { class: 'icon', 'aria-label': 'Dismiss', onclick: hush }, '\u00d7')]),
        buttons.length ? h('div', { class: 'more' }, buttons.map(([label, run]) => h('button', { onclick: run }, label))) : ''
      );
      if (toastSlot.hidden) RH.motion.play(toastSlot, [{ transform: 'translateY(-6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220);
      toastSlot.hidden = false;
      place();
      if (ms) timer = setTimeout(hush, ms);
    }
    const hush = () => (toastSlot.hidden = true);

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
      open('tray', many(passages.length, 'passage'), h('div', { class: 'body' }, h('ul', { class: 'quotes' }, list)), [
        h('button', { class: 'go', onclick: () => act.ask() }, 'Ask about these'),
        h('button', { onclick: () => act.into() }, 'Add to a side chat'),
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: act.clearTray }, 'Clear'),
      ]);
      cardSlot.querySelector('.go').focus();
    }

    // --- the question ---
    function showAsk({ spot: at, passages, subject, sizes }) {
      const question = h('textarea', { id: 'q', rows: 2, placeholder: 'e.g. Why does this step work?', ariaLabel: 'Question' });
      const name = h('input', { id: 's', type: 'text', value: subject, placeholder: 'e.g. Algebra' });
      const labels = {
        passages: passages.length === 1 ? 'The passage only' : 'The passages only',
        sections: passages.length === 1 ? 'With its section' : 'With their sections',
        answer: 'With the whole answer',
      };
      const modes = RH.SEED_MODES.map((m) =>
        h('label', {}, h('input', { type: 'radio', name: 'mode', value: m, checked: m === 'sections' }), labels[m],
          h('span', { class: 'n' }, many(sizes[m], 'word')))
      );
      const go = h('button', { class: 'go', onclick: submit }, 'Open side chat');
      let busy = false;
      async function submit() {
        if (busy) return;
        busy = go.disabled = true;
        const mode = cardSlot.querySelector('[name=mode]:checked').value;
        await act.open({ question: question.value, subject: name.value.trim(), mode });
        busy = go.disabled = false;
      }
      open('ask', 'Ask about ' + many(passages.length, 'passage'),
        h('div', { class: 'body' },
          question,
          h('details', { class: 'fold', ontoggle: place }, h('summary', {}, 'Name and context'),
            h('label', { htmlFor: 's' }, 'Name'), name,
            h('fieldset', { class: 'modes' }, h('legend', {}, 'What goes along'), modes))),
        [go, h('span', { class: 'hint' }, 'Then press Send there')],
        (e, at) => {
          if (e.key !== 'Enter' || e.isComposing || e.shiftKey || at.localName === 'button') return false;
          submit();
          return true;
        });
      spot = at;
      place();
      question.focus();
    }

    // --- which side chat? ---
    // rows: [{ id, n, subject, question }]. first: the one Enter takes. what: the options for a link,
    // [[value, label]], or null. done(id, value)
    function showPicker({ title, hint, rows, first, what, done }) {
      let at = Math.max(0, rows.findIndex((r) => r.id === first));
      let value = what && what[0][0];
      const take = (i) => rows[i] && done(rows[i].id, value);
      const list = h('div', { class: 'body pick', role: 'listbox', 'aria-label': title });
      const draw = () => {
        list.replaceChildren(...rows.map((r, i) =>
          h('button', { class: 'choice', role: 'option', 'aria-selected': String(i === at), tabIndex: i === at ? 0 : -1, onclick: () => take(i) },
            h('span', { class: 'num' }, r.n), h('span', { class: 'what' }, h('b', {}, r.subject || 'Untitled'), h('span', {}, r.question || 'Please explain this.')),
            i < 9 ? h('kbd', {}, String(i + 1)) : null)));
        list.children[at].focus();
      };
      const choose = what && h('fieldset', { class: 'modes' }, h('legend', {}, 'What to bring'), what.map(([v, label]) =>
        h('label', {}, h('input', { type: 'radio', name: 'what', value: v, checked: v === value, onchange: () => { value = v; } }), label)));
      open('pick', title, h('div', { class: 'stack' }, choose && h('div', { class: 'body' }, choose), list), [h('span', { class: 'hint' }, hint)], (e, on) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return false;
        const digit = /^[1-9]$/.test(e.key) && +e.key <= rows.length ? +e.key - 1 : -1;
        if (digit >= 0) take(digit);
        else if (on.localName === 'input') return e.key === 'Enter' && (take(at), true);
        else if (e.key === 'ArrowDown') at = Math.min(rows.length - 1, at + 1), draw();
        else if (e.key === 'ArrowUp') at = Math.max(0, at - 1), draw();
        else if (e.key === 'Enter' && on.classList.contains('choice')) take(at);
        else return false;
        return true;
      });
      draw();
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
      open('keys', 'Hotkeys', h('div', { class: 'body' }, grid, note), [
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
      });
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
      open('check', 'Check this page', h('div', { class: 'body checks' },
        h('p', { class: 'hint' }, 'Open a chat with an answer first. "No match" means a line to fix in src/selectors.js.'), list), [
        h('button', { class: 'go', onclick: async () => toast((await RH.page.copy(report())) ? 'Report copied' : 'Could not copy', { ms: 3000 }) }, 'Copy report'),
        h('button', { onclick: showCheck }, 'Check again'),
      ]);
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

    return { dock, place, close, toast, hush, setCount, showTray, showAsk, showPicker, showKeys, showCheck, key, name: () => card && card.name, rect: () => cardSlot.getBoundingClientRect() };
  };
})();
