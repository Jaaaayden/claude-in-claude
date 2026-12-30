// The demo chat: a study guide with three parts, then enough later messages to push it off screen.
const katex = require('katex');
const t = (tex, displayMode = false) => katex.renderToString(tex, { displayMode, throwOnError: true });
const p = (s) => '<p>' + s + '</p>';

const guide = [
  p('Here is a study guide in three parts. Work through one part at a time.'),
  '<h2>Algebra</h2>',
  p('A quadratic has the form ' + t('ax^2 + bx + c = 0') + ' with ' + t('a \\neq 0') + '.'),
  '<ul><li>Factor when the roots are whole numbers, e.g. ' + t('x^2 + 5x + 6 = (x+2)(x+3)') + '.</li>' +
    '<li>Otherwise complete the square: add ' + t('\\left(\\frac{b}{2a}\\right)^2') + ' to both sides.</li>' +
    '<li>The discriminant ' + t('b^2 - 4ac') + ' tells you how many real roots there are.</li></ul>',
  p('Every quadratic is solved by the quadratic formula:'),
  t('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', true),
  '<h2>Geometry</h2>',
  p('In a right triangle with legs ' + t('a') + ', ' + t('b') + ' and hypotenuse ' + t('c') + ':'),
  t('a^2 + b^2 = c^2', true),
  '<ol><li>An angle inscribed in a circle is half the central angle on the same arc.</li>' +
    '<li>So every angle inscribed in a semicircle is a right angle.</li>' +
    '<li>The area of a circle is ' + t('\\pi r^2') + '.</li></ol>',
  '<h2>Calculus</h2>',
  p('The derivative is the limit of the slope of a secant line:'),
  t("f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}", true),
  p('The chain rule says ' + t("(f \\circ g)'(x) = f'(g(x))\\, g'(x)") + '. Work from the outside in.'),
  '<table><thead><tr><th>Function</th><th>Derivative</th></tr></thead><tbody><tr><td>' + t('x^n') + '</td><td>' + t('n x^{n-1}') +
    '</td></tr><tr><td>' + t('\\sin x') + '</td><td>' + t('\\cos x') + '</td></tr></tbody></table>',
  '<pre><code class="language-python">def slope(f, x, h=1e-6):\n    return (f(x + h) - f(x)) / h\n</code></pre>',
].join('');

const drills = ['factoring', 'triangles', 'circles', 'limits', 'the chain rule', 'word problems', 'graphs', 'proofs'];
const later = drills.flatMap((d, i) => [
  { role: 'user', html: p('Give me practice on ' + d + '.') },
  {
    role: 'assistant',
    html: '<h3>Practice: ' + d + '</h3>' + p('Set ' + (i + 1) + ' has four problems on ' + d + '. Do them without notes first.') +
      '<ol>' + [1, 2, 3, 4].map((n) => '<li>Problem ' + (i * 4 + n) + ': work out ' + t('x^2 + ' + (i + n) + 'x + ' + i * n) + ' for ' + t('x = ' + n) + ' and explain each step in a sentence.</li>').join('') + '</ol>' +
      p('Check each result by putting it back into the original expression.'),
  },
]);

const chats = {
  'aaaa1111-study-guide': {
    title: 'Math study guide',
    messages: [{ role: 'user', html: p('Make me a math study guide: algebra, geometry, calculus.') }, { role: 'assistant', html: guide }, ...later],
  },
  'cccc3333-trip-plan': {
    title: 'Trip plan',
    messages: [{ role: 'user', html: p('Plan two days in Lisbon.') }, { role: 'assistant', html: '<h2>Day one</h2>' + p('Start in Alfama before the heat, then take the tram up to the castle.') + '<h2>Day two</h2>' + p('Take the train to Sintra early, and book the palace ahead.') }],
  },
};

// An answer as claude.ai draws it since December 2026: cells with much air, links to sources, and the time
// it came at its end, in wrappers of its own.
const source = (label, href) => ` <span class="chip"><a href="${href}" target="_blank"><span>${label}</span></a></span>`;
chats['ffff6666-harness'] = {
  title: 'Partial results in AI harness repos',
  messages: [{ role: 'user', html: p('Compare the repos.') }, {
    role: 'assistant',
    html: p('Here is how they compare.' + source('github.com', 'https://github.com/agenticsnz/unsorry')) +
      '<table class="airy"><thead><tr><th>Project</th><th>Forks</th><th>Last push</th></tr></thead><tbody>' +
      [['unsorry', '36', 'Jul 21'], ['LEAP', '35', 'Aug 17'], ['Archon', '3' + source('github.com', 'https://github.com/x/archon'), 'not found'], ['Horizon', '-', '-']].map((r) => '<tr>' + r.map((c) => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody></table>' +
      p('For your harness, these star counts are too small to say much about quality.') + p('Use Archon as the reference for session journals.' + source('arxiv', 'https://arxiv.org/abs/2605.1')),
    foot: '<div class="foot"><div><span><span>7:33 AM</span></span></div></div>',
  }],
};

// A long answer with code and a formula. lines: its text as Markdown, without the empty lines.
const code = ['def slope(f, x, h=1e-6):', '    if h == 0:', '        raise ValueError("h  is  zero")', '    return (f(x + h) - f(x)) / h  # a < b && c > d'];
const formula = 'f\'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}';
const part = (n) => 'Slopes, part ' + n + ' of 40: a secant line gets closer to the tangent, step by step, and its slope with it.';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LONG = {
  code,
  start: 'Slopes, part 1 of 40',
  end: 'That is the end of slopes.',
  html: Array.from({ length: 40 }, (_, i) => p(part(i + 1)) + (i === 9 ? '<pre><code class="language-python">' + esc(code.join('\n')) + '\n</code></pre>' : i === 19 ? t(formula, true) : '')).join('') + p('That is the end of slopes.'),
  lines: Array.from({ length: 40 }, (_, i) => [part(i + 1), ...(i === 9 ? ['```python', ...code, '```'] : i === 19 ? ['$$' + formula + '$$'] : [])]).flat().concat('That is the end of slopes.'),
};

// Canned answers, picked by a word in the question.
function answer(text) {
  if (/^Sum up/.test(text)) return p('Half of b squared is what turns the left side into a perfect square.') + p('It gives ' + t('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}') + '.') + p('It works for every quadratic.');
  if (/LONG answer/.test(text.split('\n')[0])) return LONG.html;
  if (/completing the square|half of b/i.test(text)) {
    return '<h3>Half of b</h3>' + p('Expanding ' + t('(x + k)^2') + ' gives ' + t('x^2 + 2kx + k^2') + ', so ' + t('k') + ' must be half the middle coefficient.');
  }
  if (/semicircle|inscribed/i.test(text.split('\n')[0])) {
    return '<h3>Why a semicircle gives a right angle</h3>' + p('The arc is ' + t('180^\\circ') + ', and the inscribed angle is half of it: ' + t('90^\\circ') + '.');
  }
  return '<h3>Where the formula comes from</h3>' + p('Start from ' + t('ax^2 + bx + c = 0') + ' and divide by ' + t('a') + '.') +
    '<h3>Completing the square</h3>' + p('Add the square of half the middle coefficient to both sides. The left side becomes a perfect square.') +
    t('\\left(x + \\frac{b}{2a}\\right)^2 = \\frac{b^2 - 4ac}{4a^2}', true) + p('Take square roots, and solve for ' + t('x') + '.');
}

module.exports = { chats, answer, LONG };
