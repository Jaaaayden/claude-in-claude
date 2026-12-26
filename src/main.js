// Ties the page, the panel and the background together.
(function () {
  const RH = globalThis.RH;
  const page = RH.page;

  let keys = RH.defaultKeys();
  let tray = [];
  let self = null; // this chat's place in the map
  let sources = []; // passages here that have a side question not yet understood
  let mapAll = false;
  let href = '';

  // --- background ---
  async function ask(op, fields) {
    if (!chrome.runtime?.id) {
      panel.toast('Rabbit Hole was updated: reload this page', { bad: true });
      return null;
    }
    try {
      const out = await chrome.runtime.sendMessage({ op, url: location.href, ...fields });
      if (!out.ok) panel.toast(out.error, { bad: true });
      return out.ok ? out : null;
    } catch (e) {
      panel.toast('Rabbit Hole did not answer: reload this page', { bad: true });
      return null;
    }
  }
  const screenArea = () => ({ left: screen.availLeft || 0, top: screen.availTop || 0, width: screen.availWidth, height: screen.availHeight });

  // --- picked passages, kept per chat ---
  const chatKey = () => RH.chatKey(location.href, RH.CHAT_PATH);
  function setTray(next) {
    tray = next;
    const key = chatKey();
    if (key) {
      if (tray.length) chrome.storage.local.set({ ['tray:' + key]: tray });
      else chrome.storage.local.remove('tray:' + key);
    }
    repaint();
  }

  function repaint() {
    panel.setCount(tray.length, keys.ask);
    if (!tray.length && !sources.length) {
      page.paint('rh-tray', []);
      page.paint('rh-source', []);
      return [];
    }
    const hits = page.locate([...tray, ...sources]);
    const ranges = (list) => list.filter((x) => x.range).map((x) => x.range);
    page.paint('rh-tray', ranges(hits.slice(0, tray.length)));
    page.paint('rh-source', ranges(hits.slice(tray.length)));
    return hits.slice(0, tray.length);
  }

  // --- what the panel can do ---
  const act = {
    keys: () => keys,
    setKeys(k) {
      keys = k;
      chrome.storage.local.set({ keys });
      repaint();
    },

    add() {
      const got = page.selected();
      if (got.error) return panel.toast(got.error);
      if (tray.some((p) => RH.sameAnchor(p.anchor, got.passage.anchor))) return panel.toast('Already added');
      setTray([...tray, got.passage]);
      getSelection().removeAllRanges(); // shows the highlight, and closes the page's own selection popup
      if (got.cut) panel.toast('Added up to the end of the first message');
      else panel.hush();
      if (panel.name() === 'tray') act.showTray();
      return true;
    },
    dropPassage(i) {
      setTray(tray.filter((_, j) => j !== i));
      if (tray.length) act.showTray();
      else panel.close();
    },
    clearTray() {
      setTray([]);
      panel.close();
    },
    showTray() {
      const hits = repaint();
      panel.showTray(tray, hits.map((x) => x.status !== 'found'), keys);
    },

    ask() {
      const sel = getSelection();
      const picked = !sel.isCollapsed && !page.selected().error;
      if (picked) act.add();
      if (!tray.length) return panel.toast('Select some text first, then press ' + keys.add);
      const passages = tray.map(page.refreshed);
      const first = passages[0];
      const subject = first.path[first.path.length - 1] || first.text.replace(/[#>*`]/g, '').trim().split(/\s+/).slice(0, 5).join(' ');
      const size = (mode) => RH.wordCount(RH.buildSeed({ subject, question: '', passages, mode, from: page.chatTitle() }));
      const sizes = Object.fromEntries(RH.SEED_MODES.map((m) => [m, size(m)]));
      asking = passages;
      panel.showAsk({ passages, subject, sizes });
    },
    async open({ question, subject, mode }) {
      const title = page.chatTitle();
      const seed = RH.buildSeed({ subject, question, passages: asking, mode, from: title });
      const kept = asking.map(({ anchor, role, text, path, scroll }) => ({ anchor, role, text, path, scroll }));
      const out = await ask('open', { title, subject, question: question.trim(), mode, passages: kept, seed, screen: screenArea() });
      if (!out) return;
      panel.close();
      setTray([]);
    },

    async showMap(all = mapAll) {
      const v = await ask('view');
      if (!v) return;
      self = v.self;
      const open = new Set(v.open);
      const root = self && RH.rootOf(v.tree, self);
      mapAll = all;
      const everything = RH.rowsOf(v.tree, open, null);
      const here = root ? RH.rowsOf(v.tree, open, root) : [];
      const wide = all || !here.length;
      panel.showMap({ rows: wide ? everything : here, self, all: wide, canAll: here.length > 0 && everything.length > here.length });
    },
    show: (id) => ask('show', { id, screen: screenArea() }),
    jump: (id) => ask('jump', { id, screen: screenArea() }),
    understood: (id) => ask('understood', { id }),
    remove: (id) => ask('remove', { id }),
  };
  let asking = [];

  const panel = RH.makePanel(act);

  function toggleMap() {
    if (panel.name() === 'map') panel.close();
    else act.showMap();
  }

  // --- jump to the passage a side question came from ---
  let flash = 0;
  async function jump(node, i = 0) {
    const p = node.passages[i];
    const total = node.passages.length;
    clearTimeout(flash);
    page.paint('rh-flash', []);
    panel.toast('Looking for the passage\u2026', { ms: 0 });
    const status = await page.goTo(p);
    const buttons = [];
    if (total > 1) buttons.push(['Next', () => jump(node, (i + 1) % total)]);
    buttons.push(['Back to ' + (node.subject || 'window'), () => act.show(node.id)]);
    const which = total > 1 ? 'Passage ' + (i + 1) + ' of ' + total : 'Source passage';
    const text = {
      found: which + ': ' + (node.question || node.subject),
      missing: which + ' was not found. The answer may have changed: \u201c' + p.anchor.quote.slice(0, 80) + '\u201d',
      ambiguous: which + ' appears more than once, so no jump: \u201c' + p.anchor.quote.slice(0, 80) + '\u201d',
      stopped: 'Stopped looking, since you scrolled',
    }[status];
    panel.toast(text, { buttons, ms: status === 'found' ? 12000 : 0, bad: status === 'missing' || status === 'ambiguous' });
    if (status !== 'found') return;
    // Flash three times, finding the text again each time in case the page redrew it.
    for (let n = 0; n < 6; n++) {
      const [hit] = page.locate([p]);
      page.paint('rh-flash', n % 2 === 0 && hit.range ? [hit.range] : []);
      await new Promise((r) => (flash = setTimeout(r, n === 4 ? 1500 : 220)));
    }
  }

  // --- this tab's place in the map ---
  async function fill({ seed, subject }) {
    const how = await page.fill(seed);
    const again = ['Copy the text', async () => panel.toast((await page.copy(seed)) ? 'Copied: paste it into the message box' : 'Could not copy', { ms: 0 })];
    if (how === 'filled') panel.toast('Question about ' + (subject || 'the passage') + ' is ready: check it, then press Send', { ms: 9000 });
    else if (how === 'after-draft') panel.toast('Added below the text that was already there: check it, then press Send', { ms: 9000 });
    else if (await page.copy(seed)) panel.toast('Message box not found. The text is copied: paste it in, then press Send', { ms: 0, bad: true, buttons: [again] });
    else panel.toast('Message box not found, and copying needs a click', { ms: 0, bad: true, buttons: [again] });
  }

  async function arrive() {
    href = location.href;
    const key = chatKey();
    if (key) {
      const stored = (await chrome.storage.local.get('tray:' + key))['tray:' + key];
      if (stored) tray = stored;
      else if (tray.length && arrive.key === null) setTray(tray); // a new chat just got its address
      else tray = [];
    } else if (arrive.key) tray = [];
    arrive.key = key;

    const out = await ask('hello');
    if (!out) return;
    self = out.self;
    if (out.fill) fill(out.fill);
    if (out.check) {
      // Link this chat to the map only if it really holds our question. If no message of yours can be
      // read within 10 seconds, trust that the window was used as intended.
      const mine = await page.waitFor(() => page.messages().find((m) => m.role === 'user'), 10000);
      const ok = !mine || RH.looksLikeSeed(mine.el.textContent, out.check);
      if (href !== location.href) return;
      await ask('link', { id: self, ok });
      if (!ok) panel.toast('This chat does not hold the question, so it is not on the map');
    }
    if (out.jump) {
      await page.waitFor(() => page.messages().length, 15000);
      await page.sleep(400);
      jump(out.jump);
    }
    await learnSources();
  }

  async function learnSources() {
    const { tree } = await chrome.storage.local.get('tree');
    const own = tree && (RH.nodeByKey(tree, chatKey(), RH.CHAT_PATH) || tree.nodes[self]);
    sources = own ? RH.childrenOf(tree, own.id).filter((n) => !n.understood).flatMap((n) => n.passages) : [];
    repaint();
  }

  // --- events ---
  // On window, at document_start, so this runs before the page's own shortcuts.
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    const inside = e.composedPath().includes(panel.host);
    const name = RH.keyName(e);
    const recording = inside && panel.name() === 'keys';
    const id = !recording && Object.keys(keys).find((k) => keys[k] === name);
    if (id) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (!chrome.runtime?.id) panel.toast('Rabbit Hole was updated: reload this page', { bad: true });
      else ({ add: act.add, ask: act.ask, map: toggleMap })[id]();
    } else if (inside) {
      e.stopImmediatePropagation(); // typing in the panel must not reach the page
      panel.key(e);
    }
  }, true);
  for (const type of ['keypress', 'keyup']) {
    addEventListener(type, (e) => e.composedPath().includes(panel.host) && e.stopImmediatePropagation(), true);
  }
  for (const type of ['input', 'beforeinput', 'paste', 'copy', 'cut', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'focusin', 'focusout']) {
    panel.host.addEventListener(type, (e) => e.stopPropagation());
  }

  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m.op === 'where') reply({ url: location.href });
    if (m.op === 'jump') jump(m.node);
    if (m.op === 'toggle-map') toggleMap();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.keys) keys = changes.keys.newValue || RH.defaultKeys();
    if (!changes.rev && !changes.keys) return;
    learnSources();
    if (changes.rev && panel.name() === 'map') act.showMap();
  });

  // The page redraws answers while writing them and while scrolling: put the highlights back, and
  // notice when it moves to another chat without a page load.
  let due = 0;
  function changed() {
    if (due) return;
    due = setTimeout(() => {
      due = 0;
      if (!chrome.runtime?.id) return watcher.disconnect();
      if (location.href !== href) arrive();
      if (tray.length || sources.length) repaint();
      if (panel.host.isConnected) panel.place();
    }, 250);
  }
  const watcher = new MutationObserver(changed);

  async function start() {
    const got = await chrome.storage.local.get('keys');
    if (got.keys) keys = { ...keys, ...got.keys };
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
    watcher.observe(document.documentElement, { attributes: true });
    if (globalThis.navigation) navigation.addEventListener('currententrychange', changed);
    await arrive();
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
