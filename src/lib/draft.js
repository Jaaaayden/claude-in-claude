// claude.ai keeps the unsent text of a new chat and shows it in the next new chat. So a side question
// that was never sent turns up again. These find our own text in a message box, and nothing else.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const SURE = 40; // letters and digits a text needs before it counts as ours: "Why?" could be anyone's
  const squash = (s) => (s || '').replace(/\s+/g, '');
  const letters = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

  // pieces: the box's text, one string per text node. text: what we once put in a box.
  // Returns { from: [piece, offset], to: [piece, offset after the last character], whole } or null.
  // It must be there word for word; line breaks may differ. Anything written or changed by the person
  // is outside the result. whole: the box holds nothing else.
  function findStray(pieces, text) {
    const want = squash(text);
    if (letters(want).length < SURE) return null;
    const at = [];
    let all = '';
    pieces.forEach((piece, p) => {
      for (let i = 0; i < piece.length; i++) {
        if (/\s/.test(piece[i])) continue;
        all += piece[i];
        at.push([p, i]);
      }
    });
    const start = all.indexOf(want);
    if (start < 0) return null;
    const [p, i] = at[start + want.length - 1];
    return { from: at[start], to: [p, i + 1], whole: want.length === all.length };
  }

  return { findStray, squash, letters };
});
