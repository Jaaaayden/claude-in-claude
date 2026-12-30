// Finds a stored passage again by its words plus the words around it. Never guesses: a passage that
// is gone, or that could be in two places, is reported as such.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const AROUND = 48; // characters kept on each side
  const ENOUGH = 0.5; // share of the surroundings that must still match
  const LONG = 60; // a quote this long identifies itself if it occurs once
  const TIE = 0.05;

  // Null when the span holds only spaces.
  function makeAnchor(text, from, to) {
    while (from < to && text[from] === ' ') from++;
    while (to > from && text[to - 1] === ' ') to--;
    if (from >= to) return null;
    return {
      quote: text.slice(from, to),
      prefix: text.slice(Math.max(0, from - AROUND), from),
      suffix: text.slice(to, to + AROUND),
    };
  }

  const same = (a, b) => a.quote === b.quote && a.prefix === b.prefix && a.suffix === b.suffix;

  function shareBefore(text, at, prefix) {
    if (!prefix.trim()) return text.slice(0, at).trim() ? 0.5 : 1;
    let n = 0;
    while (n < prefix.length && text[at - 1 - n] === prefix[prefix.length - 1 - n]) n++;
    return n / prefix.length;
  }
  function shareAfter(text, at, suffix) {
    if (!suffix.trim()) return text.slice(at).trim() ? 0.5 : 1;
    let n = 0;
    while (n < suffix.length && text[at + n] === suffix[n]) n++;
    return n / suffix.length;
  }

  // texts: the flat text of each message on the page.
  // Returns { status: 'found', index, from, to, score } or { status: 'missing' | 'ambiguous', count }.
  function findAnchor(texts, anchor) {
    const hits = [];
    texts.forEach((text, index) => {
      let at = text.indexOf(anchor.quote);
      while (at !== -1) {
        const to = at + anchor.quote.length;
        const score = (shareBefore(text, at, anchor.prefix) + shareAfter(text, to, anchor.suffix)) / 2;
        hits.push({ index, from: at, to, score });
        at = text.indexOf(anchor.quote, at + 1);
      }
    });
    hits.sort((a, b) => b.score - a.score);
    const best = hits[0];
    const sure = best && (best.score >= ENOUGH || (hits.length === 1 && anchor.quote.length >= LONG));
    if (!sure) return { status: 'missing', count: hits.length };
    const tied = hits.filter((h) => best.score - h.score < TIE);
    if (tied.length > 1) return { status: 'ambiguous', count: tied.length };
    return { status: 'found', ...best };
  }

  return { makeAnchor, findAnchor, sameAnchor: same };
});
