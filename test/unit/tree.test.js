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

test('what was removed comes back as it was: numbers, children, conversation', () => {
  let { tree, ids } = sample();
  tree = T.editNode(tree, ids.Square, { seed: 'never sent' });
  const before = tree;
  for (const name of ['Algebra', 'Geometry', 'Square']) {
    const cut = T.removeNode(before, ids[name]);
    const gone = Object.values(before.nodes).filter((n) => !cut.nodes[n.id]);
    const back = T.restoreNodes(cut, gone);
    assert.deepEqual(back.nodes, before.nodes, name);
    assert.deepEqual(T.sideChats(back, ids.Guide).map((c) => [c.id, c.n]), T.sideChats(before, ids.Guide).map((c) => [c.id, c.n]));
    assert.ok(!(back.old || []).length);
  }
});

test('a conversation that is on the map twice becomes one', () => {
  let tree = T.emptyTree();
  const url = 'https://claude.ai/chat/aaaa1111-guide';
  let a; let b; let x;
  ({ tree, id: a } = T.addNode(tree, { subject: 'Guide', url }));
  ({ tree, id: b } = T.addNode(tree, { subject: 'Guide', url: url + '?artifact=1' }));
  ({ tree, id: x } = T.addNode(tree, { subject: 'X', parent: b, passages: [{ text: 't', in: b }] }));
  const one = T.mergeTwins(tree, PATH);
  assert.deepEqual(Object.keys(one.nodes), [a, x]);
  assert.deepEqual([one.nodes[x].parent, one.nodes[x].passages[0].in], [a, a]);
  assert.equal(T.mergeTwins(one, PATH), one);
});

test('side chats keep their numbers past the ninth: storage hands them back sorted by text', () => {
  let tree = T.emptyTree();
  let top;
  ({ tree, id: top } = T.addNode(tree, { subject: 'Main' }));
  for (let i = 1; i <= 12; i++) ({ tree } = T.addNode(tree, { subject: 'S' + i, parent: top }));
  const stored = { ...tree, nodes: Object.fromEntries(Object.entries(tree.nodes).sort(([a], [b]) => (a < b ? -1 : 1))) };
  assert.deepEqual(T.sideChats(stored, top).map((c) => c.n + ' ' + c.subject), Array.from({ length: 12 }, (_, i) => `${i + 1} S${i + 1}`));
});

test('what a chat is called: the given name, else Claude\u2019s, else its question', () => {
  const { chatName } = require('../../src/lib/tree.js');
  const side = { parent: 'n1', subject: '', question: 'Compare the popularity of all these repositories' };
  assert.equal(chatName({ ...side, subject: 'Roots', title: 'Quadratic roots' }), 'Roots');
  assert.equal(chatName({ ...side, title: 'Popularity of AI harness repos' }), 'Popularity of AI harness repos');
  assert.equal(chatName({ ...side, title: 'Subchat of Partial results: Popularity' }), 'Popularity');
  assert.equal(chatName(side), 'Compare the popularity of all these repo\u2026'.slice(0, 39) + '\u2026');
  assert.equal(chatName({ parent: 'n1', subject: '', question: '' }), 'Untitled');
  assert.equal(chatName(undefined), 'Untitled');
  // An ordinary chat goes by what Claude calls it now.
  assert.equal(chatName({ parent: null, subject: 'Chat', title: 'Math study guide' }), 'Math study guide');
  assert.equal(chatName({ parent: null, subject: 'Math study guide' }), 'Math study guide');
});
