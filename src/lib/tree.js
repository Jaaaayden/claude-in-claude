// The map: chats and the side chats opened from them. Plain data in, plain data out.
//   node: { id, parent, subject, question, mode, passages, url, seed, understood, at, usage }
//   passage: { anchor, role, text, path, scroll, in }   in: id of the chat it was picked from
//   A node without a parent is an ordinary chat that side chats were opened from.
//   seed: text for the message box, as last edited, kept until the chat is sent. usage: see usage.js.
//   sum: a summary of it was asked for, for the main chat. See lookForSummary in main.js.
//   title: what claude.ai calls it, also for an ordinary chat. See chatName.
//   plain: its project could not be used, so it starts as a normal chat. See project.js.
//   tree.old: seeds of removed side chats that were never sent. claude.ai may still hold them as a draft.
(function (root, make) {
  const dep = typeof module === 'object' && module.exports ? require('./usage.js') : root.RH;
  const api = make(dep);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function ({ newUsage }) {
  const emptyTree = () => ({ v: 2, next: 1, nodes: {} });

  // Version 0.1 stored v: 1, with neither `usage` nor `in`. Safe to run on any tree, any number of times.
  function migrateTree(tree) {
    if (!tree || !tree.nodes) return emptyTree();
    if (tree.v >= 2) return tree;
    const nodes = {};
    for (const [id, n] of Object.entries(tree.nodes)) {
      nodes[id] = !n.parent ? n : {
        ...n,
        passages: (n.passages || []).map((p) => ({ ...p, in: p.in || n.parent })),
        usage: n.usage || newUsage({ at: n.at, mode: n.mode, seed: n.seed || null }),
      };
    }
    return { ...tree, v: 2, nodes };
  }

  function addNode(tree, fields) {
    const id = 'n' + tree.next;
    const node = { id, parent: null, subject: '', question: '', passages: [], url: null, understood: false, ...fields };
    return { tree: { ...tree, next: tree.next + 1, nodes: { ...tree.nodes, [id]: node } }, id };
  }

  function editNode(tree, id, fields) {
    if (!tree.nodes[id]) return tree;
    return { ...tree, nodes: { ...tree.nodes, [id]: { ...tree.nodes[id], ...fields } } };
  }

  // What a chat is called here. A side chat: the name the person gave it, else the one claude.ai gave it, and
  // its question until there is one. An ordinary chat: what claude.ai calls it now.
  const short = (s) => (s && s.length > 40 ? s.slice(0, 39).trimEnd() + '\u2026' : s);
  function chatName(n) {
    if (!n) return 'Untitled';
    const title = (n.title || '').replace(/^Subchat of .*?: /, '').trim();
    return (n.parent ? n.subject || title : title || n.subject) || short((n.question || '').trim()) || 'Untitled';
  }

  // Oldest first. Storage sorts by text, which puts n10 before n2.
  const inOrder = (nodes) => Object.values(nodes).sort((a, b) => a.id.slice(1) - b.id.slice(1));
  const childrenOf = (tree, id) => inOrder(tree.nodes).filter((n) => n.parent === id);

  // Also drops an ordinary chat that has no side chats left.
  function removeNode(tree, id) {
    const nodes = { ...tree.nodes };
    const top = rootOf(tree, id);
    (function drop(x) {
      childrenOf(tree, x).forEach((c) => drop(c.id));
      delete nodes[x];
    })(id);
    if (nodes[top] && !Object.values(nodes).some((n) => n.parent === top)) delete nodes[top];
    const gone = Object.values(tree.nodes).filter((n) => !nodes[n.id] && !n.url && n.seed).map((n) => n.seed);
    return { ...tree, nodes, ...(gone.length ? { old: [...(tree.old || []), ...gone].slice(-20) } : {}) };
  }

  // Puts removed nodes back as they were.
  function restoreNodes(tree, list) {
    const nodes = { ...Object.fromEntries(list.map((n) => [n.id, n])), ...tree.nodes };
    const back = new Set(list.map((n) => n.seed));
    return { ...tree, nodes, ...(tree.old ? { old: tree.old.filter((s) => !back.has(s)) } : {}) };
  }

  // One conversation must be on the map once: the side chats of a second entry move to the first.
  function mergeTwins(tree, pattern) {
    const first = new Map();
    const into = {};
    for (const n of inOrder(tree.nodes)) {
      const key = !n.parent && n.url && chatId(chatKey(n.url, pattern));
      if (!key) continue;
      if (first.has(key)) into[n.id] = first.get(key);
      else first.set(key, n.id);
    }
    if (!Object.keys(into).length) return tree;
    const nodes = {};
    for (const n of inOrder(tree.nodes)) {
      if (into[n.id]) continue;
      const passages = (n.passages || []).map((p) => (into[p.in] ? { ...p, in: into[p.in] } : p));
      nodes[n.id] = into[n.parent] ? { ...n, parent: into[n.parent], passages } : passages.some((p, i) => p !== n.passages[i]) ? { ...n, passages } : n;
    }
    return { ...tree, nodes };
  }

  // Every text of ours that may sit unsent in a new chat's box, except the one of side chat `id`.
  const strays = (tree, id) => [
    ...Object.values(tree.nodes).filter((n) => n.id !== id && n.parent && !n.url && n.seed).map((n) => n.seed),
    ...(tree.old || []),
  ];

  // From the top chat down to this one.
  function pathOf(tree, id) {
    const path = [];
    for (let n = tree.nodes[id]; n && !path.includes(n); n = tree.nodes[n.parent]) path.unshift(n);
    return path;
  }
  const rootOf = (tree, id) => (pathOf(tree, id)[0] || { id: null }).id;
  const isUnder = (tree, id, top) => id !== top && pathOf(tree, id).some((n) => n.id === top);

  // '2' for the second side chat of a chat, '2.1' for the first one opened from that.
  // Counts from `top` down. Finished ones keep their number, so numbers do not shift.
  function numberOf(tree, id, top) {
    const path = pathOf(tree, id).map((n) => n.id);
    const at = path.indexOf(top);
    return path.slice(at < 0 ? 1 : at + 1)
      .map((x) => childrenOf(tree, tree.nodes[x].parent).findIndex((n) => n.id === x) + 1)
      .join('.');
  }

  // Every side chat under `top`, depth first and oldest first: [{ ...node, depth, n }].
  function sideChats(tree, top) {
    const rows = [];
    (function visit(id, depth) {
      childrenOf(tree, id).forEach((n) => {
        rows.push({ ...n, depth, n: numberOf(tree, n.id, top) });
        visit(n.id, depth + 1);
      });
    })(top, 0);
    return rows;
  }

  // Every conversation with its side chats, the newest activity first. words: only rows that hold all
  // of them, e.g. 'algebra square'. A conversation whose own title matches keeps all its rows.
  function groupsOf(tree, words = '') {
    const want = words.toLowerCase().split(/\s+/).filter(Boolean);
    const holds = (text) => want.every((w) => text.toLowerCase().includes(w));
    return inOrder(tree.nodes)
      .filter((n) => !n.parent || !tree.nodes[n.parent])
      .map((chat) => {
        const all = sideChats(tree, chat.id);
        const rows = holds(chatName(chat)) ? all : all.filter((r) => holds([chatName(chat), chatName(r), r.question, ...r.passages.map((p) => p.text)].join(' ')));
        return { chat, rows, last: Math.max(...all.map((r) => r.at || 0), 0) };
      })
      .filter((g) => g.rows.length)
      .sort((a, b) => b.last - a.last);
  }

  // '/chat/<id>' for a saved chat, null for a new or any other page.
  function chatKey(url, pattern) {
    try {
      const m = new URL(url).pathname.match(pattern);
      return m ? m[0] : null;
    } catch {
      return null;
    }
  }

  // The same chat can be at /chat/<id> and, in a project, at /project/<project>/chat/<id>.
  const chatId = (key) => (key ? key.slice(key.lastIndexOf('/') + 1) : null);
  const nodeByKey = (tree, key, pattern) =>
    (key && Object.values(tree.nodes).find((n) => n.url && chatId(chatKey(n.url, pattern)) === chatId(key))) || null;

  return { chatName, emptyTree, migrateTree, addNode, editNode, removeNode, restoreNodes, mergeTwins, strays, childrenOf, pathOf, rootOf, isUnder, numberOf, sideChats, groupsOf, chatKey, chatId, nodeByKey };
});
