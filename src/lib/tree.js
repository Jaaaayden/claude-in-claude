// The map: chats and the side questions ("holes") opened from them. Plain data in, plain data out.
//   node: { id, parent, subject, question, mode, passages, url, seed, understood, at }
//   A node without a parent is an ordinary chat that holes were opened from.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const emptyTree = () => ({ v: 1, next: 1, nodes: {} });

  function addNode(tree, fields) {
    const id = 'n' + tree.next;
    const node = { id, parent: null, subject: '', question: '', passages: [], url: null, understood: false, ...fields };
    return { tree: { ...tree, next: tree.next + 1, nodes: { ...tree.nodes, [id]: node } }, id };
  }

  function editNode(tree, id, fields) {
    if (!tree.nodes[id]) return tree;
    return { ...tree, nodes: { ...tree.nodes, [id]: { ...tree.nodes[id], ...fields } } };
  }

  const childrenOf = (tree, id) => Object.values(tree.nodes).filter((n) => n.parent === id);

  function removeNode(tree, id) {
    const nodes = { ...tree.nodes };
    (function drop(x) {
      childrenOf(tree, x).forEach((c) => drop(c.id));
      delete nodes[x];
    })(id);
    return { ...tree, nodes };
  }

  function rootOf(tree, id) {
    let n = tree.nodes[id];
    while (n && n.parent && tree.nodes[n.parent]) n = tree.nodes[n.parent];
    return n ? n.id : null;
  }

  // open: a set of ids whose window is open now. That is never stored, so a restart cannot leave it wrong.
  const stateOf = (node, open) => (node.understood ? 'understood' : open.has(node.id) ? 'open' : 'closed');

  // Depth-first rows for display, oldest first. rootId limits them to one chat.
  function rowsOf(tree, open, rootId) {
    const rows = [];
    const visit = (n, depth) => {
      rows.push({ ...n, depth, state: stateOf(n, open) });
      childrenOf(tree, n.id).forEach((c) => visit(c, depth + 1));
    };
    Object.values(tree.nodes)
      .filter((n) => (rootId ? n.id === rootId : !n.parent || !tree.nodes[n.parent]))
      .forEach((n) => visit(n, 0));
    return rows;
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

  const nodeByKey = (tree, key, pattern) =>
    (key && Object.values(tree.nodes).find((n) => n.url && chatKey(n.url, pattern) === key)) || null;

  return { emptyTree, addNode, editNode, removeNode, childrenOf, rootOf, stateOf, rowsOf, chatKey, nodeByKey };
});
