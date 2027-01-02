// Owns the map, and knows which tab shows which chat. Talks only to our own content script: no
// requests to claude.ai. Side chats in the panel are run by main.js; this file only stores them.
importScripts('selectors.js', 'lib/usage.js', 'lib/tree.js', 'lib/project.js', 'lib/place.js', 'lib/savings.js');
const RH = globalThis.RH;

// tree lives in storage.local. The rest lives in storage.session, which Chrome empties when it quits,
// so tab numbers from an earlier run can never be mistaken for current ones.
//   tabs:   { nodeId: { tab, window, popped } }   popped: we opened it as a window of its own
//   todo:   { tabId: { id, then, i } }            what to do once that tab has loaded: open or jump
//   panels: { tabId: { self, id, open, panes } }  the panel, so that a reload brings it back
async function load() {
  const [{ tree }, { tabs, todo, panels }] = await Promise.all([
    chrome.storage.local.get('tree'),
    chrome.storage.session.get(['tabs', 'todo', 'panels']),
  ]);
  return { tree: RH.mergeTwins(RH.migrateTree(tree), RH.CHAT_PATH), tabs: tabs || {}, todo: todo || {}, panels: panels || {} };
}

// `rev` changes on every save, so content scripts hear about changes to open windows too.
async function save(s) {
  await chrome.storage.session.set({ tabs: s.tabs, todo: s.todo, panels: s.panels });
  await chrome.storage.local.set({ tree: s.tree, rev: Date.now() + Math.random() });
}

// One operation at a time: two windows reporting in together must not overwrite each other.
let queue = Promise.resolve();
function exclusive(work) {
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
}

const keyOf = (url) => RH.chatKey(url || '', RH.CHAT_PATH);
const addressOf = (url) => keyOf(url) && RH.CHAT_ORIGIN + keyOf(url);
const nodeOfTab = (s, tab) => Object.keys(s.tabs).find((id) => s.tabs[id].tab === tab && s.tree.nodes[id]) || null;
const tell = (tab, m) => chrome.tabs.sendMessage(tab, m, { frameId: 0 });

function bind(s, id, tab, popped) {
  let was = false;
  for (const other in s.tabs) {
    if (s.tabs[other].tab !== tab.id) continue;
    was = was || !!s.tabs[other].popped;
    delete s.tabs[other];
  }
  if (id) s.tabs[id] = { tab: tab.id, window: tab.windowId, popped: popped || was };
}

// Which node does this tab show, given its address?
function identify(s, tab, url) {
  const saved = RH.nodeByKey(s.tree, keyOf(url), RH.CHAT_PATH);
  if (saved) return saved.id;
  const id = nodeOfTab(s, tab.id);
  return id && !s.tree.nodes[id].url ? id : null;
}

// Tabs that closed while the service worker was asleep.
async function dropClosedTabs(s) {
  for (const id in s.tabs) {
    try {
      s.tabs[id].window = (await chrome.tabs.get(s.tabs[id].tab)).windowId;
    } catch {
      delete s.tabs[id];
    }
  }
}

// Is the node's tab still on that chat? It may have been taken elsewhere.
async function showing(s, id) {
  const at = s.tabs[id];
  if (!at) return false;
  let tab;
  try {
    tab = await chrome.tabs.get(at.tab);
  } catch {
    return false;
  }
  if (tab.discarded || tab.status === 'loading') return true;
  try {
    const { url } = await tell(at.tab, { op: 'where' });
    const want = RH.chatId(keyOf(s.tree.nodes[id].url));
    return !want || RH.chatId(keyOf(url)) === want;
  } catch {
    return false;
  }
}

// Does that tab show chat `id`? It answers only once it knows, so a tab on its way to another chat is not
// taken for the old one.
async function isThere(tab, id) {
  for (const end = Date.now() + 6000; ; await new Promise((r) => setTimeout(r, 300))) {
    try {
      return !!(await tell(tab, { op: 'are-you', id })).yes;
    } catch {
      if (Date.now() > end) return false; // still loading, or gone
    }
  }
}

async function bringForward(at) {
  await chrome.tabs.update(at.tab, { active: true });
  const { state } = await chrome.windows.get(at.window);
  await chrome.windows.update(at.window, state === 'minimized' ? { focused: true, state: 'normal' } : { focused: true });
}

async function newWindow(s, url, fromTab, screen) {
  const from = await chrome.windows.get(fromTab.windowId);
  const spot = screen ? RH.placeWindow(from, screen, Object.values(s.tabs).filter((t) => t.popped).length) : {};
  const make = (where) => chrome.windows.create({ url, type: 'popup', focused: true, ...where });
  let win;
  try {
    win = await make(spot);
  } catch {
    win = await make({ width: 560, height: 800 }); // Chrome refused the position
  }
  return { id: win.tabs[0].id, windowId: win.id };
}

const ops = {
  // A page loaded, or moved to another address.
  async hello(s, m, sender) {
    const id = identify(s, sender.tab, m.url);
    bind(s, id, sender.tab);
    const node = id && s.tree.nodes[id];
    const out = {};
    if (node && !node.url && keyOf(m.url)) {
      // An ordinary chat got its address. A side chat is linked only once its page shows our text.
      if (!node.parent) s.tree = RH.editNode(s.tree, id, { url: addressOf(m.url) });
      else out.check = node.seed;
    } else if (node && node.parent && !node.url && node.seed) {
      out.fill = { seed: node.seed, subject: node.subject, plain: node.plain };
    }
    const tab = sender.tab.id;
    if (s.todo[tab]) {
      out.todo = s.todo[tab];
      delete s.todo[tab];
    }
    if (id && s.panels[tab] && s.panels[tab].self === id) out.panel = s.panels[tab];
    return { ...out, ...view(s, id) };
  },

  async view(s, m, sender) {
    await dropClosedTabs(s);
    return view(s, identify(s, sender.tab, m.url));
  },

  // A new side chat. parent: the chat its passages came from, null for the page that asks.
  async open(s, m, sender) {
    let parent = m.parent || identify(s, sender.tab, m.url);
    if (!parent) {
      const made = RH.addNode(s.tree, { subject: m.title, url: addressOf(m.url), at: Date.now() });
      s.tree = made.tree;
      parent = made.id;
      bind(s, parent, sender.tab);
    }
    const { subject, question, mode, seed, mainModel } = m;
    const passages = m.passages.map((p) => ({ ...p, in: p.in || parent }));
    const at = Date.now();
    const made = RH.addNode(s.tree, { parent, subject, question, mode, passages, seed, at, usage: RH.newUsage({ at, mode, seed, mainModel }) });
    s.tree = made.tree;
    return { id: made.id };
  },

  // The side chat was sent, and its page shows our text (ok), or it is something else.
  async link(s, m, sender) {
    const url = addressOf(m.url);
    if (m.ok && url) s.tree = RH.editNode(s.tree, m.id, { url, seed: undefined });
    else if (!m.framed) bind(s, null, sender.tab);
  },

  // Small facts: { model } | { seed } | { understood } | { plain } | { sum } | { title }, null to drop one.
  // { quiet, on }: its passages with these numbers are no longer shown in the text, or are again.
  async note(s, m) {
    const node = s.tree.nodes[m.id];
    if (!node) return;
    if (m.model) s.tree = RH.editNode(s.tree, m.id, { usage: RH.withModel(node.usage || RH.newUsage({ at: node.at, mode: node.mode }), m.model) });
    for (const f of ['seed', 'understood', 'plain', 'sum', 'title']) if (f in m) s.tree = RH.editNode(s.tree, m.id, { [f]: m[f] === null ? undefined : m[f] });
    if (m.quiet) s.tree = RH.editNode(s.tree, m.id, { passages: node.passages.map((p, i) => (m.quiet.includes(i) ? { ...p, quiet: m.on || undefined } : p)) });
  },

  // Passages or a link went into a side chat's message box. text: what was put there.
  async added(s, m) {
    const node = s.tree.nodes[m.id];
    if (!node) return;
    const same = (p) => (q) => q.in === p.in && q.anchor.quote === p.anchor.quote;
    const more = m.passages.filter((p) => !node.passages.some(same(p)));
    s.tree = RH.editNode(s.tree, m.id, {
      // One whose line was cleared from the text shows again.
      passages: [...node.passages.map((q) => (q.quiet && m.passages.some((p) => same(p)(q)) ? { ...q, quiet: undefined } : q)), ...more],
      usage: RH.withAdded(node.usage || RH.newUsage({ at: node.at, mode: node.mode }), m.text),
      ...(node.url ? {} : { seed: (node.seed || '') + '\n\n' + m.text }),
    });
  },

  // A window of its own for a side chat, or the one it already has.
  async pop(s, m, sender) {
    if (s.tabs[m.id] && s.tabs[m.id].popped && (await showing(s, m.id))) return bringForward(s.tabs[m.id]);
    const node = s.tree.nodes[m.id];
    if (!node.url && !node.seed) throw new Error('That chat was never saved, so it cannot be opened again');
    s.tree = RH.editNode(s.tree, m.id, { understood: false });
    const { project } = await chrome.storage.local.get('project');
    bind(s, m.id, await newWindow(s, node.url || RH.startUrl(project, node, RH.NEW_CHAT_URL), sender.tab, m.screen), true);
  },

  // Back into the panel: close its window.
  async dock(s, m) {
    const at = s.tabs[m.id];
    delete s.tabs[m.id];
    if (at && at.popped) await chrome.tabs.remove(at.tab).catch(() => {});
  },

  // To the conversation a side chat belongs to, then open it there or jump to its source.
  // id alone, with no `then`, just goes to that conversation.
  async go(s, m, sender) {
    const top = RH.rootOf(s.tree, m.id);
    const todo = m.then ? { id: m.id, then: m.then, i: m.i || 0 } : null;
    if (await showing(s, top)) {
      await bringForward(s.tabs[top]);
      if (!todo) return;
      try {
        await tell(s.tabs[top].tab, { op: 'todo', todo });
      } catch {
        s.todo[s.tabs[top].tab] = todo; // still loading: it asks for this when it says hello
      }
      return;
    }
    const { url } = s.tree.nodes[top];
    if (!url) throw new Error('That conversation was never saved, so it cannot be opened again');
    if (todo) s.todo[sender.tab.id] = todo;
    // A popped-out window stays what it is. Anything else turns into that conversation.
    const own = nodeOfTab(s, sender.tab.id);
    if (own && s.tabs[own].popped) {
      delete s.todo[sender.tab.id];
      const tab = await chrome.tabs.create({ url, active: true, windowId: await normalWindow() });
      if (todo) s.todo[tab.id] = todo;
      await chrome.windows.update(tab.windowId, { focused: true });
    } else await chrome.tabs.update(sender.tab.id, { url });
  },

  // Hands a message to the tab that shows chat `to`, and brings it forward. { there: false } if none does.
  // `after` runs when this operation is over: that tab may have to say hello first, which waits in the queue.
  async relay(s, m) {
    const at = s.tabs[m.to];
    if (!at) return { there: false };
    return { after: async () => {
      if (!(await isThere(at.tab, m.to))) return { there: false };
      await bringForward(at).catch(() => {});
      return { there: true, done: (await tell(at.tab, { ...m.message, to: m.to })).ok };
    } };
  },

  // What is selected in a side chat's own window, and its newest answer.
  async peek(s, m) {
    const at = s.tabs[m.id];
    if (!at) return { there: false };
    return { after: async () => ((await isThere(at.tab, m.id)) ? { there: true, ...(await tell(at.tab, { op: 'peek', whole: !!m.whole })) } : { there: false }) };
  },

  // Sizes of the turns in a chat, for the savings estimate. Kept apart from the map: a side chat that is
  // removed still saved what it saved.
  async measure(s, m) {
    const node = RH.nodeByKey(s.tree, keyOf(m.url), RH.CHAT_PATH);
    if (!node) return { known: false };
    const { meter } = await chrome.storage.local.get('meter');
    const root = s.tree.nodes[RH.rootOf(s.tree, node.id)];
    await chrome.storage.local.set({ meter: RH.record(meter || RH.emptyMeter(), { node, root, seen: m }) });
    return { known: true };
  },

  async panel(s, m, sender) {
    s.panels[sender.tab.id] = { self: m.self, id: m.id, open: m.open, panes: m.panes };
  },

  async understood(s, m) {
    const node = s.tree.nodes[m.id];
    if (!node || !node.parent) return;
    s.tree = RH.editNode(s.tree, m.id, { understood: true });
    const at = s.tabs[m.id];
    if (!at || !at.popped) return;
    delete s.tabs[m.id];
    await chrome.tabs.remove(at.tab).catch(() => {});
    const top = s.tabs[RH.rootOf(s.tree, m.id)];
    if (top) await bringForward(top).catch(() => {});
  },

  // Gone from every list and every tab at once. Returns what was taken away, for Undo.
  async remove(s, m) {
    const before = s.tree.nodes;
    s.tree = RH.removeNode(s.tree, m.id);
    for (const id in s.tabs) {
      if (s.tree.nodes[id]) continue;
      if (s.tabs[id].popped) chrome.tabs.remove(s.tabs[id].tab).catch(() => {});
      delete s.tabs[id];
    }
    return { removed: Object.values(before).filter((n) => !s.tree.nodes[n.id]) };
  },
  async restore(s, m, sender) {
    s.tree = RH.restoreNodes(s.tree, m.nodes);
    const own = m.self && s.tree.nodes[m.self];
    if (own && !own.url) bind(s, m.self, sender.tab); // only its tab tells which chat it is
  },
};

const view = (s, self) => ({ tree: s.tree, self, popped: Object.keys(s.tabs).filter((id) => s.tabs[id].popped && s.tree.nodes[id]) });

async function normalWindow() {
  const all = await chrome.windows.getAll({ windowTypes: ['normal'] });
  return (all.find((w) => w.focused) || all[0] || (await chrome.windows.create({}))).id;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!Object.hasOwn(ops, m.op) || !sender.tab || sender.frameId !== 0) return false;
  exclusive(async () => {
    const s = await load();
    const parts = () => [JSON.stringify([s.tree, s.tabs]), JSON.stringify([s.todo, s.panels])];
    const before = parts();
    const out = await ops[m.op](s, m, sender);
    const now = parts();
    if (now[0] !== before[0]) await save(s);
    else if (now[1] !== before[1]) await chrome.storage.session.set({ todo: s.todo, panels: s.panels });
    return out || {};
  }).then((out) => (out.after ? out.after() : out)).then(
    (out) => reply({ ok: true, ...out }),
    (e) => reply({ ok: false, error: e.message })
  );
  return true; // the reply comes later
});

chrome.tabs.onRemoved.addListener((tab) =>
  exclusive(async () => {
    const s = await load();
    const id = Object.keys(s.tabs).find((x) => s.tabs[x].tab === tab);
    if (!id && !s.todo[tab] && !s.panels[tab]) return;
    if (id) delete s.tabs[id];
    delete s.todo[tab];
    delete s.panels[tab];
    await save(s);
  })
);

// Data from version 0.1 is brought up to date once, so other readers of `tree` see one shape.
chrome.runtime.onInstalled.addListener(() =>
  exclusive(async () => {
    const { tree } = await chrome.storage.local.get('tree');
    if (tree && tree.v < 2) await chrome.storage.local.set({ tree: RH.migrateTree(tree), rev: Date.now() });
  })
);

