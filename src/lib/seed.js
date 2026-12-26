// Builds the text placed in the new window's message box.
(function (root, make) {
  const dep = typeof module === 'object' && module.exports ? require('./read.js') : root.RH;
  const api = make(dep);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function (read) {
  const MODES = ['passages', 'sections', 'answer'];

  // Drops repeats, and texts already inside a longer one.
  function distinct(items) {
    const kept = [];
    for (const it of items) {
      if (!it.text || kept.some((k) => k.text.includes(it.text))) continue;
      for (let i = kept.length - 1; i >= 0; i--) if (it.text.includes(kept[i].text)) kept.splice(i, 1);
      kept.push(it);
    }
    return kept;
  }

  // passages: [{ text, path: [headings], section, answer }]
  function buildSeed({ subject, question, passages, mode, from }) {
    const q = (question || '').trim() || 'Please explain this.';
    const one = passages.length === 1;
    const lines = [(subject ? subject.trim() + ': ' : '') + q];
    const source = from ? ' of another chat, "' + from + '"' : ' of another chat';
    lines.push(one ? 'This is about a passage' + source + ':' : 'This is about ' + passages.length + ' passages' + source + ':');
    passages.forEach((p, i) => {
      const where = (p.path || []).join(' > ');
      const label = [one ? '' : '[' + (i + 1) + ']', where].filter(Boolean).join(' ');
      lines.push((label ? label + '\n' : '') + read.quoteLines(p.text));
    });
    if (mode === 'sections') {
      const parts = distinct(passages.map((p) => ({ text: p.section })));
      if (parts.length) {
        lines.push(parts.length === 1 ? 'The section it comes from, for context:' : 'The sections they come from, for context:');
        lines.push(parts.map((p) => p.text).join('\n\n---\n\n'));
      }
    }
    if (mode === 'answer') {
      const parts = distinct(passages.map((p) => ({ text: p.answer })));
      if (parts.length) {
        lines.push(parts.length === 1 ? 'The whole answer it comes from, for context:' : 'The whole answers they come from, for context:');
        lines.push(parts.map((p) => p.text).join('\n\n---\n\n'));
      }
    }
    return lines.join('\n\n').trim();
  }

  const words = (s) => (s.match(/\S+/g) || []).length;

  // Is `message` the seed, perhaps edited before it was sent? Compares longer words only, since the
  // page may draw formulas and Markdown differently.
  function looksLikeSeed(message, seed) {
    const set = (s) => new Set((s.toLowerCase().match(/[\p{L}]{4,}/gu) || []));
    const want = set(seed);
    if (!want.size) return true;
    const got = set(message);
    let hit = 0;
    want.forEach((w) => got.has(w) && hit++);
    return hit / want.size >= 0.3;
  }

  return { SEED_MODES: MODES, buildSeed, wordCount: words, looksLikeSeed };
});
