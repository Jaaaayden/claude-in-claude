const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../src/lib/tree.js');
const U = require('../../src/lib/usage.js');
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

test('side chats come depth first, numbered from the chat on screen', () => {
  let { tree, ids } = sample();
  tree = T.editNode(tree, ids.Geometry, { understood: true });
  const list = (top) => T.sideChats(tree, ids[top]).map((r) => [r.n, r.subject, r.depth]);
  assert.deepEqual(list('Guide'), [['1', 'Algebra', 0], ['1.1', 'Square', 1], ['2', 'Geometry', 0]]);
  assert.deepEqual(list('Algebra'), [['1', 'Square', 0]]);
  assert.deepEqual(list('Other'), []);
  assert.deepEqual(T.pathOf(tree, ids.Square).map((n) => n.subject), ['Guide', 'Algebra', 'Square']);
  assert.ok(T.isUnder(tree, ids.Square, ids.Guide) && !T.isUnder(tree, ids.Square, ids.Other) && !T.isUnder(tree, ids.Guide, ids.Guide));
});

test('groups: newest conversation first, without empty ones; search needs every word', () => {
  let { tree, ids } = sample();
  ({ tree } = T.addNode(tree, { subject: 'Tram', question: 'Which line?', parent: ids.Other, at: 9, passages: [{ text: 'up to the castle' }] }));
  const show = (words) => T.groupsOf(tree, words).map((g) => [g.chat.subject, ...g.rows.map((r) => r.subject)]);
  assert.deepEqual(show(''), [['Other', 'Tram'], ['Guide', 'Algebra', 'Square', 'Geometry']]);
  assert.deepEqual(show('castle which'), [['Other', 'Tram']]);
  assert.deepEqual(show('guide square'), [['Guide', 'Square']]);
  assert.deepEqual(show('GUIDE'), [['Guide', 'Algebra', 'Square', 'Geometry']]);
  assert.deepEqual(show('nothing'), []);
});

test('removing a side chat removes what is under it, then the empty conversation; ids are not reused', () => {
  let { tree, ids } = sample();
  tree = T.editNode(tree, ids.Square, { seed: 'never sent' });
  tree = T.removeNode(tree, ids.Algebra);
  assert.deepEqual(Object.values(tree.nodes).map((n) => n.subject), ['Guide', 'Geometry', 'Other']);
  assert.deepEqual(tree.old, ['never sent'], 'claude.ai may still hold this text as a draft');
  assert.ok(!Object.values(ids).includes(T.addNode(tree, {}).id));
  assert.deepEqual(Object.values(T.removeNode(tree, ids.Geometry).nodes).map((n) => n.subject), ['Other']);
});

test('strays: unsent texts of other side chats, never the one asked for', () => {
  let { tree, ids } = sample();
  tree = T.editNode(tree, ids.Algebra, { seed: 'A' });
  tree = T.editNode(tree, ids.Geometry, { seed: 'G' });
  tree = T.editNode(tree, ids.Square, { seed: 'S', url: 'https://claude.ai/chat/aaaa1111' });
  assert.deepEqual(T.strays({ ...tree, old: ['O'] }, ids.Algebra), ['G', 'O']);
});

test('data from version 0.1 is brought up to date, once', () => {
  const v1 = {
    v: 1, next: 4,
    nodes: {
      n1: { id: 'n1', parent: null, subject: 'Guide', question: '', passages: [], url: 'https://claude.ai/chat/aaaa1111', understood: false, at: 1 },
      n2: { id: 'n2', parent: 'n1', subject: 'Algebra', question: 'Why?', mode: 'sections', passages: [{ anchor: { quote: 'x' }, role: 'assistant', text: 'x' }], url: 'https://claude.ai/chat/bbbb1111', understood: true, at: 5 },
      n3: { id: 'n3', parent: 'n2', subject: 'Half', question: '', mode: 'answer', passages: [], url: null, seed: 'Half: why', understood: false, at: 7 },
    },
  };
  const now = T.migrateTree(structuredClone(v1));
  assert.equal(now.v, 2);
  assert.equal(now.next, 4);
  assert.equal(now.nodes.n2.passages[0].in, 'n1');
  assert.deepEqual(now.nodes.n2.usage, { v: 1, created: 5, mode: 'sections', seedChars: null, addedChars: 0, model: null, modelAt: null, mainModel: null });
  assert.equal(now.nodes.n3.usage.seedChars, 9);
  assert.equal(now.nodes.n2.understood, true);
  assert.equal(T.migrateTree(now), now);
  assert.deepEqual(T.migrateTree(undefined), T.emptyTree());
});

test('usage: one row per side chat, with the facts a savings estimate needs', () => {
  let tree = T.emptyTree();
  let id;
  ({ tree, id } = T.addNode(tree, { subject: 'Guide' }));
  ({ tree, id } = T.addNode(tree, { subject: 'Algebra', parent: id, url: 'u', usage: U.withAdded(U.withModel(U.newUsage({ at: 3, mode: 'answer', seed: 'hello', mainModel: 'Opus 5.6 High' }), 'Haiku 4.5', 8), 'more') }));
  assert.deepEqual(U.usageRows(tree), [{ id, root: 'n1', subject: 'Algebra', sent: true, understood: false, v: 1, created: 3, mode: 'answer', seedChars: 5, addedChars: 4, model: 'Haiku 4.5', modelAt: 8, mainModel: 'Opus 5.6 High' }]);
  assert.deepEqual(U.usageRows(undefined), []);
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
