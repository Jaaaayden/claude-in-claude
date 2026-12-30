const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../src/lib/project.js');
const T = require('../../src/lib/tree.js');
const { RH } = (() => { require('../../src/selectors.js'); return globalThis; })();

const ID = '0190aaaa-bbbb-7ccc-8ddd-eeeeffff0000';

test('only links of claude.ai projects are taken', () => {
  for (const ok of ['https://claude.ai/project/' + ID, '  claude.ai/project/' + ID + '  ', 'https://claude.ai/project/' + ID + '/?tab=files#x', 'https://claude.ai/project/' + ID + '/chat/abcdefgh-1']) assert.equal(P.projectId(ok), ID, ok);
  for (const no of [
    '', null, 'side chats', 'https://claude.ai/projects', 'https://claude.ai/project/', 'https://claude.ai/project/short', 'https://claude.ai/chat/' + ID,
    'http://claude.ai/project/' + ID, 'https://claude.ai.evil.example/project/' + ID, 'https://evil.example/project/' + ID, 'https://evil.example/https://claude.ai/project/' + ID,
    'https://claude.ai@evil.example/project/' + ID, 'https://me:pw@claude.ai/project/' + ID, 'https://claude.ai:444/project/' + ID, 'javascript:alert(1)//claude.ai/project/' + ID, 'https://claude.ai/project/%2e%2e%2fnew-chat',
  ]) assert.equal(P.projectId(no), null, String(no));
});

test('an id in capitals is the same project', () => {
  assert.equal(P.projectId('https://claude.ai/project/' + ID.toUpperCase()), ID);
  assert.ok(P.onProject('https://claude.ai/project/' + ID.toUpperCase(), ID));
});

test('a project page is not one of its chats', () => {
  assert.ok(P.onProject('https://claude.ai/project/' + ID, ID) && P.onProject('https://claude.ai/project/' + ID + '/?a=1', ID));
  assert.ok(!P.onProject('https://claude.ai/project/' + ID + '/chat/abcdefgh', ID));
  for (const gone of ['https://claude.ai/projects', 'https://claude.ai/new', 'https://claude.ai/project/' + ID.replace('0190', '0191')]) assert.ok(!P.onProject(gone, ID), gone);
});

test('the name comes from the tab title, when that says it', () => {
  assert.equal(P.projectName('Side chats - Claude', RH.TITLE_SUFFIX), 'Side chats');
  for (const t of ['Claude', '', 'Projects - Claude', undefined]) assert.equal(P.projectName(t, RH.TITLE_SUFFIX), '');
  assert.equal(P.projectLabel({ name: '' }), 'your project');
});

test('a side chat starts in the project only while that is on and was not refused', () => {
  const p = { id: ID, name: 'Side chats', on: true };
  assert.equal(P.startUrl(p, {}, 'new'), 'https://claude.ai/project/' + ID);
  for (const [project, node] of [[undefined, {}], [{ ...p, on: false }, {}], [p, { plain: true }]]) assert.equal(P.startUrl(project, node, 'new'), 'new');
});

test('where a side chat belongs: the project of its main chat, one still to be made, one for all, or none', () => {
  const own = { id: ID, name: 'Math' };
  const shared = { id: 'other-one-123', name: 'Side chats', on: true };
  assert.equal(P.homeOf({ project: own }, shared, true), own);
  assert.equal(P.homeOf({}, shared, true), 'new');
  assert.equal(P.homeOf({ project: { off: true } }, shared, true), null);
  assert.equal(P.homeOf({ project: own }, shared, false), shared);
  assert.equal(P.homeOf({ project: own }, { ...shared, on: false }, false), null);
});

test('a new project is named after the main chat', () => {
  assert.equal(P.nameFor('Trip plan - Claude', RH.TITLE_SUFFIX, 'Old title'), 'Trip plan');
  assert.equal(P.nameFor('New chat - Claude', RH.TITLE_SUFFIX, '', 'Lisbon'), 'Lisbon');
  assert.equal(P.nameFor('', RH.TITLE_SUFFIX, undefined, ''), 'Side chats');
});

test('a chat is the same one inside and outside its project', () => {
  const tree = { v: 2, next: 2, nodes: { n1: { id: 'n1', parent: null, passages: [], url: 'https://claude.ai/chat/abcdefgh-1234' } } };
  const key = T.chatKey('https://claude.ai/project/' + ID + '/chat/abcdefgh-1234', RH.CHAT_PATH);
  assert.equal(key, '/project/' + ID + '/chat/abcdefgh-1234');
  assert.equal(T.nodeByKey(tree, key, RH.CHAT_PATH).id, 'n1');
  assert.equal(T.nodeByKey(tree, '/chat/abcdefgh-9999', RH.CHAT_PATH), null);
  assert.equal(T.chatKey('https://claude.ai/project/' + ID, RH.CHAT_PATH), null, 'the project page itself is no chat');
});
