const test = require('node:test');
const assert = require('node:assert/strict');
const { placeWindow, freeArea, rowsIn, sharePanel, spread, stackMarkers } = require('../../src/lib/place.js');
const { keyName, keyProblem, defaultKeys, mergeKeys, actionFor, keyLabel } = require('../../src/lib/keys.js');

const screen = { left: 0, top: 0, width: 1920, height: 1040 };

test('a new window goes beside the current one when there is room, and always fits the screen', () => {
  assert.equal(placeWindow({ left: 0, top: 0, width: 1200, height: 900 }, screen, 0).left, 1200);
  assert.equal(placeWindow({ left: 800, top: 0, width: 1120, height: 900 }, screen, 0).left, 240);
  for (const s of [screen, { left: -1280, top: 40, width: 1280, height: 700 }, { left: 0, top: 0, width: 500, height: 500 }]) {
    for (let n = 0; n < 9; n++) {
      const w = placeWindow({ left: s.left, top: s.top, width: s.width, height: s.height }, s, n);
      assert.ok(w.left >= s.left && w.top >= s.top && w.left + w.width <= s.left + s.width && w.top + w.height <= s.top + s.height);
    }
  }
});

test('the panel stays off the message box', () => {
  const clear = (a, box) => a.bottom <= box.top || a.top >= box.bottom;
  const low = { top: 640, bottom: 745, left: 384, right: 1104 };
  assert.ok(clear(freeArea({ width: 1258, height: 762 }, low, 340), low));
  const mid = { top: 200, bottom: 300, left: 10, right: 550 };
  assert.ok(clear(freeArea({ width: 560, height: 760 }, mid, 340), mid));
  assert.equal(freeArea({ width: 1900, height: 900 }, { ...low, right: 1300 }, 340).bottom, 888);
});

// A page whose chat column is `side` wide on the left, and whose own right-hand panel takes a share of
// the rest. moves: whether it follows the room we make.
const page = (view, { side = 230, own = 0, moves = true } = {}) => {
  const calls = [];
  const measure = (width) => {
    calls.push(width);
    const room = view - (moves && width ? width : 0) - side;
    const chat = room * (1 - own);
    const box = Math.min(720, chat - 32);
    return { left: side + (chat - box) / 2, right: side + (chat + box) / 2 };
  };
  return { measure, calls };
};

const share = (view, wanted, shape, more) => {
  const p = page(view, shape);
  return { ...sharePanel(view, wanted, p.measure, more), left: p.calls.at(-1) };
};

test("one side chat: beside the chat, narrower next to claude.ai's own panel, else over it", () => {
  // The main text goes to the left, and the space it left on both sides goes to the side chat.
  assert.deepEqual(share(1600, null), { side: 'beside', width: 590, cols: 1, dim: false, left: 590 });
  assert.deepEqual(share(1920, null), { side: 'beside', width: 680, cols: 1, dim: false, left: 910 }, 'as wide as reads well, no wider');
  assert.deepEqual(share(1600, 460), { side: 'beside', width: 460, cols: 1, dim: false, left: 590 }, 'the width that was chosen');
  assert.deepEqual(share(1280, null), { side: 'beside', width: 460, cols: 1, dim: false, left: 460 }, 'nothing to spare');
  assert.deepEqual(share(1480, 460, { own: 0.5 }), { side: 'beside', width: 340, cols: 1, dim: false, left: 340 });
  // Too cramped even then: cover their panel. The chat, on the left half, stays in sight.
  assert.deepEqual(share(1280, 460, { own: 0.5 }), { side: 'over', width: 460, cols: 1, dim: false, left: 0 });
  // The page does not move at all, or the window is narrow: the chat is covered, so offer a way back.
  assert.deepEqual(share(1280, 460, { moves: false }), { side: 'over', width: 460, cols: 1, dim: true, left: 0 });
  assert.deepEqual(share(700, 460), { side: 'over', width: 460, cols: 1, dim: true, left: 0 });
  for (const w of [320, 480, 700, 899]) assert.ok(share(w, 2000).width <= w - 56);
  // No message box on this page: nothing to protect.
  assert.equal(sharePanel(1280, 460, () => null).side, 'beside');
});

test('several: side by side while the chat keeps enough room, else stacked', () => {
  const how = (view, n, more, shape) => { const { side, cols, width } = share(view, 460, shape, { n, ...more }); return [side, cols, width]; };
  assert.deepEqual(how(1920, 2), ['beside', 2, 920]);
  assert.deepEqual(how(1536, 2), ['beside', 2, 720], 'narrower ones first');
  assert.deepEqual(how(1280, 2), ['beside', 1, 460], 'no room for two next to each other');
  assert.deepEqual(how(1920, 3), ['beside', 2, 920], 'boxes, not strips');
  assert.deepEqual(how(1920, 3, { rows: 1 }), ['beside', 3, 1080]);
  assert.deepEqual(how(1920, 2, { stacked: true }), ['beside', 1, 460]);
  assert.deepEqual(how(1920, 4, { stacked: true, rows: 3 }), ['beside', 2, 920], 'four do not fit in one stack');
  assert.deepEqual(how(700, 3), ['over', 1, 460]);
  assert.deepEqual([950, 690, 500, 300].map(rowsIn), [3, 2, 1, 1]);
  assert.deepEqual([spread(3, 2), spread(4, 2), spread(2, 3), spread(3, 1)], [[0, 1, 1], [0, 0, 1, 1], [1, 2], [0, 0, 0]]);
});

test('markers keep their order and never cover each other', () => {
  assert.deepEqual(stackMarkers([100, 300, 105, 100], 24), [100, 300, 148, 124]);
  assert.deepEqual(stackMarkers([]), []);
});

const ev = (key, mods = '', code = 'Key' + key.toUpperCase()) => ({ key, code, altKey: mods.includes('a'), ctrlKey: mods.includes('c'), shiftKey: mods.includes('s'), metaKey: false });

test('keys are named the same on every layout', () => {
  assert.equal(keyName(ev('a', 'a')), 'Alt+A');
  assert.equal(keyName(ev('\u00e5', 'a', 'KeyA')), 'Alt+A'); // Option+A on a Mac
  assert.equal(keyName(ev('Q', 'cs')), 'Ctrl+Shift+Q');
  assert.equal(keyName(ev('Alt', 'a', 'AltLeft')), null);
  assert.equal(keyName(ev('a')), 'A');
});

test('the defaults clash with nothing known, and clashes are explained', () => {
  const now = defaultKeys();
  for (const id in now) assert.equal(keyProblem(now[id], id, now), null);
  assert.match(keyProblem('Alt+D', 'add', now), /Chrome/);
  assert.match(keyProblem('Ctrl+K', 'add', now), /claude\.ai/);
  assert.match(keyProblem('Alt+Q', 'add', now), /already does/);
  assert.match(keyProblem('A', 'add', now), /Start with/);
  assert.match(keyProblem('Alt+3', 'add', now), /already does: side chat by number/);
  assert.match(keyProblem('Alt+N', 'nth', now), /End with a digit/);
  assert.equal(keyProblem('Alt+Shift+1', 'nth', now), null);
});

test('one numbered hotkey stands for nine keys', () => {
  const now = defaultKeys();
  assert.deepEqual(actionFor('Alt+7', now), { id: 'nth', n: 7 });
  assert.deepEqual(actionFor('Alt+A', now), { id: 'add' });
  assert.equal(actionFor('Alt+0', now), null);
  assert.equal(actionFor(null, now), null);
  assert.equal(keyLabel('nth', now), 'Alt+1 to 9');
});

test('hotkeys set in version 0.1 win over new defaults', () => {
  const now = mergeKeys({ add: 'Alt+A', ask: 'Alt+Q', map: 'Alt+W' });
  assert.equal(now.map, 'Alt+W');
  assert.equal(now.into, '', 'its default was already taken');
  assert.equal(keyLabel('into', now), 'Not set');
  assert.equal(now.source, 'Alt+S');
  assert.equal(actionFor('Alt+W', now).id, 'map');
  assert.deepEqual(mergeKeys(undefined), defaultKeys());
});
