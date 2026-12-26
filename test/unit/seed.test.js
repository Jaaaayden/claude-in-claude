const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSeed, looksLikeSeed, wordCount } = require('../../src/lib/seed.js');

const one = { text: 'Factor it.\n\n$x^2$', path: ['Algebra', 'Roots'], section: '## Algebra\n\nFactor it.', answer: '# Guide\n\n## Algebra\n\nFactor it.\n\n## Geometry\n\nDraw.' };
const two = { text: 'Draw.', path: ['Geometry'], section: '## Geometry\n\nDraw.', answer: one.answer };

test('one passage, on its own', () => {
  assert.equal(
    buildSeed({ subject: 'Algebra', question: ' Why? ', passages: [one], mode: 'passages', from: 'Guide' }),
    'Algebra: Why?\n\nThis is about a passage of another chat, "Guide":\n\nAlgebra > Roots\n> Factor it.\n>\n> $x^2$'
  );
});

test('several passages are numbered, each with its section', () => {
  const s = buildSeed({ subject: '', question: 'Compare', passages: [one, two], mode: 'sections' });
  assert.match(s, /^Compare\n\nThis is about 2 passages of another chat:/);
  assert.match(s, /\[1\] Algebra > Roots\n> Factor it\./);
  assert.match(s, /\[2\] Geometry\n> Draw\./);
  assert.match(s, /## Algebra\n\nFactor it\.\n\n---\n\n## Geometry\n\nDraw\.$/);
});

test('an answer or section shared by passages goes along once', () => {
  const s = buildSeed({ question: 'q', passages: [one, two], mode: 'answer' });
  assert.equal(s.split('# Guide').length, 2);
  const nested = { ...two, section: '## Algebra\n\nFactor it.\n\nMore.' };
  assert.equal(buildSeed({ question: 'q', passages: [one, nested], mode: 'sections' }).split('## Algebra').length, 2);
});

test('text never starts or ends with a line break, which an editor could take for Enter', () => {
  for (const mode of ['passages', 'sections', 'answer']) {
    const s = buildSeed({ question: '\n\n', passages: [{ text: 'a', path: [] }], mode });
    assert.equal(s, s.trim());
    assert.match(s, /^Please explain this\./);
  }
});

test('a sent message is matched to its question, edited or not', () => {
  const seed = buildSeed({ subject: 'Algebra', question: 'Why does completing the square work?', passages: [one], mode: 'sections' });
  assert.ok(looksLikeSeed(seed, seed));
  assert.ok(looksLikeSeed(seed.replace('Why does completing the square work?', 'Explain simply'), seed));
  assert.ok(!looksLikeSeed('Plan a trip to Lisbon in spring with good food', seed));
  assert.equal(wordCount('one  two\nthree'), 3);
});
