// Ways to start: data from version 0.1, less motion, a page that refuses frames, trouble with the box.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, box, boxText, waitBox, count, select, scrollTo, side, asks, tabs, rows, seeMarks, toast, rect } = require('./person.js');

const people = [];
after(async () => {
  for (const p of people) await p.end().catch(() => {});
});
async function person(options) {
  const me = await makePerson(options);
  people.push(me);
  await me.start();
  return me;
}
const done = async (me) => {
  me.sentNothingElse();
  people.splice(people.indexOf(me), 1);
  await me.end();
};

// As version 0.1 stored it: windows, no `usage`, no `in`, and a list hotkey the person had changed.
const anchor = { quote: 'Otherwise complete the square: add $\\left(\\frac{b}{2a}\\right)^2$ to both sides.', prefix: '', suffix: '' };
const V1 = {
  rev: 0.5,
  keys: { add: 'Alt+A', ask: 'Alt+Q', map: 'Alt+W' },
  'tray:/chat/aaaa1111-study-guide': [{ anchor: { quote: 'So every angle inscribed in a semicircle is a right angle.', prefix: '', suffix: '' }, role: 'assistant', text: 'So every angle inscribed in a semicircle is a right angle.', path: ['Geometry'], section: '', answer: '', scroll: 0 }],
  tree: {
    v: 1, next: 5,
    nodes: {
      n1: { id: 'n1', parent: null, subject: 'Math study guide', question: '', passages: [], url: GUIDE, understood: false, at: 1000 },
      n2: { id: 'n2', parent: 'n1', subject: 'Algebra', question: 'Why add that square?', mode: 'sections', passages: [{ anchor, role: 'assistant', text: anchor.quote, path: ['Algebra'], scroll: 0 }], url: 'https://claude.ai/chat/bbbb0009-side-question', understood: false, at: 2000 },
      n3: { id: 'n3', parent: 'n2', subject: 'Half', question: 'Why half?', mode: 'answer', passages: [], url: null, seed: 'Half: Why half?\n\nThis is about a passage of another chat, "Algebra": it was never sent', understood: false, at: 3000 },
      n4: { id: 'n4', parent: 'n1', subject: 'Done one', question: '', mode: 'passages', passages: [], url: 'https://claude.ai/chat/bbbb0010-side-question', understood: true, at: 4000 },
    },
  },
};

test('data and hotkeys from version 0.1 keep working', async () => {
  const me = await person();
  for (const id of ['bbbb0009-side-question', 'bbbb0010-side-question']) {
    me.site.chats[id] = { title: 'Algebra', messages: [{ role: 'user', html: '<p>Algebra: Why add that square?</p>' }, { role: 'assistant', html: '<h3>Why</h3><p>It makes a perfect square.</p>' }] };
  }
  await me.ctx.serviceWorkers()[0].evaluate((v1) => chrome.storage.local.set(v1), V1);
  const main = await me.openPage(GUIDE, me.main);
  await scrollTo(main, 0);
  assert.match(await ui(main, '.chip').innerText(), /^1 passage/);
  await seeMarks(main, ['1']);
  await main.keyboard.press('Alt+w'); // their own key still opens the list
  await ui(main, '.row').first().waitFor();
  assert.deepEqual(await rows(main), [['1', 'Algebra', 1, ''], ['1.1', 'Half', 2, 'Not sent'], ['\u2713', 'Done one', 1, 'Done']]);
  await ui(main, 'button:text-is("Hotkeys")').click();
  assert.equal(await ui(main, '[data-key=into]').innerText(), 'Not set');
  await main.keyboard.press('Escape');
  await ui(main, '.mark[data-id=n2]').click();
  const algebra = await side(main);
  assert.match(algebra.url(), /bbbb0009/);
  await ui(main, '.tab:has-text("Half")').click();
  await side(main, 'Half: Why half?');
  const { tree } = await me.stored();
  assert.equal(tree.v, 2);
  assert.equal(tree.nodes.n2.passages[0].in, 'n1');
  assert.deepEqual([tree.nodes.n2.usage.created, tree.nodes.n2.usage.seedChars], [2000, null]);
  assert.equal(tree.nodes.n3.usage.seedChars, V1.tree.nodes.n3.seed.length);
  await done(me);
});

// Holds every running movement of our parts at one moment, for a picture.
const at = (page, ms) => page.evaluate((ms) => {
  const all = [...document.querySelector('rabbit-hole-panel').shadowRoot.getAnimations(), ...document.getAnimations()].filter((a) => a.effect.getTiming().duration === 340);
  all.forEach((a) => { a.pause(); a.currentTime = ms; });
  return all.length;
}, ms);

test('the panel grows out of its marker, can turn around half way, and takes at most 350 ms', async () => {
  const me = await person();
  const { main } = me;
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  const chat = await asks(main, main, 'Why add that square?', { mode: 'sections' });
  await me.sends(chat);
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await main.waitForTimeout(400);

  // Slow the clock through the same animations, then look at five moments.
  const mark = await rect(ui(main, '.mark').first());
  await main.evaluate(() => {
    const root = document.querySelector('rabbit-hole-panel').shadowRoot;
    const hold = () => { // as soon as they exist
      const all = root.getAnimations().filter((a) => a.effect.getTiming().duration === 340);
      if (all.length) all.concat(document.getAnimations()).forEach((a) => a.pause());
      else requestAnimationFrame(hold);
    };
    hold();
  });
  await ui(main, '.mark').first().click();
  await main.waitForTimeout(200);
  const widths = [];
  for (const ms of [0, 40, 80, 140, 220, 330]) {
    assert.ok((await at(main, ms)) >= 2);
    await main.waitForTimeout(60);
    const r = await rect(ui(main, '.sheet'));
    widths.push(Math.round(r.width));
    const inside = await rect(ui(main, '.inner'));
    assert.ok(inside.left >= r.left - 1 && inside.right <= r.right + 1 && inside.bottom <= r.bottom + 1, 'nothing shows outside the sheet');
    if (ms === 0) assert.ok(Math.abs(r.left - mark.left) < 90 && Math.abs(r.top - mark.top) < 4 && r.width < 40, 'starts at the marker: ' + JSON.stringify([r, mark]));
    await shot(main, 'opening-' + String(ms).padStart(3, '0'));
  }
  assert.deepEqual(widths, [...widths].sort((a, b) => a - b), 'it only grows');
  await main.evaluate(() => [...document.querySelector('rabbit-hole-panel').shadowRoot.getAnimations(), ...document.getAnimations()].forEach((a) => a.play()));
  await main.waitForTimeout(500);

  // Close, and open again before it is gone: no jump, and it ends open.
  await main.evaluate(() => window.focus());
  await main.keyboard.press('Alt+x');
  await main.waitForTimeout(90);
  const half = (await rect(ui(main, '.sheet'))).width;
  await main.keyboard.press('Alt+x');
  await main.waitForTimeout(700);
  assert.equal(await ui(main, '.panel').isVisible(), true);
  assert.equal(await main.evaluate(() => document.querySelector('rabbit-hole-panel').shadowRoot.querySelector('.sheet').getAnimations().length), 0);
  assert.ok(half < 480);
  await done(me);
});

test('with reduced motion nothing moves', async () => {
  const me = await person({ reducedMotion: 'reduce' });
  const { main } = me;
  await scrollTo(main, 0);
  assert.ok(await main.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
  await main.evaluate(() => {
    window.moved = 0;
    const own = Element.prototype.animate;
    Element.prototype.animate = function (...a) { window.moved++; return own.apply(this, a); };
    const look = () => {
      const root = document.querySelector('rabbit-hole-panel')?.shadowRoot;
      if (root) window.moved += root.getAnimations().length;
      requestAnimationFrame(look);
    };
    look();
  });
  await select(main, 'Otherwise complete', 'to both sides.');
  await asks(main, main, 'Why?', { mode: 'passages' });
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor();
  assert.equal(await main.evaluate(() => window.moved), 0);
  await done(me);
});

test('if claude.ai refuses to load in a frame, the side chat opens in a window', async () => {
  const me = await person();
  const { main } = me;
  me.site.flags = { deny: true };
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').fill('Why add that square?');
  const opened = me.ctx.waitForEvent('page');
  await ui(main, 'textarea').press('Enter');
  const win = await opened;
  await win.waitForFunction(() => window.ready);
  await waitBox(win, 'Algebra: Why add that square?');
  await ui(main, '.notice:has-text("window")').waitFor();
  await shot(main, '17-frames-refused');
  await me.sends(win);
  // Context still reaches it, and its source is still a key away.
  await main.bringToFront();
  await select(main, 'So every angle', 'a right angle.');
  await main.locator('body').press('Alt+w');
  await waitBox(win, 'Here is another passage to consider');
  await toast(win, 'added to'); // and it is on the map
  await win.keyboard.press('Alt+s');
  await toast(main, 'Place 1 of 2');
  assert.deepEqual(await tabs(main), ['1 Algebra *']);
  await done(me);
});

test('a box that is redrawn, or missing, while a side chat loads', async () => {
  const me = await person();
  const { main } = me;
  await scrollTo(main, 0);
  me.site.flags = { wipeBox: true };
  await select(main, 'Otherwise complete', 'to both sides.');
  const chat = await asks(main, main, 'Why add that square?', { mode: 'passages' });
  await main.waitForTimeout(3000);
  assert.equal(count(await boxText(chat), 'Why add that square?'), 1, 'once, not twice or never');
  me.site.flags = { noBox: true };
  await main.evaluate(() => window.focus());
  await select(main, 'So every angle', 'a right angle.');
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').fill('What is a semicircle?');
  await ui(main, 'textarea').press('Enter');
  await toast(main, 'Message box not found');
  await done(me);
});

test('Enter held down from the question card does not send', async () => {
  const me = await person();
  const { main } = me;
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').fill('Why add that square?');
  for (let i = 0; i < 60; i++) { // no key-up in between: Chrome marks these as repeats
    await main.keyboard.down('Enter');
    await main.waitForTimeout(50);
  }
  await main.keyboard.up('Enter');
  await side(main, 'Why add that square?');
  assert.deepEqual(me.site.sent, []);
  await done(me);
});

test('the panel follows dark mode', async () => {
  const me = await person();
  me.site.flags = { dark: true };
  const main = await me.openPage(GUIDE, me.main);
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  const chat = await asks(main, main, 'Why add that square?', { mode: 'passages' });
  await me.sends(chat);
  await main.evaluate(() => window.focus());
  await select(main, 'So every angle', 'a right angle.');
  await main.keyboard.press('Alt+a');
  await main.waitForTimeout(6000);
  await shot(main, '18-dark');
  assert.ok(await main.evaluate(() => document.querySelector('rabbit-hole-panel').classList.contains('dark')));
  await main.keyboard.press('Alt+m');
  await main.waitForTimeout(400);
  await shot(main, '19-dark-list');
  assert.equal(await ui(main, '.chip').isVisible(), false, 'the chip would cover the list');
  assert.equal(await ui(main, '.strip').isVisible(), true);
  await done(me);
});
