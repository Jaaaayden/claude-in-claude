const test = require('node:test');
const assert = require('node:assert/strict');
const { findStray } = require('../../src/lib/draft.js');
const { buildSeed } = require('../../src/lib/seed.js');
const T = require('../../src/lib/tree.js');

const seed = buildSeed({ subject: 'Algebra', question: 'Why add that square?', mode: 'passages', from: 'Guide', passages: [{ text: 'Otherwise complete the square.', path: ['Algebra'] }] });
const lines = (text) => text.split('\n').filter(Boolean); // an editor keeps one text node per line

// The box's text once every stray is gone, as takeOut in page.js does it.
function without(pieces, texts) {
  for (const text of texts) {
    const hit = findStray(pieces, text);
    if (!hit) continue;
    if (hit.whole) return [];
    const [[a, i], [b, j]] = [hit.from, hit.to];
    pieces = a === b
      ? pieces.map((p, n) => (n === a ? p.slice(0, i) + p.slice(j) : p))
      : pieces.map((p, n) => (n < a || n > b ? p : n === a ? p.slice(0, i) : n === b ? p.slice(j) : ''));
    pieces = pieces.filter(Boolean);
  }
  return pieces;
}

test('an unsent question that turns up again is found, whatever its line breaks', () => {
  assert.equal(findStray(lines(seed), seed).whole, true);
  assert.equal(findStray([seed], seed).whole, true);
  assert.equal(findStray([seed.replace(/\n+/g, '  ')], seed).whole, true);
});

test("the person's own words around it stay", () => {
  assert.deepEqual(without(['My own draft', ...lines(seed)], [seed]), ['My own draft']);
  assert.deepEqual(without([...lines(seed), 'and one more thing'], [seed]), ['and one more thing']);
  assert.deepEqual(without(['Before. ' + seed.replace(/\n+/g, ' ') + ' After.'], [seed]), ['Before.  After.']);
});

test('text the person wrote or changed is never taken', () => {
  const edited = lines(seed.replace('Why add', 'Why on earth add'));
  assert.deepEqual(without(edited, [seed]), edited);
  assert.equal(findStray(['Please explain this.'], 'Please explain this.'), null, 'too short to be surely ours');
  assert.equal(findStray(['My shopping list'], seed), null);
  assert.equal(findStray([], seed), null);
  assert.equal(findStray(['x'], ''), null);
});

test('a leaked question never reaches the next side chat, edited or removed ones included', () => {
  let tree = T.emptyTree();
  let a;
  let b;
  ({ tree } = T.addNode(tree, { subject: 'Guide', url: 'https://claude.ai/chat/aaaa1111' }));
  ({ tree, id: a } = T.addNode(tree, { subject: 'Algebra', parent: 'n1', seed }));
  const next = seed.replace('Algebra: Why add that square?', 'Geometry: Where does pi come from?');
  ({ tree, id: b } = T.addNode(tree, { subject: 'Geometry', parent: 'n1', seed: next }));
  assert.deepEqual(without(lines(seed), T.strays(tree, b)), []);
  // Edited in its own box: the edit is stored with it, so the edited text is known as well.
  const edited = 'Short please. ' + seed;
  tree = T.editNode(tree, a, { seed: edited });
  assert.deepEqual(without(lines(edited), T.strays(tree, b)), []);
  // Its own text is not a stray: after a reload it stays.
  assert.deepEqual(without(lines(next), T.strays(tree, b)), lines(next));
  // Removed from the list before it was sent.
  tree = T.removeNode(tree, a);
  assert.deepEqual(without(lines(edited), T.strays(tree, b)), []);
  // Sent: its text is an ordinary message by now, and nobody's draft.
  tree = T.editNode(tree, b, { url: 'https://claude.ai/chat/bbbb1111', seed: undefined });
  assert.deepEqual(T.strays(tree, null), [edited]);
});
