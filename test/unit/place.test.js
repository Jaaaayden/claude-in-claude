const test = require('node:test');
const assert = require('node:assert/strict');
const { placeWindow, freeArea } = require('../../src/lib/place.js');
const { keyName, keyProblem, defaultKeys } = require('../../src/lib/keys.js');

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
});
