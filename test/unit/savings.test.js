const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../src/lib/savings.js');

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what || ''} ${a} is not ${b}`);
const PER = 3.5 / 1.3; // characters per token from model 4.7 on
const chars = (tokens) => tokens * PER;
const root = { id: 'main', parent: null };
const side = (id, more) => ({ id, parent: 'main', question: '', usage: { addedChars: 0 }, ...more });
const turn = (k, q, a, live = false) => ({ k, q: chars(q), a: chars(a), live });

test('reads the model from the picker, with or without effort', () => {
  assert.equal(S.modelKey('Opus 5.6 High'), 'opus 5.6');
  assert.equal(S.modelKey('Claude Haiku 5.5'), 'haiku 5.5');
  assert.equal(S.modelKey('Sonnet 5'), 'sonnet 5');
  assert.equal(S.modelKey('Opus 9.1'), null);
  assert.equal(S.modelKey(null), null);
});

test('one side question, worked by hand', () => {
  // Main chat: 100,000 tokens on Opus 5.6. Side chat on Haiku 5.5: 1,000 tokens in, of which the
  // question itself is 100, and 500 out.
  let m = S.record(S.emptyMeter(), { node: root, root, seen: { model: 'Opus 5.6 High', turns: [turn('a', 40000, 60000)] }, at: 1 });
  const node = side('s', { question: 'x'.repeat(269) }); // 100 tokens is 269.2 characters
  m = S.record(m, { node, root, seen: { model: 'Haiku 5.5', turns: [turn('b', 1000, 500)] }, at: 2 });
  const own = 269 / PER;
  const s = S.savings(m);
  const paid = (1000 * 0.125 + 500 * 0.5) / 1e6;
  const sameOnOpus = (1000 * 5 + 500 * 20) / 1e6;
  const inMain = (own * 5 + 100000 * 0.2 + 500 * 20) / 1e6;
  near(s.model, sameOnOpus - paid, 'model');
  near(s.shorter, inMain - sameOnOpus, 'shorter');
  near(s.dollars, inMain - paid, 'dollars');
  near(s.tokens, own + 100000 + 500 - 1500, 'tokens');
  near(s.kept, own + 500, 'kept');
  assert.equal(s.clean, 0);
  assert.equal(s.questions, 1);
});

test('later main questions no longer carry the side answers', () => {
  let m = S.record(S.emptyMeter(), { node: root, root, seen: { model: 'Opus 5.6', turns: [turn('a', 10, 1000)] }, at: 1 });
  m = S.record(m, { node: side('s'), root, seen: { model: 'Opus 5.6', turns: [turn('b', 0, 2000)] }, at: 2 });
  m = S.record(m, { node: root, root, seen: { model: 'Opus 5.6', turns: [turn('a', 10, 1000), turn('c', 10, 10, true)] }, at: 3 });
  near(S.savings(m).clean, (2000 * 0.2) / 1e6);
});

test('older main messages that only came into view do not count as asked again', () => {
  let m = S.record(S.emptyMeter(), { node: side('s'), root, seen: { model: 'Opus 5.6', turns: [turn('b', 0, 2000)] }, at: 2 });
  m = S.record(m, { node: root, root, seen: { model: 'Opus 5.6', turns: [turn('old', 10, 10)] }, at: 3 });
  assert.equal(S.savings(m).clean, 0);
});

test('a side chat can cost more than asking in a short main chat, and says so', () => {
  let m = S.record(S.emptyMeter(), { node: root, root, seen: { model: 'Haiku 5.5', turns: [turn('a', 10, 10)] }, at: 1 });
  m = S.record(m, { node: side('s'), root, seen: { model: 'Opus 5.6', turns: [turn('b', 3000, 500)] }, at: 2 });
  assert.ok(S.savings(m).dollars < 0);
});

test('measuring a turn again replaces it', () => {
  const node = side('s');
  const at = (a, t) => ({ node, root, seen: { model: 'Opus 5.6', turns: [turn('b', 10, a)] }, at: t });
  let m = S.record(S.emptyMeter(), at(100, 1));
  m = S.record(m, at(700, 2));
  assert.equal(m.side.length, 1);
  near(m.side[0].a, chars(700));
  assert.equal(m.side[0].at, 1);
});

test('text added from the main chat is not charged to the main chat again', () => {
  const node = side('s', { question: 'why', usage: { addedChars: 0 } });
  let m = S.record(S.emptyMeter(), { node, root, seen: { model: 'Opus 5.6', turns: [{ k: 'a', q: 1003, a: 10 }] }, at: 1 });
  const later = { ...node, usage: { addedChars: 400 } };
  m = S.record(m, { node: later, root, seen: { model: 'Opus 5.6', turns: [{ k: 'b', q: 450, a: 10 }] }, at: 2 });
  m = S.record(m, { node: later, root, seen: { model: 'Opus 5.6', turns: [{ k: 'c', q: 60, a: 10 }] }, at: 3 });
  assert.deepEqual(m.side.map((r) => r.quoted), [1000, 400, 0]);
  assert.deepEqual(m.side.map((r) => r.before), [0, 1013, 1473]);
});

test('an unknown model is counted, not priced', () => {
  const m = S.record(S.emptyMeter(), { node: side('s'), root, seen: { model: 'Opus 9', turns: [turn('b', 10, 10)] } });
  const s = S.savings(m);
  assert.deepEqual([s.questions, s.unpriced, s.dollars], [1, 1, 0]);
});

test('counts one main chat, or all', () => {
  const other = { id: 'other', parent: null };
  const seen = { model: 'Opus 5.6', turns: [turn('b', 10, 10)] };
  let m = S.record(S.emptyMeter(), { node: side('s'), root, seen });
  m = S.record(m, { node: side('t'), root: other, seen });
  assert.equal(S.savings(m, 'main').questions, 1);
  assert.equal(S.savings(m).questions, 2);
});

test('the main chat never counts for more than 200,000 tokens', () => {
  let m = S.record(S.emptyMeter(), { node: root, root, seen: { model: 'Opus 5.6', turns: [turn('a', 0, 900000)] }, at: 1 });
  m = S.record(m, { node: side('s'), root, seen: { model: 'Opus 5.6', turns: [turn('b', 0, 100)] }, at: 2 });
  near(S.savings(m).shorter, (200000 * 0.2) / 1e6);
});

test('pairs questions with answers, and leaves out an answer whose question is off the page', () => {
  const list = [['assistant', 'tail'], ['user', 'one'], ['assistant', 'aa'], ['assistant', 'bbb'], ['user', 'one'], ['assistant', 'c'], ['user', 'waiting']];
  const t = S.turnsOf(list.map(([role, text]) => ({ role, text })), true);
  assert.deepEqual(t.map((x) => [x.q, x.a, x.live]), [[3, 5, false], [3, 1, true]]);
  assert.notEqual(t[0].k, t[1].k);
});

test('writes amounts so they can be read at a glance', () => {
  assert.deepEqual([1.239, 0.042, 0.0052, 0.0001, 0].map(S.money), ['$1.24', '4.2\u00a2', '0.5\u00a2', 'under 0.1\u00a2', '0\u00a2']);
  assert.deepEqual([840, 12400, 3140000, 999600].map(S.short), ['840', '12K', '3.1M', '1M']);
});

test('a side chat that took the whole main chat along did not spare reading it', () => {
  let m = S.record(S.emptyMeter(), { node: root, root, seen: { model: 'Opus 5.6', turns: [turn('a', 1000, 29000)] }, at: 1 });
  m = S.record(m, { node: side('s'), root, seen: { model: 'Opus 5.6', turns: [turn('b', 30050, 500)] }, at: 2 });
  assert.ok(S.savings(m).shorter < 0, 'read anew, where the main chat would have been cached');
});
