const test = require('node:test');
const assert = require('node:assert/strict');
const { buildSeed, looksLikeSeed, wordCount, SUMMARY_ASK, isSummaryAsk } = require('../../src/lib/seed.js');

const one = { text: 'Factor it.\n\n$x^2$', path: ['Algebra', 'Roots'], section: '## Algebra\n\nFactor it.', answer: '# Guide\n\n## Algebra\n\nFactor it.\n\n## Geometry\n\nDraw.' };
const two = { text: 'Draw.', path: ['Geometry'], section: '## Geometry\n\nDraw.', answer: one.answer };

test('one passage, on its own', () => {
  assert.equal(
    buildSeed({ subject: 'Algebra', question: ' Why? ', passages: [one], mode: 'passages', from: 'Guide' }),
    'Why?\n\nFrom my chat "Guide", under "Algebra > Roots":\n\n> Factor it.\n>\n> $x^2$'
  );
  assert.match(buildSeed({ subject: 'My own name', question: 'Why?', passages: [one], mode: 'passages', from: 'Guide' }), /^My own name: Why\?/);
  // A heading that was selected itself, seen by Jayden on 2026-12-29.
  assert.equal(
    buildSeed({ subject: 'Where Rankin\u2019s bound could go', question: 'summarize', passages: [{ text: '## Where Rankin\u2019s bound could go', path: ['Where Rankin\u2019s bound could go'] }], mode: 'passages', from: 'Partial results' }),
    'summarize\n\nFrom my chat "Partial results":\n\n> ## Where Rankin\u2019s bound could go'
  );
});

test('several passages are numbered, each with its section', () => {
  const s = buildSeed({ subject: '', question: 'Compare', passages: [one, two], mode: 'sections' });
  assert.match(s, /^Compare\n\nFrom another chat:/);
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

const { buildAddition, buildLink, buildTakeaway } = require('../../src/lib/seed.js');

test('passages from several chats each name their chat', () => {
  const text = buildSeed({ subject: 'S', question: 'Q', mode: 'passages', from: 'Guide', passages: [{ text: 'a', path: ['X'], chat: 'Guide' }, { text: 'b', path: [], chat: 'Algebra' }] });
  assert.ok(text.includes('[1] Guide > X\n> a') && text.includes('[2] Algebra\n> b'));
});

test('what is added to an open side chat', () => {
  assert.equal(buildAddition([{ text: 'a\nb', path: ['X', 'Y'], chat: 'Guide' }], 'z'), 'Here is another passage to consider:\n\nGuide > X > Y\n> a\n> b');
  assert.match(buildAddition([{ text: 'a' }, { text: 'b' }], 'Guide'), /^Here are 2 more passages to consider:\n\n\[1\] Guide\n> a\n\n\[2\] Guide\n> b$/);
});

test('links and takeaways are labelled with their side chat', () => {
  const chat = { subject: 'Geometry', question: 'Why pi?', passages: [{ text: 'a', path: ['X'] }] };
  assert.equal(buildLink(chat), 'For context, the passage behind my side chat "Geometry" (Why pi?):\n\nX\n> a');
  assert.equal(buildLink({ ...chat, answer: 'Because' }), 'For context, the latest answer in my side chat "Geometry" (Why pi?):\n\n> Because');
  assert.equal(buildTakeaway('Geometry', 'pi'), 'From my side chat "Geometry":\n\n> pi');
});

const { cutChat, choices } = require('../../src/lib/seed.js');

test('only amounts of context that differ are offered', () => {
  // A reply without headings, so its section is all of it.
  assert.deepEqual(choices({ passages: 75, sections: 316, answer: 317, chat: 2100 }), { modes: ['passages', 'answer', 'chat'], first: 'answer' });
  assert.deepEqual(choices({ passages: 40, sections: 120, answer: 900, chat: 905 }), { modes: ['passages', 'sections', 'answer'], first: 'sections' });
  assert.deepEqual(choices({ passages: 60, sections: 62, answer: 64 }), { modes: ['passages'], first: 'passages' });
  assert.equal(choices({ passages: 60, sections: 5000, answer: 9000 }).first, 'passages', 'a huge one is not the default');
});

test('a whole chat goes along up to a size, and says what is left out', () => {
  const list = ['a', 'b', 'c', 'd', 'e'].map((x, i) => ({ role: i % 2 ? 'assistant' : 'user', text: x.repeat(10) }));
  assert.deepEqual(cutChat({ list, all: true }), { list: list.map((m) => ({ ...m, gap: false })), all: true });
  const cut = cutChat({ list, all: true }, ['b'.repeat(10)], 30);
  assert.deepEqual(cut.list.map((m) => [m.text[0], m.gap]), [['b', false], ['d', true], ['e', false]]);
  assert.equal(cut.all, false);
  const seed = (chat) => buildSeed({ question: 'q', passages: [{ text: 'x', path: [] }], mode: 'chat', chat });
  assert.match(seed(cut), /\n3 messages of that chat, for context \(the rest is left out\):\n\n\*\*Claude:\*\* b+\n\n---\n\n\[\.\.\.\]\n\n\*\*Claude:\*\* d+/);
  assert.match(seed(cutChat({ list, all: true })), /\nThat whole chat so far, for context:\n\n\*\*Me:\*\* a+/);
  assert.match(seed(cutChat({ list, all: false })), /\n5 messages of that chat/, 'what was not seen is not claimed');
});

test('the request for a summary is known, also changed by the person, and similar questions are not', () => {
  for (const yes of [SUMMARY_ASK, 'And one more thing.\n\n' + SUMMARY_ASK, SUMMARY_ASK.replace('3 lines', '5 lines'), 'Sum it up in one line, please', 'A short summary, please']) assert.ok(isSummaryAsk(yes), yes);
  for (const no of ['', 'What is this about, and what is the other side of the main result, in about 3 lines?', 'What is the sum of these?', 'Does the sum converge?\nI give up.', 'Only the result, please']) assert.ok(!isSummaryAsk(no), no);
});
