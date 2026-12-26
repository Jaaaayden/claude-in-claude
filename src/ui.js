// The panel: a chip for picked passages, one card at a time, and a message line.
(function () {
  const RH = globalThis.RH;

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

  // act: what the panel can ask for. See main.js.
  RH.makePanel = function (act) {
    const host = document.createElement(RH.HOST);
    const shadow = host.attachShadow({ mode: 'open' });
    const dock = h('div', { class: 'dock' });
    const cardSlot = h('div', { class: 'card', hidden: true });
    const toastSlot = h('div', { class: 'toast', role: 'status', hidden: true });
    const chip = h('button', { class: 'chip', hidden: true, onclick: () => act.showTray() });
    dock.append(cardSlot, chip, toastSlot);
    shadow.append(h('style', { textContent: RH.STYLE }), dock);

    let card = null; // { name, key(e) }
    let before = null; // what had the focus before the card opened
    let timer = 0;

    function place() {
      if (!host.isConnected) document.documentElement.append(host);
      const area = RH.freeArea({ width: innerWidth, height: innerHeight }, RH.page.boxArea(), 340);
      dock.style.top = area.top + 'px';
      dock.style.maxHeight = Math.max(120, area.bottom - area.top) + 'px';
      dock.classList.toggle('dark', RH.page.isDark());
    }

    function open(name, title, body, foot, key) {
      if (!card) {
        before = document.activeElement;
        hush(); // small windows have no room for both
      }
      card = { name, key };
      cardSlot.replaceChildren(
        h('div', { class: 'head' }, h('h2', {}, title), h('button', { class: 'icon', 'aria-label': 'Close', title: 'Close (Esc)', onclick: close }, '\u00d7')),
        body,
        ...(foot ? [h('div', { class: 'foot' }, foot)] : [])
      );
      cardSlot.setAttribute('role', 'dialog');
      cardSlot.setAttribute('aria-label', title);
      cardSlot.hidden = false;
      showChip();
      place();
    }
    function close() {
      if (!card) return;
      card = null;
      cardSlot.hidden = true;
      cardSlot.replaceChildren();
      showChip();
      if (before && before.isConnected && before.focus) before.focus();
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
      toastSlot.hidden = false;
      place();
      if (ms) timer = setTimeout(hush, ms);
    }
    const hush = () => (toastSlot.hidden = true);

    let count = 0;
    const showChip = () => (chip.hidden = !count || (card && ['ask', 'tray'].includes(card.name)));
    function setCount(n, askKey) {
      count = n;
      showChip();
      chip.replaceChildren(many(n, 'passage'), ' \u00b7 ', h('kbd', {}, askKey), ' to ask');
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
        h('button', { class: 'go', onclick: act.ask }, 'Ask about these'),
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: act.clearTray }, 'Clear'),
      ]);
      cardSlot.querySelector('.go').focus();
    }

    // --- the question ---
    function showAsk({ passages, subject, sizes }) {
      const question = h('textarea', { id: 'q', rows: 2, placeholder: 'e.g. Why does this step work?' });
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
      const go = h('button', { class: 'go', onclick: submit }, 'Open window');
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
          h('label', { htmlFor: 'q' }, 'Question'), question,
          h('label', { htmlFor: 's' }, 'Subject'), name,
          h('fieldset', { class: 'modes' }, h('legend', {}, 'What goes along'), modes)),
        [go, h('span', { class: 'hint' }, 'You press Send there')],
        (e, at) => {
          if (e.key !== 'Enter' || e.isComposing || e.shiftKey || at.localName === 'button') return false;
          submit();
          return true;
        });
      question.focus();
    }

    // --- the map ---
    let picked = null;
    let forget = null; // node waiting for a second press before it is removed
    function showMap({ rows, self, all, canAll }) {
      if (!rows.some((r) => r.id === picked)) picked = (rows.find((r) => r.id === self) || rows[0] || {}).id || null;
      const had = card && card.name === 'map' && shadow.activeElement;
      const tree = h('div', { class: 'body tree', role: 'tree', 'aria-label': 'Map' }, rows.map(row));
      const empty = h('div', { class: 'body' }, h('p', { class: 'hint' }, 'No side questions yet. Select a line, press ', h('kbd', {}, act.keys().add), ', then ', h('kbd', {}, act.keys().ask), '.'));
      open('map', 'Map', rows.length ? tree : empty, [
        canAll ? h('button', { onclick: () => act.showMap(!all) }, all ? 'This chat only' : 'All chats') : null,
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: showKeys }, 'Hotkeys'),
        h('button', { class: 'plain', onclick: () => showCheck() }, 'Check this page'),
      ], mapKey);
      if (had !== false) focusRow();

      function row(r) {
        const on = r.id === picked;
        const isRoot = !r.parent;
        const label = { open: 'Open', closed: 'Closed', understood: 'Understood' }[r.state];
        const acts = on && [
          r.id === self ? null : h('button', { onclick: () => act.show(r.id) }, r.state === 'open' ? 'Go to window' : 'Reopen', h('kbd', {}, 'Enter')),
          isRoot ? null : h('button', { onclick: () => act.jump(r.id) }, 'Source', h('kbd', {}, 'J')),
          isRoot || r.state === 'understood' ? null : h('button', { onclick: () => act.understood(r.id) }, 'Understood', h('kbd', {}, 'U')),
          h('button', { onclick: () => drop(r.id) }, forget === r.id ? 'Press again: remove from map' : 'Remove', forget === r.id ? null : h('kbd', {}, 'Del')),
        ].filter(Boolean);
        return h('div', {
          class: 'row ' + r.state, role: 'treeitem', tabIndex: on ? 0 : -1, 'data-id': r.id,
          'aria-selected': String(on), 'aria-level': String(r.depth + 1),
          style: 'margin-left:' + Math.min(r.depth, 6) * 16 + 'px',
          onclick: (e) => !e.target.closest('button') && pick(r.id),
          ondblclick: (e) => !e.target.closest('button') && act.show(r.id),
        },
          h('div', { class: 'top' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'name', title: r.subject }, r.subject || 'Untitled'),
            r.id === self ? h('span', { class: 'here' }, 'you are here') : null, h('span', { class: 'state' }, label)),
          isRoot ? null : h('div', { class: 'ask' }, r.question || 'Please explain this.'),
          acts && h('div', { class: 'acts' }, acts));
      }
      function pick(id) {
        picked = id;
        forget = null;
        showMap({ rows, self, all, canAll });
        focusRow();
      }
      function drop(id) {
        if (forget === id) {
          forget = null;
          act.remove(id);
        } else {
          forget = id;
          showMap({ rows, self, all, canAll });
        }
      }
      function mapKey(e, at) {
        if (e.ctrlKey || e.altKey || e.metaKey || !rows.length) return false;
        const i = rows.findIndex((r) => r.id === picked);
        const r = rows[i];
        const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
        if (to !== undefined) pick(rows[Math.max(0, Math.min(rows.length - 1, to))].id);
        else if (e.key === 'Enter' && at.localName !== 'button') act.show(r.id);
        else if (/^j$/i.test(e.key) && r.parent) act.jump(r.id);
        else if (/^u$/i.test(e.key) && r.parent) act.understood(r.id);
        else if (e.key === 'Delete') drop(r.id);
        else return false;
        return true;
      }
    }
    function focusRow() {
      const el = cardSlot.querySelector('.row[aria-selected=true]') || cardSlot.querySelector('.head .icon');
      el.focus({ preventScroll: false });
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
          h('button', { class: rec === id ? 'rec' : '', 'data-key': id, onclick: () => { rec = id; draw(); } }, rec === id ? 'Press keys' : keys[id]),
        ]));
        if (rec) grid.querySelector('.rec').focus();
      };
      open('keys', 'Hotkeys', h('div', { class: 'body' }, grid, note), [
        h('button', { onclick: () => act.showMap() }, 'Back to map'),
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
          h('h3', {}, it.what, h('b', { class: it.used < 0 ? 'no' : '' }, it.used < 0 ? 'No match' : 'Matches')),
          it.options.map((o, i) => h('div', { class: i === it.used ? 'used' : '' }, (i === it.used ? '\u2713 ' : '') + o.css, h('i', {}, String(o.count)))))
      );
      const report = () =>
        location.pathname.replace(/[\w-]{20,}/, '<id>') + '\n' +
        items.map((it) => it.name + ': ' + it.options.map((o) => o.css + ' = ' + o.count).join(', ')).join('\n');
      open('check', 'Check this page', h('div', { class: 'body checks' },
        h('p', { class: 'hint' }, 'Open a chat with an answer first. "No match" means a line to fix in src/selectors.js.'), list), [
        h('button', { class: 'go', onclick: async () => toast((await RH.page.copy(report())) ? 'Report copied' : 'Could not copy', { ms: 3000 }) }, 'Copy report'),
        h('button', { onclick: showCheck }, 'Check again'),
        h('span', { class: 'grow' }),
        h('button', { class: 'plain', onclick: () => act.showMap() }, 'Back to map'),
      ]);
      cardSlot.querySelector('.go').focus();
    }

    // Keys pressed while the focus is in the panel. main.js calls this before the page sees them.
    function key(e) {
      const at = e.composedPath()[0];
      if (card && card.key && card.key(e, at)) return e.preventDefault();
      if (e.key === 'Escape') {
        e.preventDefault();
        card ? close() : hush();
      }
    }

    addEventListener('resize', () => host.isConnected && place());

    return { host, place, close, toast, hush, setCount, showTray, showAsk, showMap, key, name: () => card && card.name };
  };
})();
