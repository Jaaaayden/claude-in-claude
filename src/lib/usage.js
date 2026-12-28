// Facts about each side chat that a savings estimate needs. This file only collects them.
//
//   node.usage = {
//     v: 1,
//     created: 1766800000000,    ms, when the side chat was made
//     mode: 'sections',          what went along: 'passages' | 'sections' | 'answer' | 'chat'
//     seedChars: 1840,           characters of the first text put in its message box,
//                                null for a chat already sent before version 0.2
//     addedChars: 0,             characters of passages and links added to it later
//     model: 'Haiku 4.5',        the name its model picker last showed, null if never read
//     modelAt: 1766800005000,    ms, when that name was read, or null
//     mainModel: 'Opus 5.6',     the name the chat it was opened from showed then, or null
//   }
//
// To read them all:  RH.usageRows((await chrome.storage.local.get('tree')).tree)
//   -> [{ id, root, subject, sent, understood, ...usage }], one per side chat.
// Names are the picker's own words, not model ids. Nothing here counts tokens or answers.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const newUsage = ({ at = Date.now(), mode = 'passages', seed = null, mainModel = null }) => ({
    v: 1, created: at, mode, seedChars: seed === null ? null : seed.length, addedChars: 0, model: null, modelAt: null, mainModel: mainModel || null,
  });

  const withModel = (usage, name, at = Date.now()) => (name && usage.model !== name ? { ...usage, model: name, modelAt: at } : usage);

  const withAdded = (usage, text) => ({ ...usage, addedChars: usage.addedChars + text.length });

  function usageRows(tree) {
    const nodes = (tree && tree.nodes) || {};
    const top = (n) => (n.parent && nodes[n.parent] ? top(nodes[n.parent]) : n);
    return Object.values(nodes)
      .filter((n) => n.parent && n.usage)
      .map((n) => ({ id: n.id, root: top(n).id, subject: n.subject, sent: !!n.url, understood: !!n.understood, ...n.usage }));
  }

  return { newUsage, withModel, withAdded, usageRows };
});
