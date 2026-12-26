const test = require('node:test');
const assert = require('node:assert/strict');
const { makeAnchor, findAnchor } = require('../../src/lib/anchor.js');

const A = 'Algebra. Factor when roots are whole. The answer is yes. Then expand it again to check.';
const B = 'Geometry. Draw the circle and mark the arc. The answer is yes. Half the central angle.';
const pick = (text, quote, nth = 0) => {
  let at = text.indexOf(quote);
  while (nth--) at = text.indexOf(quote, at + 1);
  return makeAnchor(text, at, at + quote.length);
};

test('repeated words are told apart by what surrounds them', () => {
  const hit = findAnchor([A, B], pick(B, 'The answer is yes.'));
  assert.equal(hit.status, 'found');
  assert.equal(hit.index, 1);
  assert.equal(B.slice(hit.from, hit.to), 'The answer is yes.');
});

test('when the right one is gone, the other one is not used', () => {
  assert.equal(findAnchor([A], pick(B, 'The answer is yes.')).status, 'missing');
  assert.equal(findAnchor([], pick(B, 'The answer is yes.')).status, 'missing');
});

test('two identical places are reported, not guessed', () => {
  assert.deepEqual(findAnchor([A, A], pick(A, 'The answer is yes.')), { status: 'ambiguous', count: 2 });
});

test('a change on one side is tolerated', () => {
  const edited = A.replace('Then expand it again to check.', 'Stop here.');
  assert.equal(findAnchor([edited], pick(A, 'The answer is yes.')).status, 'found');
});

test('a changed passage is missing', () => {
  assert.equal(findAnchor([A.replace('yes', 'no')], pick(A, 'The answer is yes.')).status, 'missing');
});

test('a passage picked while the answer was still being written is found later', () => {
  const partial = A.slice(0, A.indexOf(' Then'));
  assert.equal(findAnchor([A], pick(partial, 'The answer is yes.')).status, 'found');
});

test('a long quote that occurs once is found even if all around it changed', () => {
  const long = 'Factor when roots are whole. The answer is yes. Then expand it again';
  assert.equal(findAnchor(['x ' + long + ' y'], pick(A, long)).status, 'found');
  assert.equal(findAnchor(['x The answer is yes. y'], pick(A, 'The answer is yes.')).status, 'missing');
});

test('outer spaces are trimmed, and spaces alone are nothing', () => {
  assert.equal(makeAnchor('ab  cd', 1, 5).quote, 'b  c');
  assert.equal(makeAnchor('ab cd', 2, 4).quote, 'c');
  assert.equal(makeAnchor('ab cd', 2, 3), null);
});
