// Messages and the ... menu: where they stand, and that neither covers the other. Rectangles are measured.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, select, scrollTo, side, pane, press, asks, toast, rect } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  main = await me.start();
  await me.resize(1536, 860);
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await me.sends(await asks(main, main, 'how do other repos store partial results from ai harnesses', { subject: 'Where the goals fall short' }));
  await main.evaluate(() => window.focus());
  await select(main, 'The discriminant');
  await me.sends(await asks(main, main, 'What is it for?', { subject: 'Discriminant' }));
});
after(() => me.end());
const settle = (ms = 500) => main.waitForTimeout(ms);
const NAME = 'Where the goals fall short';

const boxes = (css) => ui(main, css).evaluateAll((els) => els.filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.inert).map((e) => { const r = e.getBoundingClientRect(); return { what: e.className, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
async function apart(when) {
  const [menu] = await boxes('.menu:last-child');
  assert.ok(menu, 'the menu is open: ' + when);
  for (const m of await boxes('.toast, .undo')) assert.ok(!meet(m, menu), when + ': a message covers the menu ' + JSON.stringify([m, menu]));
}
// Whole on the screen, in the main text and above its message box; or, when the side chats cover the
// page, above the message box of the side chat.
async function inPlace(when) {
  const [m] = await boxes('.toast, .undo');
  assert.ok(m, 'a message shows: ' + when);
  const width = await main.evaluate(() => innerWidth);
  assert.ok(m.left >= 0 && m.right <= width && m.top >= 0, when + ': cut off ' + JSON.stringify(m));
  const [panel] = await boxes('.panel');
  const covered = (await boxes('.scrim')).length > 0;
  const field = await rect(main.locator('fieldset'));
  if (!covered) {
    assert.ok(!panel || m.right <= panel.left, when + ': over the side chats ' + JSON.stringify([m, panel]));
    assert.ok(m.bottom <= field.top && field.top - m.bottom < 40, when + ': not at the bottom of the text ' + JSON.stringify([m, field]));
    const middle = (r) => (r.left + r.right) / 2;
    assert.ok(Math.abs(middle(m) - middle(field)) < 30, when + ': not in the middle of the text ' + JSON.stringify([m, field]));
  } else {
    const chat = await side(main);
    const at = await rect(await pane(main));
    const low = at.top + 31 + (await rect(chat.locator('fieldset'))).top;
    assert.ok(m.bottom <= low + 1, when + ': over the side chat\u2019s message box ' + JSON.stringify([m, low]));
  }
}
const openMenu = async () => (await pane(main, NAME)).locator('[data-do=more]').click();
const open = async () => {
  if (!(await ui(main, '.panel').isVisible())) await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor();
  await settle();
};

for (const [width, high] of [[1536, 860], [1280, 860], [700, 860]]) {
  test(`a message and the menu stay apart, ${width} wide`, async () => {
    await me.resize(width, high);
    await open();
    await ui(main, `.tab:has-text("${NAME}")`).click();
    if (!(await ui(main, `.pane.on:has-text("${NAME}")`).count())) await ui(main, `.tab:has-text("${NAME}")`).click();
    await settle();
    // First the message, then the menu: as in the picture of 2026-12-29.
    await (await pane(main, NAME)).locator('[data-do=source]').click();
    await toast(main, NAME);
    await settle();
    await inPlace('after going to the lines');
    await open(); // in a narrow window the side chats made way for the text, and coming back ends the message
    await openMenu();
    await settle(300);
    await shot(main, `50-message-then-menu-${width}`);
    await apart('message, then menu');
    await main.keyboard.press('Escape');
    await settle();
    // First the menu, then a message.
    await ui(main, '.toast').waitFor({ state: 'hidden', timeout: 15000 });
    await openMenu();
    await settle(300);
    await main.keyboard.press('Alt+a'); // nothing is selected
    await settle();
    await shot(main, `51-menu-then-message-${width}`);
    await apart('menu, then message');
    await main.keyboard.press('Escape');
    await toast(main, 'Select some text first'); // it waited, or stood somewhere else
    await settle();
    await inPlace('once the menu is closed');
    await shot(main, `52-message-${width}`);
  });

  test(`Undo stays off the menu as well, ${width} wide`, async () => {
    await open();
    await press(main, 'remove', 'Discriminant');
    await ui(main, '.undo').waitFor();
    await settle();
    await inPlace('after Remove');
    await openMenu();
    await settle(300);
    await apart('Undo, then menu');
    await main.keyboard.press('Escape');
    await settle();
    await ui(main, '.undo button').click();
    await ui(main, '.tab:has-text("Discriminant")').waitFor();
  });
}

test('the menu is short, in groups, and says what each thing does', async () => {
  await me.resize(1536, 860);
  await open();
  await openMenu();
  await settle(300);
  const items = await ui(main, '.menu:last-child button span').allInnerTexts();
  assert.deepEqual(items, ['Mark as done', 'Copy selected text into the main chat', 'Add from another side chat', 'Show only this one', 'Open in its own window', 'Remove from the list']);
  assert.equal(await ui(main, '.menu:last-child hr').count(), 2);
  for (let i = 0; i < 4; i++) await main.keyboard.press('ArrowDown'); // over the lines between the groups
  assert.equal(await main.evaluate(() => document.querySelector('rabbit-hole-panel').shadowRoot.activeElement.dataset.do), 'pop');
  await main.keyboard.press('Escape');
});

test('the message at the lines says what they are, and how to get back', async () => {
  await me.openPage(GUIDE, main);
  await side(main);
  await (await pane(main, NAME)).locator('[data-do=source]').click();
  await toast(main, 'The lines you asked about in \u201c' + NAME + '\u201d');
  await settle();
  await shot(main, '53-at-the-lines');
  assert.match(await ui(main, '.toast .more').innerText(), /Back to side chat\s*Alt\+S/);
  await ui(main, '.toast .more button').click();
  await settle();
  assert.ok((await (await pane(main)).innerText()).includes(NAME));
  assert.equal((await boxes('.toast')).length, 0);
});

test('in the dark', async () => {
  me.site.flags = { dark: true };
  await me.openPage(GUIDE, main);
  await side(main);
  await (await pane(main, NAME)).locator('[data-do=source]').click();
  await toast(main, NAME);
  await openMenu();
  await settle(400);
  await shot(main, '54-dark-menu');
  await apart('in the dark');
  await main.keyboard.press('Escape');
  me.site.flags = {};
  me.sentNothingElse();
});
