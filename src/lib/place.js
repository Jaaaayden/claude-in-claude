// Where things go: the panel, the cards, the markers, and a popped-out window.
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

  // The part of the page our cards may use. box: the message box with its buttons, or null.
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

  // tight: a message box narrower than this is too cramped to type in.
  const PANEL = { min: 340, best: 460, chat: 560, edge: 8, tight: 380 };

  // How wide the panel is, and whether the chat column moves aside ('beside') or is covered ('over').
  // wanted: the width the person last chose. An overlay always leaves a strip of the chat to click.
  function panelSize(viewWidth, wanted = PANEL.best) {
    const spare = viewWidth - PANEL.chat - 2 * PANEL.edge;
    if (spare >= PANEL.min) return { side: 'beside', width: Math.round(clamp(wanted, PANEL.min, spare)) };
    return { side: 'over', width: Math.round(clamp(wanted, Math.min(PANEL.min, viewWidth - 56), viewWidth - 56)) };
  }

  // The same, but looking at how the page takes it. claude.ai opens a panel of its own on the right,
  // e.g. for an artifact: then ours gets narrower, and if the chat is still cramped, ours covers that
  // panel instead. It also covers when the page does not move aside.
  // measure(width): makes room for a panel that wide (0: none) and returns the message box, or null.
  // Returns { side, width, dim }. dim: the chat itself is covered, so it needs a way back.
  // The page is left as the result needs it.
  function sharePanel(viewWidth, wanted, measure) {
    const size = panelSize(viewWidth, wanted);
    const free = (width) => viewWidth - width - 2 * PANEL.edge + 4;
    if (size.side === 'beside') {
      for (const width of new Set([size.width, PANEL.min])) {
        const box = measure(width);
        if (!box || (box.right <= free(width) && box.right - box.left >= PANEL.tight)) return { side: 'beside', width, dim: false };
      }
      const box = measure(0);
      return { side: 'over', width: size.width, dim: !!box && box.right > free(size.width) };
    }
    measure(0);
    return { ...size, dim: true };
  }

  // Tops for markers of height `size`, in order, so that none cover each other.
  function stackMarkers(tops, size = 24) {
    const order = tops.map((top, i) => [top, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    let free = -Infinity;
    for (const [top, i] of order) {
      out[i] = Math.max(top, free);
      free = out[i] + size;
    }
    return out;
  }

  return { placeWindow, freeArea, panelSize, sharePanel, stackMarkers, PANEL };
});
