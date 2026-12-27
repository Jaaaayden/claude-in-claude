// Builds every text that goes into a message box: a new side chat's question, passages added later,
// links between side chats, and takeaways for the main chat.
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

  // passages: [{ text, path: [headings], section, answer, chat }]
  // from: the chat's name. When passages come from several chats, each names its own (`chat`).
  function buildSeed({ subject, question, passages, mode, from }) {
    const q = (question || '').trim() || 'Please explain this.';
    const one = passages.length === 1;
    const lines = [(subject ? subject.trim() + ': ' : '') + q];
    const several = new Set(passages.map((p) => p.chat || from)).size > 1;
    const source = several ? ' of other chats' : from ? ' of another chat, "' + from + '"' : ' of another chat';
    lines.push(one ? 'This is about a passage' + source + ':' : 'This is about ' + passages.length + ' passages' + source + ':');
    passages.forEach((p, i) => {
      const where = [several ? p.chat || from : '', ...(p.path || [])].filter(Boolean).join(' > ');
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

  // Passages added to a side chat that is already open.
  function buildAddition(passages, from) {
    const lines = [passages.length === 1 ? 'Here is another passage to consider:' : 'Here are ' + passages.length + ' more passages to consider:'];
    passages.forEach((p, i) => {
      const where = [p.chat || from, ...(p.path || [])].filter(Boolean).join(' > ');
      lines.push([passages.length === 1 ? '' : '[' + (i + 1) + ']', where].filter(Boolean).join(' ') + '\n' + read.quoteLines(p.text));
    });
    return lines.join('\n\n').trim();
  }

  // Another side chat brought into this one. answer: its latest answer, or null to bring its passages.
  function buildLink({ subject, question, passages, answer }) {
    const name = 'my side chat "' + (subject || 'Untitled') + '"' + (question ? ' (' + question + ')' : '');
    if (answer) return 'For context, the latest answer in ' + name + ':\n\n' + read.quoteLines(answer);
    const what = passages.length === 1 ? 'the passage' : 'the ' + passages.length + ' passages';
    return ['For context, ' + what + ' behind ' + name + ':', ...passages.map((p) => ((p.path || []).join(' > ') + '\n' + read.quoteLines(p.text)).trim())].join('\n\n');
  }

  // A takeaway for the main chat's message box.
  const buildTakeaway = (subject, text) => 'From my side chat "' + (subject || 'Untitled') + '":\n\n' + read.quoteLines(text);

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

  return { SEED_MODES: MODES, buildSeed, buildAddition, buildLink, buildTakeaway, wordCount: words, looksLikeSeed };
});
