const test = require('node:test');
const assert = require('node:assert/strict');
const { placeWindow, freeArea, panelSize, sharePanel, stackMarkers } = require('../../src/lib/place.js');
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

test('the panel stands beside the chat when both fit, else covers it and leaves a strip', () => {
  assert.deepEqual(panelSize(1280), { side: 'beside', width: 460 });
  assert.deepEqual(panelSize(1280, 900), { side: 'beside', width: 704 });
  assert.deepEqual(panelSize(1280, 10), { side: 'beside', width: 340 });
  assert.deepEqual(panelSize(916, 460), { side: 'beside', width: 340 });
  assert.equal(panelSize(915).side, 'over');
  for (const w of [320, 480, 700, 915]) assert.ok(panelSize(w, 2000).width <= w - 56 && panelSize(w, 1).width > 0);
});

// A page whose chat column is `side` wide on the left, and whose own right-hand panel takes a share of
// the rest. moves: whether it follows the room we make.
const page = (view, { side = 230, own = 0, moves = true } = {}) => {
  const calls = [];
  const measure = (width) => {
    calls.push(width);
    const room = view - (moves && width ? width + 16 : 0) - side;
    const chat = room * (1 - own);
    const box = Math.min(720, chat - 32);
    return { left: side + (chat - box) / 2, right: side + (chat + box) / 2 };
  };
  return { measure, calls };
};

test("claude.ai's own panel: ours gets narrower first, then covers it, and dims the chat only if it covers that", () => {
  const share = (view, wanted, shape) => {
    const p = page(view, shape);
    return { ...sharePanel(view, wanted, p.measure), left: p.calls.at(-1) };
  };
  assert.deepEqual(share(1600, 460), { side: 'beside', width: 460, dim: false, left: 460 });
  // Half of it taken: 460 would leave a box of 415, still fine. On a smaller screen it is not.
  assert.deepEqual(share(1600, 460, { own: 0.5 }), { side: 'beside', width: 460, dim: false, left: 460 });
  assert.deepEqual(share(1500, 460, { own: 0.5 }), { side: 'beside', width: 340, dim: false, left: 340 });
  // Too cramped even then: cover their panel. The chat, on the left half, stays in sight.
  assert.deepEqual(share(1280, 460, { own: 0.5 }), { side: 'over', width: 460, dim: false, left: 0 });
  // The page does not move at all, or the window is narrow: the chat is covered, so offer a way back.
  assert.deepEqual(share(1280, 460, { moves: false }), { side: 'over', width: 460, dim: true, left: 0 });
  assert.deepEqual(share(700, 460), { side: 'over', width: 460, dim: true, left: 0 });
  // No message box on this page: nothing to protect.
  assert.equal(sharePanel(1280, 460, () => null).side, 'beside');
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
