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

  // Where a card or a menu goes: at what it belongs to, right under it, or above it when there is more room.
  // What fits in neither place moves over it as far as needed: a card scrolls only when the area is too low.
  // by: the rect of that button or text. size: what it needs. area: what it stays inside. start: lined up on
  // the left, else on the right when that fits.
  // Text on the page (start) is not covered while there is room to its right or left.
  // Returns { left, top, width, height, origin }. origin: where it grows from.
  function placeBy(by, size, area, gap = 6, start = false) {
    const width = Math.min(size.width, area.right - area.left);
    const tall = Math.min(size.height, area.bottom - area.top);
    const below = area.bottom - by.bottom - gap;
    const above = by.top - gap - area.top;
    const down = tall <= below || below >= above;
    if (start && tall > Math.max(below, above)) {
      const side = [by.right + gap, by.left - gap - width].find((x) => x >= area.left && x + width <= area.right);
      if (side !== undefined) return { left: side, top: clamp(by.top, area.top, area.bottom - tall), width, height: tall, origin: side > by.left ? '0 50%' : '100% 50%' };
    }
    const top = clamp(down ? by.bottom + gap : by.top - gap - tall, area.top, area.bottom - tall);
    const end = !start && by.right - width >= area.left;
    return { left: clamp(end ? by.right - width : by.left, area.left, area.right - width), top, width, height: tall, origin: (end ? '100% ' : '0 ') + (down ? '0' : '100%') };
  }
  // The rect with a margin inside it.
  const inside = (r, by = 8) => ({ left: r.left + by, top: r.top + by, right: r.right - by, bottom: r.bottom - by });

  // The section of the window that holds the side chats. min, best, wide: width of a single one. side:
  // least width when they stand side by side. chat: what the main chat keeps. tight: a message box
  // narrower than this is too cramped to type in, and `read` is what it keeps beside two columns. pane:
  // least height of one. bar: the row of tabs on top. gutter: left and right of the main text, for our
  // markers.
  const PANEL = { min: 340, best: 460, wide: 680, side: 360, chat: 560, tight: 380, read: 460, pane: 300, bar: 40, gutter: 30, most: 4 };

  // How many can be stacked in a window this high.
  const rowsIn = (viewHeight) => clamp(Math.floor((viewHeight - PANEL.bar) / PANEL.pane), 1, 3);

  // How `n` side chats fit beside the chat. They stand side by side if the chat keeps enough room, else
  // they are stacked. claude.ai opens a panel of its own on the right, e.g. for an artifact: then ours
  // gets narrower, and if the chat is still cramped, ours covers that panel instead. It also covers when
  // the page does not move aside.
  // The main text goes to the left: claude.ai centres it, so the space it leaves on both sides is given
  // to the side chats, and what they do not want stays free next to them.
  // column: the width the person chose for one, or null. rows: the most that can be stacked. stacked:
  // never side by side.
  // measure(width): makes room for that width (0: none) and returns the message box, or null.
  // Returns { side: 'beside' | 'over', width, cols, dim }. dim: the chat itself is covered, so it needs a
  // way back. The page is left as the result needs it.
  function sharePanel(viewWidth, chosen, measure, { n = 1, rows = 3, stacked = false } = {}) {
    const column = chosen || PANEL.best;
    const spare = viewWidth - PANEL.chat;
    const least = Math.ceil(n / rows);
    const least1 = (cols) => cols * (cols > 1 ? PANEL.side : PANEL.min);
    const free = (width) => viewWidth - width + 4;
    if (spare >= PANEL.min) {
      for (let cols = stacked ? least : Math.min(n, rows > 1 ? 2 : 3); cols >= 1; cols--) {
        if (least1(cols) > spare) continue;
        for (const width of new Set([Math.round(clamp(cols * column, least1(cols), spare)), least1(cols)])) {
          const box = measure(width);
          if (!box) return { side: 'beside', width, cols, dim: false };
          if (box.right > free(width) || box.right - box.left < (cols > 1 ? PANEL.read : PANEL.tight)) continue;
          return { side: 'beside', width: toLeft(width, cols * (chosen || PANEL.wide), box), cols, dim: false };
        }
      }
    }
    // `box` stands in the middle of its part of the page. Takes the space beside it, if the box really
    // moves over without getting narrower. most: how wide the side chats may get.
    function toLeft(width, most, box) {
      const start = box.left + box.right - (viewWidth - width); // where that part begins
      const extra = Math.floor(2 * (box.left - start - PANEL.gutter));
      if (start < -4 || extra < 16) return width;
      const now = measure(width + extra);
      if (now && Math.abs(now.right - now.left - (box.right - box.left)) < 3 && now.right <= free(width + extra)) return Math.round(Math.max(width, Math.min(width + extra, most)));
      measure(width);
      return width;
    }
    const box = measure(0);
    const width = Math.round(clamp(column, Math.min(PANEL.min, viewWidth - 56), viewWidth - 56));
    return { side: 'over', width, cols: 1, dim: spare < PANEL.min || (!!box && box.right > free(width)) };
  }

  // Which column each of n goes in, in order: [0, 1, 1] for three in two columns.
  function spread(n, cols) {
    const out = [];
    for (let c = 0, left = n; c < cols; c++) {
      const here = Math.floor(left / (cols - c));
      for (let i = 0; i < here; i++) out.push(c);
      left -= here;
    }
    return out;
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

  return { placeWindow, placeBy, inside, freeArea, rowsIn, sharePanel, spread, stackMarkers, PANEL };
});
