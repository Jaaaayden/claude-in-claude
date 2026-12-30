// Builds every text that goes into a message box: a new side chat's question, passages added later,
// links between side chats, and takeaways for the main chat.
(function (root, make) {
  const dep = typeof module === 'object' && module.exports ? require('./read.js') : root.RH;
  const api = make(dep);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function (read) {
  const MODES = ['passages', 'sections', 'answer', 'chat'];
  const MOST = 40000; // characters of a whole chat that go along: about 15,000 tokens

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

  const bare = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  // passages: [{ text, path: [headings], section, answer, chat }]
  // from: the chat's name. When passages come from several chats, each names its own (`chat`).
  // chat: for the mode 'chat', what cutChat returns.
  function buildSeed({ subject, question, passages, mode, from, chat }) {
    const q = (question || '').trim() || 'Please explain this.';
    const one = passages.length === 1;
    // Nothing twice: a name that is also the heading or the passage itself, and a heading that is the passage.
    const path = (p) => (p.path || []).filter((h) => bare(h) !== bare(p.text));
    const named = subject && !passages.some((p) => [p.text, ...(p.path || [])].some((t) => bare(t) === bare(subject)));
    const lines = [(named ? subject.trim() + ': ' : '') + q];
    const several = new Set(passages.map((p) => p.chat || from)).size > 1;
    const under = one && path(passages[0]).length ? ', under "' + path(passages[0]).join(' > ') + '"' : '';
    lines.push((several ? 'From other chats' : from ? 'Subchat of "' + from + '"' : 'From another chat') + under + ':');
    passages.forEach((p, i) => {
      const where = one ? '' : [several ? p.chat || from : '', ...path(p)].filter(Boolean).join(' > ');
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
    if (mode === 'chat' && chat && chat.list.length) {
      const n = chat.list.length;
      lines.push(chat.all ? 'That whole chat so far, for context:' : (n === 1 ? 'One message' : n + ' messages') + ' of that chat, for context (the rest is left out):');
      lines.push(chat.list.map((m) => (m.gap ? '[...]\n\n' : '') + (m.role === 'user' ? '**Me:** ' : '**Claude:** ') + m.text).join('\n\n---\n\n'));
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

  // What of a chat goes along: the messages that hold the passages, then the newest ones that still fit.
  // list: [{ role, text }] in order. all: is that the whole chat? near: texts of the messages asked about.
  // Returns { list, all }, where `gap` marks a message with something left out before it.
  function cutChat({ list, all }, near = [], most = MOST) {
    const take = new Set();
    let size = 0;
    const add = (i) => {
      if (take.has(i)) return true;
      if (size && size + list[i].text.length > most) return false;
      size += list[i].text.length;
      take.add(i);
      return true;
    };
    list.forEach((m, i) => near.includes(m.text) && add(i));
    for (let i = list.length - 1; i >= 0 && add(i); i--);
    const kept = [...take].sort((a, b) => a - b);
    return { list: kept.map((i, k) => ({ ...list[i], gap: k > 0 && kept[k - 1] !== i - 1 })), all: all && kept.length === list.length };
  }

  // Which amounts of context are worth offering. sizes: { mode: words }, in the order of MODES. Two that
  // are nearly the same are one choice, by the name that says best what it is: the selection, else the
  // whole reply.
  function choices(sizes) {
    const same = (a, b) => b - a < Math.max(12, b * 0.12);
    const out = [];
    for (const m of MODES) {
      if (!(m in sizes)) continue;
      const last = out[out.length - 1];
      if (!last || !same(sizes[last], sizes[m])) out.push(m);
      else if (last === 'sections' && m === 'answer') out[out.length - 1] = m;
    }
    const first = ['sections', 'answer'].find((m) => out.includes(m));
    return { modes: out, first: first && sizes[first] <= 1500 ? first : 'passages' };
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

  // Put into a side chat's box, for the person to send. Its answer then goes to the main chat.
  const SUMMARY_ASK = 'Sum up what this side chat found in about 3 lines, for use in my main chat. Only the result, without an introduction.';

  // Is this message that request? As it was, or as the person changed it, e.g. "Sum it up in one line, please".
  function isSummaryAsk(message) {
    const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    return plain(message).includes(plain(SUMMARY_ASK)) || /\bsum\b[^.?!\n]{0,40}\bup\b|\bsummar(y|i[sz]e)\b/i.test(message);
  }

  // What a side chat is called in Claude's own list, so that it is found by its main chat there.
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '\u2026' : s);
  const shortMain = (main) => cut((main || '').trim() || 'a chat', 40);
  const listName = (main, subject) => 'Subchat of ' + shortMain(main) + ': ' + cut((subject || '').trim() || 'Untitled', 50);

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

  return { SEED_MODES: MODES, SEED_MOST: MOST, cutChat, choices, buildSeed, buildAddition, buildLink, buildTakeaway, SUMMARY_ASK, isSummaryAsk, listName, shortMain, wordCount: words, looksLikeSeed };
});
