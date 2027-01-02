// Ties the page, the panel, the side chats in its frames and the background together.
// "The chat on screen" is the conversation this tab shows. Its id is `self`, null until it is on the map.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const page = RH.page;
  const KEEP = 3; // frames kept alive. Each is a whole claude.ai page.
  const SENDING = 30000; // ms a new chat may take to be made
  const TYPED = 8000; // after that, typing in the box means that it was not sent

  let keys = RH.defaultKeys();
  let tray = []; // picked passages, from the chat on screen and from its side chats
  let tree = RH.emptyTree();
  let self = null;
  let popped = new Set(); // side chats in a window of their own
  let panes = []; // the side chats on show, in order
  let active = null; // the one of them in use
  let view = 'chat';
  let all = false;
  let query = '';
  let project = null; // where new side chats start, see project.js
  let projectTip = true; // was the offer made?
  let few = false; // only the buttons a first question needs, see setFew
  let goBack = null; // after a jump to a source: the side chat to return to
  const seen = new Map(); // conversation -> { id, open, panes }, to restore the panel when returning to it

  const host = document.createElement(RH.HOST);
  const shadow = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet();
  css.replaceSync(RH.STYLE + RH.MARKS_STYLE + RH.PILL_STYLE);
  shadow.adoptedStyleSheets = [css];

  const say = (text, more) => cards.toast(text, more);
  const nameOf = (id) => RH.chatName(tree.nodes[id]);
  const chatKey = () => RH.chatKey(location.href, RH.CHAT_PATH);
  const { squash } = RH;

  // Does the extension still run? Not in a page that was open while it was updated.
  function alive() {
    if (chrome.runtime?.id) return true;
    say('Rabbit Hole was updated: reload this page', { bad: true });
    return false;
  }

  // Runs work(), but not twice at once. The second click of a double click is left out by the buttons.
  const running = new Set();
  async function once(name, work) {
    if (running.has(name)) return;
    running.add(name);
    try {
      return await work();
    } finally {
      running.delete(name);
    }
  }

  // Text is for the chat that was on screen when the person asked for it. That may take a while, and they may
  // go to another chat or start typing. landed: the address whose chat is known to be `self`.
  let landed = null;
  let landedAt = 0;
  const settled = () => landed === location.pathname;
  const settle = () => page.waitFor(settled, 8000);
  const aimNow = () => ({ self, since: Date.now() });
  const onAim = (aim) => settled() && !!self && self === aim.self;
  const copyButton = (text) => ['Copy the text', async () => say((await page.copy(text)) ? 'Copied: paste it into the message box' : 'Could not copy', { ms: 0 })];
  const MOVED = 'You are in another chat now, so nothing was added';
  // Nothing was added, and why. The text is not lost.
  const lost = (why, text) => (say(why, { ms: 0, bad: true, buttons: [copyButton(text)] }), false);

  // --- background ---
  async function ask(op, fields) {
    if (!alive()) return null;
    try {
      const out = await chrome.runtime.sendMessage({ op, url: location.href, ...fields });
      if (!out.ok) say(out.error, { bad: true });
      return out.ok ? out : null;
    } catch {
      say('Rabbit Hole did not answer: reload this page', { bad: true });
      return null;
    }
  }
  // Hands text to the tab that shows chat `to`. True once that tab has it.
  async function relay(to, message, text) {
    const out = await ask('relay', { to, message });
    if (!out) return false;
    if (!out.there) return lost('No tab shows \u201c' + nameOf(to) + '\u201d now, so nothing was added. Open it, then try again', text);
    return !!out.done;
  }
  // Sizes for the savings estimate. Quiet: a failure here is nothing to bother anyone with.
  const sendSizes = (m) => (chrome.runtime?.id ? chrome.runtime.sendMessage({ op: 'measure', ...m }).catch(() => null) : null);
  const meter = RH.makeMeter(sendSizes);
  const screenArea = () => ({ left: screen.availLeft || 0, top: screen.availTop || 0, width: screen.availWidth, height: screen.availHeight });

  // --- side chats in frames ---------------------------------------------------------------------
  // frames: id -> { id, el, side, wait, open, used, gone, work, busy, model, clean, note, away }
  //   side: what frame.js offers, once that page runs. wait: resolves with it.
  //   sent: when Send was pressed, until its answer starts.
  //   clean: its box holds our text only, so edits there are edits of the question.
  //   inProject: the project it is starting in. fell: that did not work, so it starts as a normal chat.
  const frames = new Map();
  let clock = 0;
  let blocked = false; // claude.ai refused to load in a frame here
  // id -> 'busy' while answering, 'new' for an answer not looked at yet. Only a loaded page can tell, so a
  // side chat in a window of its own, or not loaded, has no state here.
  const busy = new Map();
  // id -> { ready, old, last, busy }: a summary for the main chat was asked for there. ready: it has come in.
  // old, last: marks of the newest answer and the newest message of the person then. busy: the answer to the
  // request was seen being written. Kept with the side chat (`sum`), so a reload does not lose it.
  const sums = new Map();
  let sumWrites = 0; // on their way: until then this copy is newer than the tree
  function setSum(id, sum) {
    if (sum) sums.set(id, sum);
    else sums.delete(id);
    sumWrites++;
    ask('note', { id, sum }).finally(() => sumWrites--);
    draw();
  }
  const markOf = (text) => RH.letters(text).length + ':' + RH.letters(text).slice(-40);
  const frameOf = (el) => [...frames.values()].find((f) => f.el === el);

  function hope() {
    let done;
    const p = new Promise((r) => (done = r));
    return { p, done };
  }

  function getFrame(id) {
    const old = frames.get(id);
    if (old && old.el.isConnected) return Object.assign(old, { used: ++clock });
    if (old) dropFrame(old); // something removed it from the page
    const node = tree.nodes[id];
    const url = node.url || RH.startUrl(project, node, RH.NEW_CHAT_URL);
    const f = { id, el: panel.addFrame(id, url, RH.chatName(node)), inProject: !node.url && url !== RH.NEW_CHAT_URL ? project : null, side: null, wait: hope(), gone: hope(), used: ++clock, work: Promise.resolve() };
    frames.set(id, f);
    f.el.addEventListener('load', () => {
      let ours = false;
      try {
        ours = !!f.el.contentDocument;
      } catch {
        // another origin: Chrome's own error page
      }
      if (!ours && frames.get(id) === f) f.loaded ? failed(f) : refused(f);
    });
    thin();
    return f;
  }

  const isUp = (id) => panes.includes(id);

  // Keeps few frames alive besides those on show. One that holds unsent text goes last, and one that is
  // answering stays: nobody else could tell when it is done.
  function thin() {
    const rest = [...frames.values()].filter((f) => !isUp(f.id) && busy.get(f.id) !== 'busy').sort((a, b) => a.used - b.used);
    const free = (f) => !(f.side && tree.nodes[f.id]?.url && f.side.page.unsent());
    const keep = Math.max(KEEP, panes.length + 1);
    while (frames.size > keep && rest.length) {
      const i = Math.max(0, rest.findIndex(free));
      if (!free(rest[i]) && frames.size <= keep + 2) break;
      putAway(rest.splice(i, 1)[0]);
    }
  }

  // Drops a frame. An unsent question is stored first, then taken out of the box, or claude.ai would
  // show it as the draft of the next new chat.
  function putAway(f) {
    const node = tree.nodes[f.id];
    if (f.side && node && !node.url && node.seed) {
      keepEdits(f, true);
      frames.delete(f.id);
      f.gone.done();
      f.el.inert = true;
      try {
        f.side.page.takeOut([f.seed || node.seed]);
      } catch {
        // its page is gone already
      }
      setTimeout(() => panel.dropFrame(f.el), 1000); // time for the page to store the empty box
    } else dropFrame(f);
    if (busy.get(f.id) === 'busy' || !node) busy.delete(f.id);
  }
  function dropFrame(f) {
    frames.delete(f.id);
    f.gone.done();
    panel.dropFrame(f.el);
  }

  // Runs work(side) in order, once that chat's page is up. Null if the frame went away meanwhile.
  function within(id, work) {
    const f = getFrame(id);
    const run = f.work.then(async () => {
      await Promise.race([f.wait.p, f.gone.p]);
      return f.side && frames.get(id) === f ? Promise.race([work(f.side), f.gone.p]) : null;
    });
    f.work = run.catch(() => {});
    return run.then((x) => (x === undefined ? null : x));
  }

  // The question as the person has edited it, stored shortly after they stop typing.
  function keepEdits(f, now) {
    clearTimeout(f.note);
    const node = tree.nodes[f.id];
    if (!f.clean || !node || node.url || RH.chatKey(f.side.url(), RH.CHAT_PATH)) return;
    const text = f.side.page.unsent();
    if (!text || squash(text) === squash(f.seed)) return;
    const store = () => {
      f.seed = text;
      ask('note', { id: f.id, seed: text });
    };
    if (now) store();
    else f.note = setTimeout(store, 800);
  }

  // Is that project's page there, with a message box? Not when it is deleted, or looks different one day.
  const projectOpens = async (there, url, id, gone = () => false) =>
    (await page.waitFor(() => (gone() || !RH.onProject(url(), id) ? 'gone' : there.messageBox() && 'here'), 10000)) === 'here';
  function startPlain(f) {
    f.fell = f.inProject;
    f.inProject = f.side = null;
    tree = RH.editNode(tree, f.id, { plain: true });
    ask('note', { id: f.id, plain: true });
    try {
      f.el.contentWindow.location.replace(RH.NEW_CHAT_URL); // no extra step for the Back button
    } catch {
      f.el.src = RH.NEW_CHAT_URL;
    }
  }

  // It was there before, so this is no refusal: the connection failed, for example.
  function failed(f) {
    dropFrame(f);
    busy.delete(f.id);
    draw();
    if (isUp(f.id)) panel.say(f.id, 'This side chat did not load', [['Load it again', () => openChat(f.id)]]);
  }

  function refused(f) {
    if (f.inProject && !tree.nodes[f.id]?.url) return startPlain(f);
    if (!isUp(f.id)) return dropFrame(f);
    blocked = true;
    dropFrame(f);
    panes.forEach((id) => showPlace(id));
    say('Claude would not load inside the panel, so it opens in a window', { ms: 9000 });
    ask('pop', { id: f.id, screen: screenArea() });
  }

  // Has the person typed somewhere else since this side chat was opened? Then the keys stay there: a chat that
  // is ready only now must not take the focus. f null: is it a side chat they typed in, not this page?
  const elsewhere = (f, since) => [f && page, ...[...frames.values()].filter((x) => x !== f && x.side).map((x) => x.side.page)].some((p) => p && p.typedAt() > since);

  // Puts the question in a new side chat, or shows an old one.
  function setUp(f, side) {
    const node = tree.nodes[f.id];
    f.inProject = null;
    f.loaded = true;
    const started = page.waitFor(() => f.side !== side || side.page.messageBox(), 12000).then(() => {
      side.tidy();
      if (isUp(f.id)) showPlace(f.id, true);
      // A page that starts up takes the focus. Not while the person is busy elsewhere.
      if (isUp(f.id)) setTimeout(() => (f.el.inert = !isUp(f.id)), f.open ? 0 : 900);
    });
    if (node && !node.url && node.seed && !RH.chatKey(side.url(), RH.CHAT_PATH)) {
      f.seed = node.seed;
      f.clean = false;
      // Whatever else is waiting for this chat comes after its question.
      started.then(() => side.page.fill(f.seed, { once: true, stale: RH.strays(tree, f.id), meant: () => f.side === side && !RH.chatKey(side.url(), RH.CHAT_PATH), after: () => elsewhere(f, f.opened) && giveBack() })).then((how) => {
        if (f.side !== side) return;
        f.clean = side.page.sameText(side.page.unsent(), f.seed);
        side.tidy(); // before the box is seen
        side.page.showSend();
        if (how !== 'moved') filled(how, f.seed, f.id, f.fell);
        f.fell = null;
        f.wait.done(side);
      }).catch(() => {});
    } else f.wait.done(side);
    if (f.open) started.then(() => f.id === active && f.open && !elsewhere(f, f.opened) && side.focus());
  }

  // What frame.js calls. Same extension and same origin, so these are plain function calls.
  RH.hub = {
    press(name, el, repeat) {
      const f = frameOf(el);
      return !!f && press(name, f.id, repeat);
    },
    openFrom: (id, from) => act.toggleChat(id, from),
    // The pointer rests on a frame.
    lookedAt(el) {
      const f = frameOf(el);
      if (f && isUp(f.id)) seenAnswer(f.id);
    },
    keys: () => keys,
    // The person clicked or typed in a frame.
    focusIn(el) {
      lastFocus = el;
      sideFocusAt = Date.now();
      panel.closeMenu();
      textMenu.close();
      const f = frameOf(el);
      if (f && isUp(f.id)) act.focusChat(f.id);
    },
    more: (el) => canAdd(frameOf(el)?.id),
    few: () => few,
    // Highlighted text in a frame was clicked.
    textMenu(el, { rect: r, ...on }) {
      const o = el.getBoundingClientRect();
      act.textMenu({ ...on, rect: { ...r, left: r.left + o.left, right: r.right + o.left, top: r.top + o.top, bottom: r.bottom + o.top } }, frameOf(el)?.id);
    },
    closeText: (el) => textAt === frameOf(el)?.id && textMenu.close(),
    textKey: (name) => textKey(name),
    // A button on the selection in a frame.
    pill(el, what) {
      const f = frameOf(el);
      if (f) act[what](f.id);
    },
    giveBack,
    listName: betterName,
    measure: sendSizes,

    // A frame's page has started. That is also so after it loaded again, or went to another page.
    ready(el, side) {
      const f = frameOf(el);
      if (!f) return;
      f.side = side;
      drawMarks();
      if (f.inProject && !tree.nodes[f.id]?.url && !RH.chatKey(side.url(), RH.CHAT_PATH)) {
        projectOpens(side.page, side.url, f.inProject.id, () => f.side !== side).then((ok) => {
          if (f.side !== side || frames.get(f.id) !== f) return;
          if (!ok) return startPlain(f);
          if (!f.inProject.name) nameProject(f.inProject.id, side.page);
          setUp(f, side);
        }).catch(() => {});
      } else setUp(f, side);
      this.stir(el);
    },

    // Send was pressed in a new chat. It counts as answering from now on, while claude.ai makes the chat.
    sending(el) {
      const f = frameOf(el);
      if (!f || tree.nodes[f.id]?.url) return;
      f.sent = Date.now();
      cards.hush(); // the hint to press Send has done its work
      setTimeout(() => this.stir(el), SENDING + 100); // nothing may change on the page if it fails
      this.stir(el);
    },

    // Something changed in a frame.
    stir(el) {
      const f = frameOf(el);
      const node = f && tree.nodes[f.id];
      if (!node || !f.side) return;
      const { page: there } = f.side;
      const now = there.answering();
      const was = busy.get(f.id);
      const came = f.sent && !now && there.messages().some((m) => m.role === 'assistant');
      const failed = f.sent && !now && !came && (Date.now() - f.sent > SENDING || there.typedAt() - f.sent > TYPED);
      if (now || came || failed) f.sent = 0;
      if (now || f.sent) busy.set(f.id, 'busy');
      else if (failed) busy.delete(f.id);
      else if (was === 'busy') inUse(f.id) ? busy.delete(f.id) : busy.set(f.id, 'new');
      if (sums.has(f.id)) lookForSummary(f, now);
      if (busy.get(f.id) !== was) {
        draw();
        if (busy.get(f.id) === 'new') panel.ring(f.id);
        if (was === 'busy') thin();
      }
      if (RH.chatKey(f.side.url(), RH.CHAT_PATH) && RH.chatId(RH.chatKey(f.side.url(), RH.CHAT_PATH)) === RH.chatId(RH.chatKey(node.url, RH.CHAT_PATH))) noteTitle(f.id, there);
      const model = there.modelName();
      if (model && model !== f.model) {
        f.model = model;
        if (!node.usage || node.usage.model !== model) ask('note', { id: f.id, model });
      }
      keepEdits(f);
      if (panel.covers()) cards.placeNotes(); // its message box may have grown
      const url = f.side.url();
      if (url !== f.url) {
        f.url = url;
        arrived(f, node, url);
      }
    },
  };

  // Has the summary come in? Looked at twice, since an answer may start a moment after it was sent.
  function lookForSummary(f, answering) {
    const there = f.side.page;
    const { id } = f;
    const sum = sums.get(id);
    const asked = there.lastAsked();
    const isAsk = RH.isSummaryAsk(asked);
    clearTimeout(f.sum);
    if (sum.ready) {
      if (answering) setSum(id, isAsk ? { ...sum, ready: false, busy: true } : null); // written anew, or they asked on
      return;
    }
    if (answering && !holdsAsk(there)) {
      if (isAsk && !sum.busy) setSum(id, { ...sum, busy: true });
      else if (!isAsk && asked && markOf(asked) !== sum.last) setSum(id, null); // something else was sent instead
      return;
    }
    // Sent, answered, and not an earlier summary.
    const isSummary = () => {
      const now = sums.get(id);
      const [ask, last] = there.messages().slice(-2);
      return !!now && !now.ready && !there.answering() && !!last && last.role === 'assistant' && ask.role === 'user' && RH.isSummaryAsk(there.lastAsked())
        && !holdsAsk(there) && !!there.lastAnswer() && (now.busy || markOf(there.lastAnswer()) !== now.old);
    };
    if (answering || !isSummary()) return;
    f.sum = setTimeout(() => {
      if (frames.get(id) !== f || !isSummary()) return;
      setSum(id, { ...sums.get(id), ready: true });
      say('The summary of \u201c' + nameOf(id) + '\u201d is ready', { ms: 15000, buttons: [['Use in main chat', () => act.useAnswer(id)]] });
    }, 700);
  }

  const holdsAsk = (there) => RH.letters(there.unsent()).includes(RH.letters(RH.SUMMARY_ASK));

  // Is the person with this side chat now? Then its answer needs no bell.
  const inUse = (id) => active === id && isUp(id) && panel.isOpen() && view === 'chat' && !document.hidden && document.activeElement === host;
  function seenAnswer(id) {
    if (busy.get(id) !== 'new') return;
    busy.delete(id);
    draw();
  }

  // A side chat's page has an address: link it, or say that it is some other chat.
  async function arrived(f, node, url) {
    const key = RH.chatKey(url, RH.CHAT_PATH);
    if (node.url) {
      if (RH.chatId(key) !== RH.chatId(RH.chatKey(node.url, RH.CHAT_PATH))) {
        say('This tab went to another chat, not \u201c' + nameOf(f.id) + '\u201d', { ms: 0, buttons: [['Go back', () => { cards.hush(); dropFrame(f); openChat(f.id); }]] });
      }
      return;
    }
    if (!key) return;
    clearTimeout(f.note); // sent: no longer a draft to keep
    const ok = await holds(f.side.page, f.seed || node.seed);
    if (f.url !== url || frames.get(f.id) !== f) return;
    await ask('link', { id: f.id, url, ok, framed: true });
    if (ok) {
      cards.hush(); // the hint to press Send has done its work
    } else say('This chat does not hold the question, so it is not on the map');
  }

  // Does the chat really hold our question? If no message of yours can be read within 10 seconds,
  // trust that it was used as intended.
  async function holds(there, seed) {
    const mine = await page.waitFor(() => there.messages().find((m) => m.role === 'user'), 10000);
    return !mine || !seed || RH.looksLikeSeed(mine.el.textContent, seed);
  }

  // --- drawing ----------------------------------------------------------------------------------

  const chats = () => (self ? RH.sideChats(tree, self) : []);
  const openChats = () => chats().filter((c) => !c.understood);

  function draw() {
    panel.render({
      chats: chats(), active, view, all, query, self, popped, busy, sums, tray: tray.length, keys, project, few, others: family().length > 1, canAdd: canAdd(homeOfAll(tray, self)),
      groups: view === 'list' && all ? RH.groupsOf(tree, query) : [],
      paths: new Map(self ? panes.map((id) => [id, RH.pathOf(tree, id).slice(RH.pathOf(tree, self).length - 1)]) : []),
    });
    cards.setCount(tray.length, keys.ask, panel.isOpen()); // the panel shows them itself
    const ready = panel.isOpen() ? [] : openChats().filter((c) => busy.get(c.id) === 'new').map((c) => c.id);
    cards.setReady(ready, ready.length ? nameOf(ready[0]) : '');
    drawMarks();
    page.tagList(lineFor);
  }

  // Each page gets the passages that were picked in it: the chat on screen, and every loaded frame.
  const homeOf = (p, node) => p.in || (node ? node.parent : self);
  function drawMarks() {
    const list = chats().flatMap((c) => c.passages.map((passage, i) => ({ id: c.id, i, n: c.n, name: RH.chatName(c), question: c.question, done: c.understood, passage, home: homeOf(passage, c) }))).filter((s) => !s.passage.quiet);
    const give = (m, id) => m.set({ tray: tray.filter((p) => homeOf(p) === id), sources: list.filter((s) => s.home === id), active: panel.isOpen() && view === 'chat' ? panes : [], states: busy });
    give(marks, self);
    for (const f of frames.values()) {
      try {
        if (f.side) give(f.side.marks, f.id);
      } catch {
        // that page is unloading
      }
    }
  }

  function setTray(next) {
    tray = next;
    const key = chatKey();
    if (key) {
      if (tray.length) chrome.storage.local.set({ ['tray:' + key]: tray });
      else chrome.storage.local.remove('tray:' + key);
    }
    draw();
  }

  // What was picked in chat `from` has been used. The person may be in another chat by now.
  function usedTray(from) {
    if (chatKey() === from) setTray([]);
    else if (from) chrome.storage.local.remove('tray:' + from);
  }

  async function refresh() {
    const v = await ask('view');
    if (v) take(v);
  }
  // coming: more is about to open, so an empty panel stays.
  function take(v, coming) {
    ({ tree, self } = v);
    popped = new Set(v.popped);
    for (const id of busy.keys()) if (!tree.nodes[id]) busy.delete(id);
    if (!sumWrites) {
      sums.clear();
      for (const n of Object.values(tree.nodes)) if (n.sum) sums.set(n.id, n.sum);
    }
    for (const f of [...frames.values()]) {
      if (!tree.nodes[f.id] || tree.nodes[f.id].understood || popped.has(f.id)) putAway(f);
    }
    const still = panes.filter((id) => self && tree.nodes[id] && !tree.nodes[id].understood && RH.isUnder(tree, id, self));
    if (still.length !== panes.length) setPanes(still);
    if (panel.isOpen() && view === 'chat' && !panes.length && !coming) closePanel();
    panes.forEach((id) => showPlace(id));
    draw();
  }

  // --- opening, closing, moving about -----------------------------------------------------------

  const rectOf = (id) => {
    const here = marks.rectOf(id);
    if (here || !panel.isOpen()) return here;
    const f = frames.get(tree.nodes[id]?.parent);
    const r = f && f.side && isUp(f.id) && f.side.marks.rectOf(id);
    if (!r) return null;
    const at = f.el.getBoundingClientRect();
    return { left: at.left + r.left, top: at.top + r.top, width: r.width, height: r.height };
  };

  // What the pane of a side chat shows: its frame, or where it is instead.
  function showPlace(id, loaded) {
    if (popped.has(id) || blocked) {
      return panel.say(id, blocked && !popped.has(id) ? 'This side chat opens in a window' : 'This side chat is in its own window', [
        ['Go to window', () => ask('pop', { id, screen: screenArea() })],
        ['Show it here', async () => {
          blocked = false;
          await ask('dock', { id });
          await refresh();
          panes.forEach((x) => frames.has(x) || openChat(x, { still: x !== id }));
          openChat(id);
        }],
      ]);
    }
    const f = frames.get(id);
    if (f && !f.el.isConnected) return panel.say(id, 'This side chat was taken off the page', [['Load it again', () => openChat(id)]]);
    if (loaded) panel.say(id, null);
  }

  // Which side chats are on show. Each must have a pane, and the one in use is one of them.
  const used = new Map(); // id -> when it was last in use
  function setPanes(next, enter) {
    for (const id of panes) {
      const f = !next.includes(id) && frames.get(id);
      if (f) f.el.inert = true;
    }
    panes = next;
    if (!isUp(active)) active = [...panes].sort((a, b) => (used.get(b) || 0) - (used.get(a) || 0))[0] || null;
    panel.setPanes(panes, enter);
  }
  // Puts one more on show. way: it takes the place of the one in use, as when stepping through them.
  // With no room left it takes the place of the one not used for longest.
  function withPane(id, way) {
    if (isUp(id)) return panes;
    const swap = (old) => panes.map((x) => (x === old ? id : x));
    if (way && active) return swap(active);
    if (!panel.canHold(panes.length + 1)) return swap([...panes].sort((a, b) => (used.get(a) || 0) - (used.get(b) || 0))[0]);
    const after = panes.indexOf(tree.nodes[id].parent) + 1 || panes.length; // next to the chat it came from
    return [...panes.slice(0, after), id, ...panes.slice(after)];
  }

  // from: the marker it grows out of. way: the side it comes in from. still: no movement, no focus.
  async function openChat(id, { from, way, still } = {}) {
    const node = tree.nodes[id];
    if (!node) return;
    if (!self || !RH.isUnder(tree, id, self)) {
      if (id === self) return;
      return ask('go', { id, then: 'open' });
    }
    from = from || (way || still ? null : rectOf(id));
    if (goBack) cards.hush(); // the way back was offered in a message
    goBack = null;
    if (node.understood) {
      tree = RH.editNode(tree, id, { understood: false });
      await ask('note', { id, understood: false });
    }
    const wasOpen = panel.isOpen();
    const fromList = view === 'list';
    view = 'chat';
    used.set(id, ++clock);
    if (busy.get(id) === 'new' && !still) busy.delete(id);
    // After closing them all, a marker opens just its own.
    const next = wasOpen || still || isUp(id) ? withPane(id, way) : [id];
    active = id;
    setPanes(next, { id, from: fromList ? null : from, way, still: still || !wasOpen });
    const away = popped.has(id) || blocked;
    const f = away ? null : getFrame(id);
    if (f) Object.assign(f, { open: !still, opened: Date.now() });
    panel.open(still ? 'still' : from);
    if (!wasOpen) panes.forEach((x) => x !== id && wake(x));
    if (away) {
      showPlace(id);
      if (!still) ask('pop', { id, screen: screenArea() });
    } else if (wake(id) && !still) f.side.focus();
    thin();
    cards.place();
    draw();
    remember();
  }
  // Loads what is on show, or says what it waits for. Returns true once it can be used.
  function wake(id) {
    if (popped.has(id) || blocked) return showPlace(id), false;
    const f = getFrame(id);
    const ready = !!(f.side && f.side.page.messageBox());
    if (ready) {
      f.el.inert = false;
      f.side.tidy(); // out of sight it could not measure anything
    }
    panel.say(id, ready ? null : 'Loading \u201c' + nameOf(id) + '\u201d', [], true);
    return ready;
  }
  // Several at once, as they were before a reload or a visit to another chat.
  function restore(ids, id) {
    const list = ids.filter((x) => tree.nodes[x] && !tree.nodes[x].understood);
    if (!list.length) return panel.isOpen() && closePanel(true);
    setPanes(list, { still: true });
    openChat(list.includes(id) ? id : list[0], { still: true });
    panes.forEach(wake);
  }

  function remember() {
    if (!self) return;
    const now = { id: active, open: panel.isOpen(), panes };
    seen.set(self, now);
    const mark = JSON.stringify([self, now]); // the background keeps one per tab, so each move counts
    if (mark === remember.last) return;
    remember.last = mark;
    ask('panel', { self, ...now });
  }

  // still: something else takes the focus, or none should move.
  function closePanel(still) {
    if (!panel.isOpen()) return;
    shut(still);
    remember();
  }
  function shut(still) {
    const inside = document.activeElement === host;
    const to = active && marks.rectOf(active);
    for (const id of panes) if (frames.has(id)) frames.get(id).el.inert = true;
    panel.close(to);
    cards.place();
    draw();
    if (inside && !still) toBox();
  }
  // Where the person last put the focus: an element, a side chat's frame, or null for the plain page.
  let lastFocus = null;
  let sideFocusAt = 0; // when a side chat last took it
  addEventListener('pointerdown', () => (lastFocus = null), true);
  addEventListener('focusin', (e) => {
    const el = e.composedPath()[0];
    if (el.localName === 'iframe' || (page.mine() && lastFocus?.localName === 'iframe')) return; // see putBack
    lastFocus = el;
  }, true);
  function giveBack() {
    const el = lastFocus;
    const f = el && el.localName === 'iframe' && frameOf(el);
    if (f && f.side && !f.el.inert) return f.side.focus();
    window.focus();
    if (el && !f && el.isConnected) el.focus({ preventScroll: true });
    else if (shadow.activeElement) shadow.activeElement.blur();
  }
  function toBox() {
    window.focus();
    const box = page.messageBox();
    if (box) box.focus({ preventScroll: true });
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  const lastOpen = () => {
    const list = openChats();
    const id = active || (seen.get(self) || {}).id;
    return list.some((c) => c.id === id) ? id : list.length ? list[list.length - 1].id : null;
  };
  // Opens the panel again as it was left.
  function reopen() {
    const id = lastOpen();
    if (!id) return act.showList();
    const rest = panes.length ? panes : (seen.get(self) || {}).panes || [];
    if (!panes.length) setPanes(rest.filter((x) => openChats().some((c) => c.id === x)), { still: true });
    openChat(id);
  }

  // --- what cards, panel and hotkeys can ask for ------------------------------------------------

  const act = {
    keys: () => keys,
    setKeys(k) {
      keys = k;
      chrome.storage.local.set({ keys });
      draw();
    },
    panelRect: () => (panel.isOpen() ? panel.rect() : null),
    anchor: (what, id) => panel.anchor(what, id),
    others: () => openChats().length > 0,
    // few: a new user's view. Everything else stays in the menus and on the hotkeys.
    setFew(on) {
      few = on;
      chrome.storage.local.set({ buttons: on ? 'few' : 'all' });
      draw();
    },
    about: () => panel.about(),
    // The layout changed, or changes for `ms`: what stands on the page goes along.
    moved(ms) {
      marks.follow(ms);
      const until = performance.now() + ms;
      const step = () => {
        cards.placeNotes();
        if (performance.now() < until) requestAnimationFrame(step);
      };
      step();
    },
    menuRect: () => textMenu.el()?.getBoundingClientRect() || panel.menuRect(),
    menuChanged: () => cards.placeNotes(),
    // Where messages go: the bottom of the main text. When the panel covers that, the side chat in use.
    noteArea() {
      if (!panel.covers()) {
        const view = page.viewArea();
        const box = page.boxArea();
        const right = panel.isOpen() ? panel.rect().left - 8 : innerWidth - 8;
        return { left: Math.max(8, box ? box.left : view.left), right: Math.min(right, box ? box.right : view.right), top: view.top + 12, bottom: (box && box.top > 120 ? box.top : view.bottom) - 12 };
      }
      const f = view === 'chat' && frames.get(active);
      const at = (f && panel.paneRect(active)) || panel.rect();
      const box = f && f.side && !f.el.inert && f.side.page.boxArea();
      const low = box && box.top > 120 ? f.el.getBoundingClientRect().top + box.top - 12 : at.bottom - 60;
      return { left: at.left + 8, right: at.right - 8, top: at.top + 40, bottom: low };
    },
    keepWidth: (width) => chrome.storage.local.set({ boxWidth: width }),
    keepSizes: (boxSizes) => chrome.storage.local.set({ boxSizes }),
    setStacked(on) {
      panel.setStacked(on);
      chrome.storage.local.set({ stacked: on });
    },
    // This one is in use now: hotkeys and new context go to it.
    focusChat(id) {
      used.set(id, ++clock);
      seenAnswer(id);
      if (active === id) return;
      active = id;
      draw();
      remember();
    },
    // The window got smaller: the ones not used for longest go back to the row on top.
    trim(most) {
      const keep = [...panes].sort((a, b) => (used.get(b) || 0) - (used.get(a) || 0)).slice(0, most);
      setPanes(panes.filter((id) => keep.includes(id)), { still: true });
      thin();
      draw();
      remember();
    },
    // A marker or a name in the row: opens that side chat, or closes it when it is on show. From the row
    // (chip) one that is on show but not in use is put in use first, as a taskbar does.
    toggleChat(id, from, chip) {
      const on = panel.isOpen() && view === 'chat' && isUp(id);
      if (!on || (chip && id !== active)) return openChat(id, { from });
      act.hide(id, !chip);
    },
    openReady(list) {
      setPanes([...new Set([...panes, ...list])].slice(-RH.rowsIn(innerHeight)), { still: true });
      openChat(list[0]);
    },
    // Takes one off the screen, into its marker or its name in the row, where it stays. quiet: the focus
    // is somewhere else already.
    hide(id, quiet) {
      const next = panes.filter((x) => x !== id);
      if (!next.length) return closePanel();
      setPanes(next, { to: rectOf(id) || panel.chipRect(id) });
      thin();
      draw();
      remember();
      if (!quiet) frames.get(active)?.side?.focus();
    },
    only(id) {
      active = id;
      setPanes([id]);
      thin();
      draw();
      remember();
      frames.get(id)?.side?.focus();
    },
    // Returns a function that gives the focus back.
    focusNow() {
      const at = shadow.activeElement;
      const f = at && at.localName === 'iframe' && frameOf(at);
      if (f && f.side) return () => f.side.focus();
      const el = at || document.activeElement;
      return () => el && el.isConnected && el !== document.body && el.focus({ preventScroll: true });
    },
    closePanel,
    showKeys: () => cards.showKeys(),
    project: () => project,
    projectHere,
    showProject: (from) => cards.showProject(from),
    // id null: the one in use, or the first that was sent.
    showGroup(id, from = 'more') {
      id = [id, active, ...chats().map((c) => c.id)].find((x) => x && tree.nodes[x]?.parent && tree.nodes[x].url);
      if (!id) return;
      cards.showGroup({ id, from, title: tree.nodes[id].title || nameOf(id), name: listName(id), main: mainName(id) });
    },
    useProject,
    turnProject: (on) => useProject(project.id, project.name, on),
    showCheck: () => cards.showCheck(),
    toMain() {
      if (panel.covers()) closePanel(true);
      toBox();
    },
    toConversation: (id) => (id === self ? act.toMain() : ask('go', { id })),

    // --- picking ---
    // at: the side chat whose page has the selection, null for the chat on screen.
    pageOf: (at) => (at ? frames.get(at)?.side?.page : page),
    // Where the selection is on the screen, for the question card.
    spotOf(at) {
      const there = act.pageOf(at);
      const r = there && there.selectionRect();
      if (!r) return null;
      const o = at ? frames.get(at).el.getBoundingClientRect() : { left: 0, top: 0 };
      return { left: r.left + o.left, right: r.right + o.left, top: r.top + o.top, bottom: r.bottom + o.top, inPage: true };
    },
    pick(at) {
      const there = act.pageOf(at);
      const got = there ? there.selected() : { error: 'Select some text first' };
      if (got.error) return got;
      const passage = { ...got.passage, in: at || self, chat: at ? nameOf(at) : page.chatTitle() };
      there.clearSelection(); // shows the highlight, and closes the page's own selection popup
      return { passage, cut: got.cut };
    },
    add(at) {
      const got = act.pick(at);
      if (got.error) return say(got.error);
      if (tray.some((p) => RH.sameAnchor(p.anchor, got.passage.anchor))) return say('Already picked');
      setTray([...tray, got.passage]);
      if (got.cut) say('Picked up to the end of the first message');
      else cards.hush();
      if (cards.name() === 'tray') act.showTray();
    },
    dropPassage(i) {
      setTray(tray.filter((_, j) => j !== i));
      if (tray.length) act.showTray();
      else cards.close();
    },
    // Highlighted text was clicked: what can be done with it, right there. at: in which side chat, if in one.
    textMenu({ picked, sources, rect }, at = null) {
      if (cards.name() === 'ask') return; // a question about it is being written
      const spot = { getBoundingClientRect: () => rect, setAttribute() {}, focus: act.focusNow() };
      textAt = at;
      const ids = [...new Set(sources.map((s) => s.id))];
      textMenu.open(spot, 'text', 'text', [
        picked ? [
          ['clear', 'Clear', '', () => act.unpick(picked)],
          tray.length > 1 && ['clearAll', 'Clear all ' + tray.length + ' picked', '', () => act.clearTray()],
          ['ask', 'Ask on the side', keys.ask, () => act.ask(at), 'About everything picked'],
        ] : [],
        ids.length ? [
          ...ids.map((id) => ['open', 'Open side chat ' + sources.find((s) => s.id === id).n, '', () => openChat(id), '', nameOf(id) + (tree.nodes[id].question && tree.nodes[id].question !== nameOf(id) ? ': ' + tree.nodes[id].question : '')]),
          ['quiet', picked ? 'Clear the underline' : 'Clear', '', () => act.quiet(sources), '', ids.length > 1 ? 'The side chats stay in the list' : 'The side chat stays in the list'],
        ] : [],
      ], { label: 'Highlighted text', start: true });
    },
    // Takes the underline and the number of these off the text.
    async quiet(list) {
      const set = async (on) => {
        for (const id of new Set(list.map((s) => s.id))) await ask('note', { id, quiet: list.filter((s) => s.id === id).map((s) => s.i), on });
        await refresh();
      };
      await set(true);
      cards.undo('Cleared from the text', () => set(false));
    },
    // Its lines are underlined again.
    async unquiet(id) {
      await ask('note', { id, quiet: tree.nodes[id].passages.map((_, i) => i), on: false });
      await refresh();
      act.toSource(id);
    },
    // One that was clicked in the text. Not while a question about it is being written.
    unpick(passage) {
      if (cards.name() === 'ask') return;
      const i = tray.findIndex((p) => p === passage || RH.sameAnchor(p.anchor, passage.anchor));
      if (i < 0) return;
      if (cards.name() === 'tray') return act.dropPassage(i);
      setTray(tray.filter((_, j) => j !== i));
    },
    clearTray() {
      const was = tray;
      const from = chatKey();
      if (was.length > 1) cards.undo('Cleared ' + RH.many(was.length, 'passage'), () => chatKey() === from && setTray([...was, ...tray]));
      setTray([]);
      cards.close();
    },
    showTray() {
      const lost = tray.map((p) => {
        const there = act.pageOf(homeOf(p) === self ? null : homeOf(p));
        return !there || there.locate([p])[0].status !== 'found';
      });
      cards.showTray(tray, lost);
    },
    // The picked passages plus the current selection, brought up to date.
    gather(at) {
      let got = act.pick(at);
      if (got.error && at && !tray.length) got = act.pick(null); // selected in the main chat, asked with a click here
      if (!got.error && !tray.some((p) => RH.sameAnchor(p.anchor, got.passage.anchor))) setTray([...tray, got.passage]);
      return tray.map((p) => {
        const there = act.pageOf(homeOf(p) === self ? null : homeOf(p));
        return there ? { ...there.refreshed(p), in: p.in, chat: p.chat } : p;
      });
    },

    // --- a new side chat ---
    ask(at = act.focused()) {
      const spot = act.spotOf(at);
      const none = !tray.length;
      const passages = act.gather(at);
      if (!passages.length) return say('Select some text first, then press ' + (keys.ask || 'Ask'));
      const first = passages[0];
      const subject = first.path[first.path.length - 1] || ''; // without a heading: Claude's own name for it, once it has one
      const homes = [...new Set(passages.map((p) => homeOf(p)))];
      const there = homes.length === 1 && act.pageOf(homes[0] === self ? null : homes[0]);
      const so = there && there.chatSoFar(); // the whole chat, when all of it is about one chat
      const whole = so && act.cut(so, passages);
      const size = (mode) => RH.wordCount(RH.buildSeed({ subject, question: '', passages, mode, from: first.chat, chat: whole }));
      const sizes = Object.fromEntries(RH.SEED_MODES.filter((m) => m !== 'chat' || whole).map((m) => [m, size(m)]));
      // Not all of a long chat is on the page: its size is a guess until it is read.
      if (whole && !so.all) sizes.chat = Math.round((sizes.chat * Math.min(so.size, RH.SEED_MOST)) / whole.list.reduce((n, m) => n + m.text.length, 0));
      const { modes, first: pick } = RH.choices(sizes);
      const cut = !!whole && so.size > RH.SEED_MOST;
      asking = { passages, there };
      cards.showAsk({ spot, passages, subject, sizes, modes, first: pick, guess: !!so && !so.all, cut, few,
        // Nothing was picked before: nothing stays picked. When it was sent, the picks are gone anyway.
        cancelled: () => none && setTray([]),
      });
    },
    cut: (so, passages) => RH.cutChat(so, passages.map((p) => p.answer)),
    // Outlines on the page what a choice of context takes along.
    preview(mode) {
      marks.outline(mode);
      for (const f of frames.values()) {
        try {
          if (f.side) f.side.marks.outline(mode);
        } catch {
          // that page is unloading
        }
      }
    },
    async open({ question, subject, mode }) {
      const { passages, there: source } = asking;
      let chat = null;
      if (mode === 'chat') {
        act.preview(null); // it would run along while the chat is read
        chat = act.cut(await source.readChat(), passages);
      }
      const seed = RH.buildSeed({ subject, question, passages, mode, from: passages[0].chat, chat });
      const parent = passages[passages.length - 1].in || null;
      const there = act.pageOf(parent && parent !== self ? parent : null);
      const card = cards.rect();
      const out = await ask('open', { title: page.chatTitle(), parent, subject, question: question.trim(), mode, passages: passages.map(slim), seed, mainModel: there && there.modelName() });
      if (!out) return;
      cards.close(true);
      setTray([]);
      await refresh();
      openChat(out.id, { from: rectOf(out.id) || card });
      if (chat && !chat.all) partly = { id: out.id, n: chat.list.length };
    },

    // --- context for a side chat that is already there ---
    // Everything here only fills a message box.
    into(at = act.focused()) {
      const spot = act.spotOf(at);
      const none = !tray.length;
      const passages = act.gather(at);
      if (!passages.length) return say('Select some text first, then press ' + (keys.into || 'Add'));
      const from = homeOfAll(passages, at || self);
      const list = family().filter((c) => c.id !== from);
      if (!list.length && none) setTray([]);
      if (!list.length) return say('No side chat to add to yet: press ' + (keys.ask || 'Ask') + ' to open one');
      if (list.length === 1) return deliver(list[0].id, passages);
      cards.showPicker({
        title: 'Add ' + RH.many(passages.length, 'passage') + ' to', hint: 'A number or Enter picks one', rows: list, first: at ? null : lastOpen(), by: () => spot || panel.anchor('into'),
        done: (id) => (cards.close(true), deliver(id, passages)),
      });
    },
    link(at = act.focused()) {
      const to = at || (self && tree.nodes[self].parent ? self : lastOpen());
      const list = family().filter((c) => c.id !== to);
      if (!to || !list.length) return say('Linking needs two side chats, e.g. Algebra and Geometry');
      cards.showPicker({
        title: 'Add to \u201c' + nameOf(to) + '\u201d from', hint: 'A number or Enter picks one', rows: list, first: null, by: () => panel.anchor('more', to),
        what: [['passages', 'Its question and passages'], ['answer', 'Its latest answer']],
        done: (id, what) => (cards.close(true), bringIn(to, id, what)),
      });
    },
    async back(at = act.focused()) {
      const node = tree.nodes[at || self];
      if (!node || !node.parent) return say('Select a takeaway in a side chat first, e.g. its last sentence');
      const got = act.pageOf(at || null)?.selected() || { error: 1 };
      if (got.error) return at ? act.use(at) : say('Select what you want to use first, e.g. one sentence of the answer');
      const from = at || self;
      return once('back ' + from, () => putBack(RH.buildTakeaway(nameOf(from), got.all), from, aimNow()));
    },

    // The button of a side chat. "Use the summary": just that. Else what is selected there goes into the main
    // chat's message box, and with nothing selected there is a choice.
    use: (id) => once('use ' + id, async () => {
      const node = tree.nodes[id];
      if (!node) return;
      const aim = aimNow();
      if (sums.get(id)?.ready) return act.useAnswer(id, aim);
      if (popped.has(id)) {
        const got = await peek(id);
        if (!got) return;
        if (got.selected) return putBack(RH.buildTakeaway(nameOf(id), got.selected), id, aim);
      } else if (act.pageOf(id) && !act.pageOf(id).selected().error) return act.back(id);
      panel.askUse(id);
    }),
    useAnswer: (id, aim = aimNow()) => once('answer ' + id, async () => {
      if (!tree.nodes[id]) return say('That side chat was removed');
      const name = '\u201c' + nameOf(id) + '\u201d';
      const summary = !!sums.get(id)?.ready;
      const got = popped.has(id) ? await peek(id, true) : await within(id, async (s) => (s.page.answering() ? { busy: true } : newest(s.page, id)));
      if (!got) return popped.has(id) ? undefined : say(name + ' was closed before its answer was read, so nothing was added');
      if (got.busy) return say('Claude is still answering in ' + name + ': try again when it is done');
      if (got.unseen) return outOfSight(id);
      if (!got.answer) return say('There is no answer in ' + name + ' yet');
      if (summary && !RH.isSummaryAsk(got.asked)) {
        setSum(id, null);
        return say('The newest answer in ' + name + ' is not the summary any more: click again to choose');
      }
      return putBack(RH.buildTakeaway(nameOf(id), got.answer), id, aim, () => summary && setSum(id, null));
    }),
    // Asks for the summary in the side chat itself. The person sends it.
    async useSummary(id) {
      const name = '\u201c' + nameOf(id) + '\u201d';
      const text = RH.SUMMARY_ASK;
      if (popped.has(id)) return relay(id, { op: 'fill', text, what: 'Request for a short summary added', single: true }, text);
      const aim = aimNow();
      const how = await within(id, async (s) => {
        const now = await newest(s.page, id);
        if (now.unseen || !now.answer) return now.unseen ? 'unseen' : 'empty';
        frames.get(id).clean = false;
        const done = await s.page.fill(text, { single: true, since: aim.since, meant: isStill(id, s) });
        s.page.showSend();
        if (['filled', 'after-draft', 'there'].includes(done)) setSum(id, { old: markOf(now.answer), last: markOf(now.asked) });
        return done;
      });
      if (how === null) return;
      if (how === 'unseen') return outOfSight(id);
      if (how === 'empty') return say('There is no answer in ' + name + ' yet');
      if (!['filled', 'after-draft', 'there'].includes(how)) return tellFilled(how, text, '', { name, again: () => act.useSummary(id) });
      if (!onAim(aim) || !isUp(id)) return; // they are somewhere else by now, and the request waits there
      act.focusChat(id);
      frames.get(id)?.side?.focus();
      say('Press Send in ' + name + (how === 'after-draft' ? ' (the request is below your own text)' : '') + '. Then one click brings the summary here.', { ms: 10000 });
    },

    // --- moving ---
    // Between a side chat and its source, and back again.
    source(at = act.focused()) {
      if (goBack && tree.nodes[goBack]) return openChat(goBack);
      if (at) return act.toSource(at);
      if (self && tree.nodes[self].parent && !panel.isOpen()) return act.toSource(self);
      const id = lastOpen();
      return id ? openChat(id) : say('No side chat here yet');
    },
    async toSource(id, i = 0) {
      const node = tree.nodes[id];
      if (!node || !node.passages.length) return;
      const p = node.passages[i];
      const home = homeOf(p, node);
      if (!self || (home !== self && !RH.isUnder(tree, home, self))) return ask('go', { id, then: 'jump', i });
      if (home !== self) await openChat(home);
      else {
        if (panel.covers() || (view === 'list' && !panes.length)) closePanel(true);
        else if (view === 'list') view = 'chat', draw();
        toBox();
      }
      goBack = id;
      say('Looking for the lines\u2026', { ms: 0 });
      const at = (work) => (home === self ? work({ page, marks }) : within(home, work));
      const status = await at(async (s) => {
        await s.page.waitFor(() => s.page.messages().length, 15000);
        return s.page.goTo(p);
      });
      if (status === null) return;
      if (status === 'found') at((s) => void s.marks.flash(p));
      const total = node.passages.length;
      const which = total > 1 ? 'Place ' + (i + 1) + ' of ' + total + ' you asked about' : 'The lines you asked about';
      const quote = '\u201c' + p.anchor.quote.slice(0, 80) + '\u201d';
      const text = {
        found: which + ' in \u201c' + nameOf(id) + '\u201d',
        missing: which + (total > 1 ? ' was' : ' were') + ' not found. The answer may have changed: ' + quote,
        ambiguous: which + (total > 1 ? ' appears' : ' appear') + ' more than once, so there is no jump: ' + quote,
        stopped: 'Stopped looking, since you scrolled',
      }[status];
      const buttons = [['Back to side chat', () => (cards.hush(), openChat(id)), keys.source]];
      if (total > 1) buttons.unshift(['Next', () => act.toSource(id, (i + 1) % total), '', true]);
      say(text, { buttons, ms: status === 'found' ? 9000 : 0, bad: status === 'missing' || status === 'ambiguous' });
    },
    step(way, keepTab) {
      const list = openChats();
      if (!list.length) return say('No side chat here yet');
      const i = list.findIndex((c) => c.id === active);
      const to = list[(i + way + list.length) % list.length].id;
      if (!panel.isOpen()) return reopen();
      if (to === active && view === 'chat') return;
      openChat(to, { way });
      if (keepTab) panel.focusTab();
    },
    nth(n) {
      const c = chats().find((x) => x.n === String(n));
      if (c) openChat(c.id);
      else say('There is no side chat ' + n);
    },
    toggle() {
      if (panel.isOpen()) return closePanel();
      reopen();
    },
    showList() {
      view = 'list';
      query = '';
      panel.open();
      cards.close(true);
      cards.hush();
      draw();
      panel.focusList();
    },
    toggleList() {
      if (!panel.isOpen() || view !== 'list') return act.showList();
      if (!panes.length) return closePanel();
      view = 'chat';
      draw();
      frames.get(active)?.side?.focus();
    },
    showAll(on) {
      all = on;
      query = '';
      draw();
    },
    search(text) {
      query = text;
      draw();
    },
    async understood(id) {
      if (isUp(id) && view === 'chat') act.hide(id);
      await ask('understood', { id });
      await refresh();
    },
    // Gone from every list at once, with a way back.
    async remove(id) {
      const node = tree.nodes[id];
      if (!node) return;
      const under = [id, ...RH.sideChats(tree, id).map((c) => c.id)];
      for (const x of under) if (frames.get(x)?.side && !tree.nodes[x].url) keepEdits(frames.get(x), true);
      const was = { panes: [...panes], active, open: panel.isOpen(), view, self };
      const gone = busy.get(id);
      const out = await ask('remove', { id });
      if (!out) return;
      cards.hush(); // it may be about the one that is gone
      await refresh();
      panel.refocus();
      const more = under.length - 1;
      cards.undo('Removed \u201c' + RH.chatName(node) + '\u201d' + (more ? ' and ' + more + ' under it' : ''), async () => {
        if (!(await ask('restore', { nodes: out.removed, self: was.self }))) return;
        await refresh();
        if (gone === 'new') busy.set(id, 'new');
        if (self !== was.self) return draw();
        const back = was.panes.filter((x) => tree.nodes[x] && !tree.nodes[x].understood);
        if (was.open && back.length > panes.length) {
          const now = view;
          setPanes(back, { id });
          active = back.includes(was.active) ? was.active : active;
          panes.forEach(wake);
          view = was.view === 'list' ? now : 'chat';
          panel.open('still');
        }
        draw();
        remember();
      });
    },
    undo: () => cards.takeBack(),
    async popOut(id) {
      const f = frames.get(id);
      if (f) putAway(f);
      await ask('pop', { id, screen: screenArea() });
      await refresh();
      if (isUp(id)) showPlace(id);
    },

    // The side chat the focus is in: in its frame, or on the panel around it.
    focused() {
      if (document.activeElement !== host || !panel.isOpen() || view !== 'chat') return null;
      const id = shadow.activeElement?.closest('.pane')?.dataset.id || (panel.el.contains(shadow.activeElement) ? active : null);
      return id && isUp(id) && !popped.has(id) ? id : null;
    },
  };
  // The panel opens chats by id. The question card opens a new one.
  const panelAct = { ...act, open: openChat };
  let asking = { passages: [], there: null };
  let partly = null; // { id, n }: a question that took only n messages of the chat along

  // What is stored of a passage: not its whole section and answer.
  const slim = ({ anchor, role, text, path, scroll, in: home }) => ({ anchor, role, text, path, scroll, in: home || null });
  // All side chats of the conversation on screen, also when that is itself a side chat.
  const family = () => (self ? RH.sideChats(tree, RH.rootOf(tree, self)).filter((c) => !c.understood) : []);

  // Where all of these were picked, else `other`.
  const homeOfAll = (passages, other) => (passages.length && passages.every((p) => homeOf(p) === homeOf(passages[0])) ? homeOf(passages[0]) : other);
  // Is there a side chat to add something from chat `from` to?
  const canAdd = (from) => family().some((c) => c.id !== from);

  // Is the page in that frame still side chat `id`? For meant() in page.js.
  const isStill = (id, side) => () => {
    const node = tree.nodes[id];
    return !!node && frames.get(id)?.side === side && RH.chatId(RH.chatKey(side.url(), RH.CHAT_PATH)) === RH.chatId(RH.chatKey(node.url || '', RH.CHAT_PATH));
  };
  // What is selected in a side chat's own window, and, with `whole`, its newest answer. Null if not there.
  async function peek(id, whole) {
    const got = await ask('peek', { id, whole });
    if (got && !got.there) say('The window of \u201c' + nameOf(id) + '\u201d shows something else now', { buttons: [['Go to window', () => ask('pop', { id, screen: screenArea() })]] });
    return got && got.there ? got : null;
  }
  // Its newest answer could not be read, because its page does not draw while nobody can see it.
  const outOfSight = (id) => say('The newest answer in \u201c' + nameOf(id) + '\u201d is out of sight: open it, then try again', {
    ms: 0, buttons: [popped.has(id) ? ['Go to window', () => (cards.hush(), ask('pop', { id, screen: screenArea() }))] : ['Open it', () => (cards.hush(), openChat(id))]],
  });

  // Puts text in the box of side chat `id`, wherever it is. again: for when the person is typing there now.
  // Returns true once it is there.
  async function put(id, text, passages, what, again, aim = aimNow()) {
    const name = '\u201c' + nameOf(id) + '\u201d';
    if (id !== self && popped.has(id)) return relay(id, { op: 'fill', text, what, passages }, text); // that window stores it
    let ok;
    if (id === self) ok = await tellFilled(await page.fill(text, { since: aim.since, meant: () => onAim(aim) }), text, what, { name, again });
    else {
      await openChat(id);
      let clean = false;
      const how = await within(id, (s) => {
        const f = frames.get(id);
        clean = f.clean;
        f.clean = false; // this change is ours, not an edit
        return s.page.fill(text, { since: aim.since, meant: isStill(id, s), after: () => elsewhere(f, aim.since) && giveBack() });
      });
      if (how === null) return lost(name + ' was closed, so nothing was added', text);
      ok = await tellFilled(how, text, what, { name, again });
      const f = frames.get(id);
      if (f && f.side && clean) Object.assign(f, { clean, seed: f.side.page.unsent() });
    }
    if (ok) await ask('added', { id, passages, text });
    return ok;
  }
  const deliver = (id, passages) => once('deliver ' + id, async () => {
    const from = chatKey();
    const text = RH.buildAddition(passages, page.chatTitle());
    let ok;
    if (id !== self && !popped.has(id) && !RH.isUnder(tree, id, self)) {
      // We are in a window of its own, and that chat lives in the main tab's panel.
      ok = await relay(RH.rootOf(tree, id), { op: 'deliver', id, passages }, text);
    } else ok = await put(id, text, passages.map(slim).map((p) => ({ ...p, in: p.in || self })), RH.many(passages.length, 'passage') + ' added to \u201c' + nameOf(id) + '\u201d', () => deliver(id, passages));
    if (ok) usedTray(from);
    return ok;
  });
  // The newest answer of side chat `id`, wherever that chat is scrolled to. It may still be loading.
  async function newest(there, id) {
    for (let i = 0; ; i++) {
      const now = await there.latest();
      if (now.answer || now.unseen || i > 9 || !tree.nodes[id]?.url) return now;
      await page.sleep(400);
    }
  }
  async function bringIn(to, id, what) {
    const { question, passages } = tree.nodes[id];
    const subject = nameOf(id);
    const aim = aimNow();
    let answer = null;
    if (what === 'answer') {
      say('Reading \u201c' + nameOf(id) + '\u201d\u2026', { ms: 0 });
      const got = id === self ? await page.latest() : popped.has(id) ? await peek(id, true) : RH.isUnder(tree, id, self)
        ? await within(id, async (s) => {
          await s.page.waitFor(() => s.page.messages().length && !s.page.answering(), tree.nodes[id].url ? 20000 : 500);
          return newest(s.page, id);
        }) : null;
      if (got && got.unseen) return outOfSight(id);
      if (!got && popped.has(id)) return; // said already
      answer = got && got.answer;
      if (!answer) return say('No answer to read in \u201c' + nameOf(id) + '\u201d yet', { bad: true });
    }
    const text = RH.buildLink({ subject, question, passages, answer });
    const go = (a) => put(to, text, answer ? [] : passages, '\u201c' + nameOf(id) + '\u201d added', () => go(aimNow()), a);
    await go(aim);
  }
  // A takeaway from side chat `from` goes into the message box of the main chat: the one the person was in
  // when they asked for it, also when they asked in a side chat's own window. done(): it is there. Returns
  // true then.
  async function putBack(text, from, aim, done = () => {}) {
    const root = RH.rootOf(tree, aim.self);
    if (aim.self && root !== aim.self) {
      const there = await relay(root, { op: 'fill', text, from }, text);
      if (there) done();
      return there;
    }
    await settle();
    if (!onAim(aim)) return lost(MOVED, text);
    // They may have gone to a side chat by now, to type there. It stays open, and the keys stay there.
    const busyThere = () => elsewhere(null, aim.since) || (lastFocus?.localName === 'iframe' && sideFocusAt > aim.since);
    if (panel.covers() && !busyThere()) closePanel(true);
    const how = await page.fill(text, { since: aim.since, meant: () => onAim(aim), after: () => (busyThere() ? giveBack() : (lastFocus = page.messageBox())) });
    const back = tree.nodes[from] ? [['Back to side chat', () => (cards.hush(), openChat(from)), keys.source]] : [];
    const ok = await tellFilled(how, text, 'Added to the main chat\u2019s message box', { buttons: back, name: 'the main chat', again: () => once('again', () => putBack(text, from, { self: aim.self, since: Date.now() }, done)) });
    if (ok) done();
    if (ok && tree.nodes[from]) goBack = from;
    return ok;
  }

  // Says what became of a text. name: where it should go. again: puts it there after all, once they have
  // stopped typing. Returns true if it is there.
  async function tellFilled(how, text, what, { buttons = [], name = 'that chat', again, where: box = '' } = {}) {
    if (how === null) return false;
    if (['filled', 'after-draft', 'there'].includes(how)) {
      const where = how === 'after-draft' ? ' below the text already there' : how === 'there' ? ' already' : '';
      say(what + where + ': check it, then press Send' + box, { ms: 7000, buttons });
      return true;
    }
    if (how === 'moved') return lost(name.startsWith('\u201c') ? name + ' shows another chat now, so nothing was added' : MOVED, text);
    if (how === 'typing') {
      say('Ready for ' + name + '. It waits, since you are typing', { ms: 0, buttons: [...(again ? [['Add it below', () => again()]] : []), copyButton(text)] });
      return false;
    }
    if (await page.copy(text)) say('Message box not found. The text is copied: paste it in, then press Send', { ms: 0, bad: true, buttons: [copyButton(text)] });
    else say('Message box not found, and copying needs a click', { ms: 0, bad: true, buttons: [copyButton(text)] });
    return false;
  }
  // fell: the project it should have started in.
  const filled = (how, seed, id, fell) => {
    const box = id === self ? '' : ' in the side chat'; // this message stands above another message box
    const part = partly && partly.id === id ? ' with ' + RH.many(partly.n, 'message') + ' of the chat, not all of it' : '';
    if (part) partly = null;
    if (fell && (how === 'filled' || how === 'after-draft')) {
      say(cap(RH.projectLabel(fell)) + ' could not be opened, so \u201c' + nameOf(id) + '\u201d is a normal chat' + part + ': check it, then press Send' + box, { ms: 12000, buttons: [['Check the project', () => cards.showProject('more')]] });
      return true;
    }
    return tellFilled(how, seed, (tree.nodes[id]?.subject ? 'Question about ' + tree.nodes[id].subject : 'Your question') + ' added' + part, { where: box });
  };

  // --- the project new side chats start in ------------------------------------------------------
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function setProject(next) {
    project = next;
    projectTip = true;
    chrome.storage.local.set({ project, projectTip });
    draw();
  }
  function useProject(id, name, on = true) {
    if (!alive()) return;
    setProject({ id, name: name || '', on });
    say(on ? 'New side chats start in ' + RH.projectLabel(project) : 'New side chats start as normal chats', { buttons: on ? [] : [['Undo', () => useProject(id, name)]] });
  }
  // Its name, once its own page tells it. A pasted link does not.
  function nameProject(id, there) {
    const name = RH.projectName(there.rawTitle(), RH.TITLE_SUFFIX);
    if (chrome.runtime?.id && name && project && project.id === id && project.name !== name) setProject({ ...project, name });
  }
  // The project whose own page this tab shows, or null.
  function projectHere() {
    const id = RH.projectId(location.href);
    return id && RH.onProject(location.href, id) ? { id, name: RH.projectName(page.rawTitle(), RH.TITLE_SUFFIX) } : null;
  }
  // Offered on a project's page while none is in use, until it is waved away once.
  let offering = false; // the offer is on show
  async function offerProject() {
    const here = projectHere();
    if (!here || self || few) return;
    if (project && project.id === here.id) return nameProject(here.id, page);
    if ((project && project.on) || projectTip === 'no') return;
    await page.waitFor(() => page.messageBox() || !projectHere(), 6000); // its title is there by then
    if (projectHere()?.id !== here.id || (project && project.on)) return;
    offering = true;
    say('Keep new side chats together in this project?', { ms: 0, buttons: [['Use this project', () => useProject(here.id, projectHere()?.name)]], closed() {
      if (!alive()) return;
      projectTip = 'no';
      chrome.storage.local.set({ projectTip });
    } });
  }

  // --- side chats in Claude's own list ----------------------------------------------------------
  // The person moves or renames them there; we fill in the name.
  const mainName = (id) => {
    const top = RH.rootOf(tree, id);
    return (top === self && RH.projectName(page.rawTitle(), RH.TITLE_SUFFIX)) || (tree.nodes[top] ? nameOf(top) : '');
  };
  const listName = (id) => RH.listName(mainName(id), nameOf(id));
  // What stands under a side chat in the list, see tagList in page.js.
  let lines = { tree: null, main: '', of: new Map() };
  function lineFor(chat) {
    const main = page.rawTitle();
    if (lines.tree !== tree || lines.main !== main) {
      const of = new Map();
      for (const n of Object.values(tree.nodes)) if (n.parent && n.url) of.set(RH.chatId(RH.chatKey(n.url, RH.CHAT_PATH)), RH.shortMain(mainName(n.id)));
      lines = { tree, main, of };
    }
    return lines.of.get(chat) || null;
  }
  // The better name for the chat that is called `name` in the list, or null. Several with one name: the one
  // whose link is next to the field.
  function betterName(name, field) {
    if (!name || !chrome.runtime?.id) return null;
    let hits = Object.values(tree.nodes).filter((n) => n.parent && n.url && n.title === name);
    for (let el = field, i = 0; hits.length > 1 && el && i < 6; el = el.parentElement, i++) {
      const near = hits.filter((n) => el.querySelector('a[href*="' + CSS.escape(RH.chatId(RH.chatKey(n.url, RH.CHAT_PATH))) + '"]'));
      if (near.length) hits = near;
    }
    const better = hits.length === 1 && listName(hits[0].id);
    return better && better !== name ? better : null;
  }
  page.onRename(betterName);
  // What claude.ai calls it now.
  function noteTitle(id, there) {
    const node = tree.nodes[id];
    const title = there.rawTitle().replace(RH.TITLE_SUFFIX, '').trim();
    if (!node || !node.url || !RH.projectName(title) || node.title === title) return;
    tree = RH.editNode(tree, id, { title });
    ask('note', { id, title });
  }

  // --- parts ------------------------------------------------------------------------------------
  const marks = RH.makeMarks(shadow, (id, from) => act.toggleChat(id, from), (on) => act.textMenu(on), () => textAt === null && textMenu.close());
  const over = RH.h('div', { class: 'on-text' });
  shadow.append(over);
  over.addEventListener('mousedown', (e) => e.preventDefault()); // the keys stay where they are
  const textMenu = RH.makeMenu(over, () => cards.placeNotes());
  let textAt = null; // the side chat whose text it is on, null for this page
  addEventListener('resize', () => textMenu.close());
  const panel = RH.makePanel(shadow, panelAct);
  const cards = RH.makeCards(shadow, act);
  const pill = RH.makePill(shadow, () => chrome.runtime?.id && !cards.name() && { keys, few, more: canAdd(self), back: !!(self && tree.nodes[self]?.parent) }, (what) => act[what](null));

  // --- arriving at a chat -----------------------------------------------------------------------
  let path = null;
  let key = null;
  let byHand = false; // the person has clicked or typed in this page
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, (e) => e.isTrusted && (byHand = true), true);
  async function arrive() {
    const first = path === null;
    const oldKey = key;
    const oldSelf = self;
    path = location.pathname;
    key = chatKey();
    const here = path;
    landed = null;
    if (!first) remember();
    if (offering) cards.hush();
    offering = false;
    if (key) {
      const stored = (await chrome.storage.local.get('tray:' + key))['tray:' + key];
      if (stored) tray = stored;
      else if (tray.length && !oldKey) setTray(tray); // a new chat just got its address
      else tray = [];
    } else if (oldKey) tray = [];

    const out = await ask('hello');
    if (!out || here !== location.pathname) return;
    if (out.self !== oldSelf) {
      goBack = null;
      active = null;
      setPanes([], { still: true });
      cards.close(true);
    }
    const back = out.self !== oldSelf && !out.todo && (out.panel || seen.get(out.self));
    if (out.self !== oldSelf && view === 'chat' && panel.isOpen() && !(back && back.open)) shut(true);
    take(out, back && back.open);
    landed = here;
    landedAt = Date.now();
    if (back && back.open) restore(back.panes || [back.id], back.id);

    if (out.fill) {
      const { seed, plain } = out.fill;
      const id = self;
      const on = project && project.on;
      // Where a new chat starts. Elsewhere, e.g. at /recents, the question has no business.
      const starts = () => location.pathname === new URL(RH.NEW_CHAT_URL).pathname || (on && !plain && RH.onProject(location.href, project.id));
      // A side chat in a window of its own, just opened, in the project if that opens.
      if (first && on && !plain && location.pathname !== '/new' && (starts() || history.length === 1)) {
        const opens = await projectOpens(page, () => location.href, project.id);
        if (self !== id || chatKey() || (!opens && here !== location.pathname && byHand)) return; // sent, or they went elsewhere
        if (!opens) {
          await ask('note', { id, plain: true });
          return location.replace(RH.NEW_CHAT_URL);
        }
      }
      if (first || starts()) {
        page.fill(seed, { once: true, stale: RH.strays(tree, id), meant: () => self === id && !chatKey() && here === location.pathname })
          .then((how) => how !== 'moved' && filled(how, seed, id, plain && on && project));
      }
    }
    else if (!key && !self) sweep().then(offerProject); // one message at a time
    if (out.check) {
      const ok = await holds(page, out.check);
      if (here !== location.pathname) return;
      await ask('link', { id: self, ok });
      if (!ok) say('This chat does not hold the question, so it is not on the map');
    }
    if (out.todo) {
      await page.waitFor(() => page.messages().length, 15000);
      await page.sleep(400);
      run(out.todo);
    }
  }
  const run = ({ id, then, i }) => (then === 'jump' ? act.toSource(id, i) : openChat(id));

  // Your next new chat should not start with a side question that was never sent.
  async function sweep() {
    const here = location.pathname;
    const texts = RH.strays(tree, null);
    if (!texts.length) return;
    const took = await page.waitFor(() => here !== location.pathname || page.takeOut(texts), 3000);
    if (took === true && here === location.pathname) say('Took an unsent side question out of this box');
  }

  // --- events -----------------------------------------------------------------------------------

  // at: the side chat the key was pressed in, or null. Returns true when it is one of our hotkeys.
  function press(name, at, repeat) {
    const hit = RH.actionFor(name, keys);
    if (!hit) return false;
    pill.hide();
    textMenu.close();
    if (repeat && !['next', 'prev'].includes(hit.id)) return true;
    if (!alive()) return true;
    // In its own window a side chat has its own text first: what is selected there goes back.
    const own = !at && tree.nodes[self]?.parent && !page.selected().error;
    at = at || act.focused();
    ({
      add: () => act.add(at), ask: () => act.ask(at), into: () => act.into(at), back: () => act.back(own ? null : at || (panel.isOpen() && view === 'chat' && active) || null), link: () => act.link(at),
      source: () => act.source(at), next: () => act.step(1), prev: () => act.step(-1), nth: () => act.nth(hit.n), map: act.toggleList, panel: act.toggle,
    })[hit.id]();
    return true;
  }

  // A key pressed on the page or in a side chat while the menu on its text is open: the arrows go into the menu, Esc
  // closes it, and any other key is for the page, so the menu goes. Esc also closes our card. True when it was used.
  function textKey(name) {
    if (!textMenu.now()) return name === 'Escape' && !!cards.name() && (cards.close(), true);
    if (!/^(Arrow(Up|Down)|Escape)$/.test(name)) return textMenu.close(), false;
    window.focus();
    return textMenu.key({ key: name, composedPath: () => [null] });
  }

  // On window, at document_start, so this runs before the page's own shortcuts.
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    const inside = e.composedPath().includes(host);
    const recording = inside && cards.name() === 'keys';
    if (!recording && press(RH.keyName(e), null, e.repeat)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if (inside) {
      e.stopImmediatePropagation(); // typing in our parts must not reach the page
      if ([cards.dock, cards.notes].some((x) => e.composedPath().includes(x))) cards.key(e);
      else if (e.composedPath().includes(over)) textMenu.key(e) && e.preventDefault();
      else if (e.composedPath().includes(panel.el)) panel.key(e);
    } else if (textKey(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  for (const type of ['keypress', 'keyup']) {
    addEventListener(type, (e) => e.composedPath().includes(host) && e.stopImmediatePropagation(), true);
  }
  for (const type of ['input', 'beforeinput', 'paste', 'copy', 'cut', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'focusin', 'focusout']) {
    host.addEventListener(type, (e) => e.stopPropagation());
  }

  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m.op === 'where') return void reply({ url: location.href, self });
    if (m.op === 'peek') {
      const selected = page.selected().all; // before anything scrolls
      if (selected && !m.whole) return void reply({ selected });
      (m.whole ? page.latest() : Promise.resolve({})).then((l) => reply({ ...l, busy: page.answering() }), () => reply({}));
      return true; // the reply comes later
    }
    if (m.op === 'are-you') {
      settle().then(() => reply({ yes: settled() && self === m.id }));
      return true;
    }
    if (m.op === 'fill' || m.op === 'deliver') {
      handed(m).then((ok) => reply({ ok: ok === true }), () => reply({ ok: false }));
      return true;
    }
    if (m.op === 'todo') run(m.todo);
    if (m.op === 'toggle-map') act.toggleList();
    reply({});
  });
  // Text from another tab, for chat m.to. The person may have left that chat since it was sent on its way.
  async function handed(m) {
    const aim = { self: m.to, since: Date.now() };
    if (m.op === 'deliver') return onAim(aim) ? deliver(m.id, m.passages) : lost(MOVED, RH.buildAddition(m.passages, ''));
    if (m.from) return putBack(m.text, m.from, aim);
    const go = async (a) => {
      const ok = await tellFilled(await page.fill(m.text, { since: a.since, single: m.single, meant: () => onAim(a) }), m.text, m.what, { name: 'this chat', again: () => go({ ...a, since: Date.now() }) });
      if (ok && m.passages) await ask('added', { id: m.to, passages: m.passages, text: m.text });
      return ok;
    };
    return go(aim);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.keys) keys = RH.mergeKeys(changes.keys.newValue);
    if (changes.projectTip) projectTip = changes.projectTip.newValue;
    if (changes.buttons) {
      few = changes.buttons.newValue === 'few';
      draw();
    }
    if (changes.project) {
      project = changes.project.newValue || null;
      draw();
    }
    if (changes.rev) {
      refresh();
      // A chat may only now be on the map.
      meter.stir();
      for (const f of frames.values()) if (f.side) f.side.meter.stir();
    } else if (changes.keys) draw();
  });

  // The page redraws answers while writing them and while scrolling: put the highlights back, and
  // notice when it moves to another chat without a page load.
  let due = 0;
  function changed() {
    if (due) return;
    due = setTimeout(() => {
      due = 0;
      if (!chrome.runtime?.id) return watcher.disconnect();
      if (!host.isConnected) document.documentElement.append(host);
      host.classList.toggle('dark', page.isDark());
      if (location.pathname !== path) arrive();
      else if (self && landed === path && key && Date.now() - landedAt > 1500) noteTitle(self, page); // its title may come a moment after it
      marks.refresh();
      page.tagList(lineFor);
      panel.check();
      if (panel.isOpen() && view === 'chat') panes.forEach((id) => showPlace(id));
      cards.place();
      meter.stir();
      page.note();
    }, 250);
  }
  const watcher = new MutationObserver(changed);

  async function start() {
    const got = await chrome.storage.local.get(['keys', 'boxWidth', 'boxSizes', 'stacked', 'project', 'projectTip', 'buttons', 'tree']);
    // Whoever had side chats before this choice existed keeps every button. A new user starts with few.
    if (!got.buttons) {
      got.buttons = Object.values(got.tree?.nodes || {}).some((n) => n.parent) ? 'all' : 'few';
      chrome.storage.local.set({ buttons: got.buttons });
    }
    few = got.buttons === 'few';
    project = got.project || null;
    projectTip = got.projectTip || false;
    keys = RH.mergeKeys(got.keys);
    document.documentElement.append(host);
    host.classList.toggle('dark', page.isDark());
    if (got.boxWidth) panel.setColumn(got.boxWidth);
    if (got.boxSizes) panel.setSizes(got.boxSizes);
    if (got.stacked) panel.setStacked(true);
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
    watcher.observe(document.documentElement, { attributes: true });
    if (globalThis.navigation) navigation.addEventListener('currententrychange', changed);
    // Back in this tab: the answer in the side chat in use is looked at now.
    document.addEventListener('visibilitychange', () => setTimeout(() => active && inUse(active) && seenAnswer(active), 2500));
    await arrive();
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
