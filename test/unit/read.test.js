const test = require('node:test');
const assert = require('node:assert/strict');
const katex = require('katex');
const { parse } = require('./dom.js');
const { toText, flatten, sectionAt } = require('../../src/lib/read.js');
const { chats } = require('../mock/guide.js');

const tex = (s, opts) => katex.renderToString(s, opts);

test('a formula comes through once, as TeX', () => {
  const src = 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}';
  assert.equal(toText(parse('<p>So ' + tex('a < b') + ' holds.</p>')), 'So $a < b$ holds.');
  assert.equal(toText(parse(tex(src, { displayMode: true }))), '$$' + src + '$$');
  assert.equal(flatten(parse('<p>So ' + tex(src) + '</p>')).text.trim(), 'So $' + src + '$');
});

test('without a TeX note, one drawing of the formula is read, not both', () => {
  assert.equal(toText(parse(tex('a+b', { output: 'html' }))), '$a+b$');
  const noNote = tex('a+b').replace(/<annotation.*?<\/annotation>/, '');
  assert.equal(toText(parse(noNote)), '$a+b$');
});

test('lists, tables, code and quotes keep their shape', () => {
  const html =
    '<h2>Rules</h2><ol start="3"><li>One</li><li>Two<ul><li>Inner</li></ul></li></ol>' +
    '<table><thead><tr><th>f</th><th>g</th></tr></thead><tbody><tr><td>1</td><td><code>x|y</code></td></tr></tbody></table>' +
    '<pre><code class="language-py">if a:\n\n\n    b()\n</code></pre><blockquote><p>Said</p></blockquote>';
  assert.equal(
    toText(parse(html)),
    '## Rules\n\n3. One\n4. Two\n   - Inner\n\n| f | g |\n| --- | --- |\n| 1 | `x|y` |\n\n```py\nif a:\n\n\n    b()\n```\n\n> Said'
  );
});

test('when a message came is left out, a time in the text stays', () => {
  const html = '<div><p>Meet at <b>10:02 AM</b>.</p><ul><li><span>9:30</span></li></ul><div><span>10:02 AM</span></div><div><span>just now</span></div><div><time>2 minutes ago</time></div></div>';
  assert.equal(toText(parse(html)), 'Meet at 10:02 AM.\n\n- 9:30');
  assert.equal(flatten(parse(html)).text.trim(), 'Meet at 10:02 AM. 9:30');
});

test('buttons, hidden labels and the message box are left out', () => {
  const html = '<h2 class="x sr-only">Claude responded</h2><p>Text</p><button>Copy</button><div contenteditable="true"><p>draft</p></div>';
  assert.equal(toText(parse(html)), 'Text');
  assert.equal(flatten(parse(html)).text.trim(), 'Text');
  assert.equal(flatten(parse(html)).headings.length, 0);
});

test('flat text maps back to its nodes', () => {
  const flat = flatten(parse('<p>  one\n two</p><p>three</p>'));
  assert.equal(flat.text, 'one two three ');
  const seg = flat.segs[1];
  assert.equal(seg.node.nodeValue.slice(seg.offs[0], seg.offs.at(-1) + 1), 'three');
  const first = flat.segs[0];
  assert.equal(first.node.nodeValue[first.offs[flat.text.indexOf('t')]], 't');
});

test('the nearest heading, its parents and its extent', () => {
  const flat = flatten(parse('<p>Intro</p><h2>Algebra</h2><p>A</p><h3>Roots</h3><p>B</p><p><strong>Tip</strong></p><p>C</p><h2>Geometry</h2><p>D</p>'));
  const at = (s) => sectionAt(flat, flat.text.indexOf(s));
  assert.deepEqual(at('B').path, ['Algebra', 'Roots']);
  assert.deepEqual(at(' C').path, ['Algebra', 'Roots', 'Tip']);
  assert.equal(at('Intro').title, '');
  const a = sectionAt(flat, flat.text.indexOf('A ', 14));
  assert.equal(a.title, 'Algebra');
  assert.equal(flat.text.slice(a.from, a.to), 'Algebra A Roots B Tip C ');
});

test('the study guide has its three sections', () => {
  const flat = flatten(parse(chats['aaaa1111-study-guide'].messages[1].html));
  assert.deepEqual(flat.headings.map((h) => h.title), ['Algebra', 'Geometry', 'Calculus']);
  assert.ok(flat.text.includes('$$a^2 + b^2 = c^2$$'));
});

test('one given element is left out, e.g. the hidden first line of an answer', () => {
  const el = parse('<h2 class="x">Claude responded: Hello</h2><h3>Hello</h3><p>World</p>');
  const lead = el.childNodes[0];
  assert.equal(toText(el, lead), '### Hello\n\nWorld');
  const flat = flatten(el, lead);
  assert.equal(flat.text.trim(), 'Hello World');
  assert.deepEqual(flat.headings.map((x) => x.title), ['Hello']);
  assert.ok(toText(el).includes('Claude responded'), 'and only when asked');
});

test('a message the person typed keeps its line breaks and indents', () => {
  const code = 'Why does this fail?\n\ndef f(x):\n    return  x';
  assert.equal(toText(parse('<p>' + code + '</p>'), null, true), code);
  assert.equal(toText(parse('<p>' + code + '</p>')), 'Why does this fail? def f(x): return x', 'in an answer they are only layout');
});
