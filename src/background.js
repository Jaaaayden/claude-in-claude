// Owns the map and the windows. Talks only to our own content script: no requests to claude.ai.
importScripts('selectors.js', 'lib/tree.js', 'lib/place.js');
const RH = globalThis.RH;

// tree lives in storage.local. Which tab shows which node lives in storage.session, which Chrome
// empties when it quits, so tab numbers from an earlier run can never be mistaken for current ones.
//   tabs: { nodeId: { tab, window } }    jumps: { tabId: nodeId }
async function load() {
  const [{ tree }, { tabs, jumps }] = await Promise.all([
    chrome.storage.local.get('tree'),
    chrome.storage.session.get(['tabs', 'jumps']),
  ]);
  return { tree: tree || RH.emptyTree(), tabs: tabs || {}, jumps: jumps || {} };
}

// `rev` changes on every save, so content scripts hear about changes to open windows too.
async function save(s) {
  await chrome.storage.session.set({ tabs: s.tabs, jumps: s.jumps });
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
const nodeOfTab = (s, tab) => Object.keys(s.tabs).find((id) => s.tabs[id].tab === tab && s.tree.nodes[id]) || null;

function bind(s, id, tab) {
  for (const other in s.tabs) if (s.tabs[other].tab === tab.id) delete s.tabs[other];
  if (id) s.tabs[id] = { tab: tab.id, window: tab.windowId };
}

// Which node does this tab show, given its address?
function identify(s, tab, url) {
  const key = keyOf(url);
  const saved = RH.nodeByKey(s.tree, key, RH.CHAT_PATH);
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
    const { url } = await chrome.tabs.sendMessage(at.tab, { op: 'where' });
    const want = keyOf(s.tree.nodes[id].url);
    return !want || keyOf(url) === want;
  } catch {
    return false;
  }
}

async function bringForward(at) {
  await chrome.tabs.update(at.tab, { active: true });
  await chrome.windows.update(at.window, { focused: true });
}

async function newWindow(s, url, fromTab, screen) {
  const from = await chrome.windows.get(fromTab.windowId);
  const holes = Object.keys(s.tabs).filter((id) => s.tree.nodes[id] && s.tree.nodes[id].parent).length;
  const spot = screen ? RH.placeWindow(from, screen, holes) : {};
  const make = (where) => chrome.windows.create({ url, type: 'popup', focused: true, ...where });
  let win;
  try {
    win = await make(spot);
  } catch {
    win = await make({ width: 560, height: 800 }); // Chrome refused the position
  }
  return { tab: win.tabs[0].id, window: win.id };
}

async function show(s, id, sender, screen) {
  if (await showing(s, id)) {
    await bringForward(s.tabs[id]);
    return;
  }
  const node = s.tree.nodes[id];
  if (!node.url && !node.seed) throw new Error('That chat was never saved, so it cannot be opened again');
  const at = await newWindow(s, node.url || RH.NEW_CHAT_URL, sender.tab, screen);
  bind(s, id, { id: at.tab, windowId: at.window });
}

function view(s, sender, url) {
  const self = sender.tab ? identify(s, sender.tab, url) : null;
  return { tree: s.tree, open: Object.keys(s.tabs), self };
}

const ops = {
  // A page loaded, or moved to another address.
  async hello(s, m, sender) {
    const id = identify(s, sender.tab, m.url);
    bind(s, id, sender.tab);
    const node = id && s.tree.nodes[id];
    const out = { self: id };
    if (node && !node.url && keyOf(m.url)) {
      // An ordinary chat got its address. A hole is linked only once its page shows our text.
      if (!node.parent) s.tree = RH.editNode(s.tree, id, { url: RH.CHAT_ORIGIN + keyOf(m.url) });
      else out.check = node.seed;
    } else if (node && node.parent && !node.url && node.seed) {
      out.fill = { seed: node.seed, subject: node.subject, question: node.question };
    }
    if (s.jumps[sender.tab.id]) {
      out.jump = s.tree.nodes[s.jumps[sender.tab.id]] || null;
      delete s.jumps[sender.tab.id];
    }
    return out;
  },

  async link(s, m, sender) {
    const key = keyOf(m.url);
    if (!m.ok || !key) return bind(s, null, sender.tab);
    s.tree = RH.editNode(s.tree, m.id, { url: RH.CHAT_ORIGIN + key, seed: undefined });
  },

  async view(s, m, sender) {
    await dropClosedTabs(s);
    return view(s, sender, m.url);
  },

  async open(s, m, sender) {
    let parent = identify(s, sender.tab, m.url);
    if (!parent) {
      const made = RH.addNode(s.tree, { subject: m.title, url: keyOf(m.url) && RH.CHAT_ORIGIN + keyOf(m.url), at: Date.now() });
      s.tree = made.tree;
      parent = made.id;
      bind(s, parent, sender.tab);
    }
    const { subject, question, mode, passages, seed } = m;
    const made = RH.addNode(s.tree, { parent, subject, question, mode, passages, seed, at: Date.now() });
    s.tree = made.tree;
    const at = await newWindow(s, RH.NEW_CHAT_URL, sender.tab, m.screen);
    bind(s, made.id, { id: at.tab, windowId: at.window });
    return { id: made.id };
  },

  async show(s, m, sender) {
    s.tree = RH.editNode(s.tree, m.id, { understood: false });
    await show(s, m.id, sender, m.screen);
  },

  async jump(s, m, sender) {
    const node = s.tree.nodes[m.id];
    const parent = node && node.parent && s.tree.nodes[node.parent];
    if (!parent) throw new Error('This chat has no source passage');
    const live = await showing(s, parent.id);
    await show(s, parent.id, sender, m.screen);
    const { tab } = s.tabs[parent.id];
    if (live) {
      try {
        await chrome.tabs.sendMessage(tab, { op: 'jump', node });
        return;
      } catch {
        // Asleep or still loading: it asks for the jump when it says hello.
      }
    }
    s.jumps[tab] = node.id;
  },

  async understood(s, m) {
    const node = s.tree.nodes[m.id];
    if (!node || !node.parent) return;
    s.tree = RH.editNode(s.tree, m.id, { understood: true });
    const at = s.tabs[m.id];
    delete s.tabs[m.id];
    if (at) await chrome.tabs.remove(at.tab).catch(() => {});
    if (at && s.tabs[node.parent]) await bringForward(s.tabs[node.parent]).catch(() => {});
  },

  async remove(s, m) {
    s.tree = RH.removeNode(s.tree, m.id);
    for (const id in s.tabs) if (!s.tree.nodes[id]) delete s.tabs[id];
  },
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!ops[m.op] || !sender.tab) return false;
  exclusive(async () => {
    const s = await load();
    const before = JSON.stringify([s.tree, s.tabs, s.jumps]);
    const out = await ops[m.op](s, m, sender);
    if (JSON.stringify([s.tree, s.tabs, s.jumps]) !== before) await save(s);
    return out || {};
  }).then(
    (out) => reply({ ok: true, ...out }),
    (e) => reply({ ok: false, error: e.message })
  );
  return true; // the reply comes later
});

chrome.tabs.onRemoved.addListener((tab) =>
  exclusive(async () => {
    const s = await load();
    const id = Object.keys(s.tabs).find((x) => s.tabs[x].tab === tab);
    if (!id && !s.jumps[tab]) return;
    if (id) delete s.tabs[id];
    delete s.jumps[tab];
    await save(s);
  })
);

// The toolbar button does what the map hotkey does. Other sites have no content script: ignore.
chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, { op: 'toggle-map' }).catch(() => {});
});
