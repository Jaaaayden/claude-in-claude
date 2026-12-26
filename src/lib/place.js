// Where things go: new windows beside the current one, and our panel clear of the message box.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // from: the current window. screen: its usable area. n: how many side windows are open already.
  function placeWindow(from, screen, n) {
    const width = Math.min(560, screen.width);
    const height = Math.min(800, screen.height);
    const right = screen.left + screen.width;
    const step = (n % 6) * 32;
    let left;
    if (from.left + from.width + width <= right) left = from.left + from.width + step;
    else if (from.left - width >= screen.left) left = from.left - width - step;
    else left = right - width - step;
    return {
      left: Math.round(clamp(left, screen.left, right - width)),
      top: Math.round(clamp(from.top + step, screen.top, screen.top + screen.height - height)),
      width: Math.round(width),
      height: Math.round(height),
    };
  }

  // The part of the page our panel may use. box: the message box with its buttons, or null.
  function freeArea(view, box, width) {
    const top = 56; // below the page's own header
    const edge = 12;
    if (!box) return { top, bottom: view.height - 160 };
    if (view.width - box.right >= width + 2 * edge) return { top, bottom: view.height - edge };
    const above = { top, bottom: box.top - edge };
    const below = { top: box.bottom + edge, bottom: view.height - edge };
    const tall = (a) => a.bottom - a.top;
    return tall(above) >= 260 || tall(above) >= tall(below) ? above : below;
  }

  return { placeWindow, freeArea };
});
