const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../src/lib/tree.js');
require('../../src/selectors.js');
const PATH = globalThis.RH.CHAT_PATH;

function sample() {
  let tree = T.emptyTree();
  const ids = {};
  const add = (name, parent) => ({ tree, id: ids[name] } = T.addNode(tree, { subject: name, parent: ids[parent] || null }));
  add('Guide');
  add('Algebra', 'Guide');
  add('Geometry', 'Guide');
  add('Square', 'Algebra');
  add('Other');
  return { tree, ids };
}

test('rows are depth first, with depth and state', () => {
  let { tree, ids } = sample();
  tree = T.editNode(tree, ids.Geometry, { understood: true });
  const rows = T.rowsOf(tree, new Set([ids.Algebra, ids.Geometry]), ids.Guide);
  assert.deepEqual(rows.map((r) => [r.subject, r.depth, r.state]), [
    ['Guide', 0, 'closed'], ['Algebra', 1, 'open'], ['Square', 2, 'closed'], ['Geometry', 1, 'understood'],
  ]);
  assert.equal(T.rowsOf(tree, new Set(), null).length, 5);
});

test('removing a node removes what is under it, and ids are not reused', () => {
  let { tree, ids } = sample();
  tree = T.removeNode(tree, ids.Algebra);
  assert.deepEqual(Object.values(tree.nodes).map((n) => n.subject), ['Guide', 'Geometry', 'Other']);
  assert.ok(!Object.values(ids).includes(T.addNode(tree, {}).id));
});

test('edits leave the old tree alone, and ignore unknown ids', () => {
  const { tree, ids } = sample();
  const after = T.editNode(tree, ids.Guide, { url: 'https://claude.ai/chat/aaaa1111' });
  assert.equal(tree.nodes[ids.Guide].url, null);
  assert.equal(T.editNode(after, 'n99', { url: 'x' }), after);
  assert.equal(T.rootOf(tree, ids.Square), ids.Guide);
});

test('a chat is known by its address, whatever follows it', () => {
  const key = (u) => T.chatKey(u, PATH);
  assert.equal(key('https://claude.ai/chat/aaaa1111-22?x=1#y'), '/chat/aaaa1111-22');
  assert.equal(key('https://claude.ai/new'), null);
  assert.equal(key('https://claude.ai/project/aaaa1111-22'), null);
  assert.equal(key(''), null);
  const { tree, ids } = sample();
  const t = T.editNode(tree, ids.Guide, { url: 'https://claude.ai/chat/aaaa1111-22' });
  assert.equal(T.nodeByKey(t, key('https://claude.ai/chat/aaaa1111-22?q'), PATH).id, ids.Guide);
  assert.equal(T.nodeByKey(t, null, PATH), null);
});
