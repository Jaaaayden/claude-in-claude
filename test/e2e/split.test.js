// Several side chats on show at once.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, box, boxText, select, scrollTo, side, pane, panes, press, asks, tabs, seeMarks, rect } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  main = await me.start();
  await me.resize(1860, 1000);
});
after(() => me.end());
const settle = () => main.waitForTimeout(500);
const names = async () => (await panes(main)).map((p) => p.name + (p.at ? ' *' : ''));

let algebra;
let geometry;
test('the button on a selection asks; the question card stands by the text', async () => {
  await scrollTo(main, 0);
  const li = await main.locator('li:has-text("Otherwise complete the square")').boundingBox();
  await main.mouse.move(li.x + 4, li.y + 8);
  await main.mouse.down();
  await main.mouse.move(li.x + 160, li.y + 8, { steps: 5 });
  await main.mouse.up();
  await ui(main, '.pill').waitFor();
  await main.waitForTimeout(250);
  await shot(main, '20-pill');
  const reply = await main.locator('#reply').boundingBox();
  const pill = await rect(ui(main, '.pill'));
  assert.ok(!reply || pill.top >= reply.y + reply.height || pill.bottom <= reply.y || pill.left >= reply.x + reply.width || pill.right <= reply.x, "covers the page's own button");
  await ui(main, '.pill [data-do=ask]').click();
  await ui(main, 'textarea').fill('Why add that square?');
  await settle();
  const card = await rect(ui(main, '.card'));
  assert.ok(card.top >= li.y - 4 && card.top < li.y + 80 && card.left < li.x + 200, JSON.stringify([card, li]));
  await shot(main, '21-ask-by-the-text');
  await ui(main, 'button:text-is("Open side chat")').click();
  algebra = await side(main, 'Why add that square?');
  await me.sends(algebra);
  assert.equal(await ui(main, '.pill').isVisible(), false);
});

test('a second one opens next to the first, and both stay usable', async () => {
  await scrollTo(main, 0);
  await main.evaluate(() => window.focus());
  await select(main, 'The discriminant');
  const second = await asks(main, main, 'What is it for?', { subject: 'Discriminant' });
  await me.sends(second);
  await settle();
  const [a, b] = await panes(main);
  assert.deepEqual(await names(), ['Algebra', 'Discriminant *']);
  assert.ok(a.top === b.top && a.left + a.width < b.left && b.left - a.left - a.width < 12 && a.width >= 340, JSON.stringify([a, b]));
  const field = await rect(main.locator('fieldset'));
  assert.ok(field.right < a.left && field.right > a.left - 40, 'the main chat fills what is left: ' + JSON.stringify([field, a]));
  await seeMarks(main, ['1', '2']);
  assert.equal(await ui(main, '.mark.on').count(), 2);
  // The first one still takes typing, and is then the one in use.
  await box(algebra).click();
  await algebra.locator('body').pressSequentially('And then?');
  assert.deepEqual(await names(), ['Algebra *', 'Discriminant']);
  assert.equal(await boxText(algebra), 'And then?');
  assert.equal(await boxText(second), '');
  await main.waitForTimeout(6000);
  await shot(main, '22-side-by-side');
  me.sentNothingElse();
});

test('stacked on request, resized by the line between them, and side by side again', async () => {
  await ui(main, '[data-do=way]').click();
  await settle();
  let [a, b] = await panes(main);
  assert.ok(a.left === b.left && a.top + a.height < b.top && b.top - a.top - a.height < 12, JSON.stringify([a, b]));
  const line = await ui(main, '.divider.h').boundingBox();
  await main.mouse.move(line.x + 100, line.y + 5);
  await main.mouse.down();
  await main.mouse.move(line.x + 100, line.y - 115, { steps: 8 });
  await main.mouse.up();
  const was = a.height;
  [a, b] = await panes(main);
  assert.ok(Math.abs(was - a.height - 120) < 4, was + ' -> ' + a.height);
  await main.mouse.move(400, 300);
  await shot(main, '23-stacked');
  await ui(main, '.divider.h').dblclick();
  await settle();
  [a, b] = await panes(main);
  assert.ok(Math.abs(a.height - b.height) <= 1);
  await ui(main, '[data-do=way]').click();
  await settle();
  [a, b] = await panes(main);
  assert.equal(a.top, b.top);
});

test('a nested one opens beside its parent; a fifth takes the place of the oldest', async () => {
  await select(algebra, 'Add the square of half');
  const nested = await asks(main, algebra, 'Why half?', { subject: 'Half' });
  await me.sends(nested);
  await settle();
  assert.equal((await names()).length, 3);
  const order = await ui(main, '.pane.on').evaluateAll((els) => els.map((e) => [e.getBoundingClientRect(), e.querySelector('.path b').textContent]).sort(([p], [q]) => p.left - q.left || p.top - q.top).map((x) => x[1]));
  assert.deepEqual(order, ['Algebra', 'Half', 'Discriminant'], 'next to the chat it came from');
  await main.waitForTimeout(6000);
  await shot(main, '24-three');
  for (const [text, subject] of [['A quadratic has the form', 'Form'], ['Otherwise complete', 'Fifth']]) {
    await main.evaluate(() => window.focus());
    await scrollTo(main, 0);
    await select(main, text);
    await me.sends(await asks(main, main, 'Why?', { subject }));
  }
  await settle();
  const now = await names();
  assert.equal(now.length, 4);
  assert.ok(now.includes('Fifth *') && !now.includes('Discriminant'), now.join());
  assert.equal((await tabs(main)).length, 5, 'it stays in the row on top');
  await shot(main, '25-four');
});

test('closing one gives its room to the others, a click in the row brings it back, "only" leaves one', async () => {
  await press(main, 'hide', 'Form');
  await settle();
  assert.ok(!(await names()).some((n) => n.startsWith('Form')));
  await ui(main, '.tab:has-text("Form")').click();
  await settle();
  assert.ok((await names()).includes('Form *'));
  await (await pane(main)).locator('[data-do=more]').click();
  await main.waitForTimeout(250);
  await shot(main, '26-menu');
  await main.keyboard.press('Escape');
  await settle();
  assert.equal(await ui(main, '.menu').count(), 0);
  assert.equal(await ui(main, '.panel').isVisible(), true, 'Esc closed the menu only');
  await press(main, 'only', 'Form');
  assert.deepEqual(await names(), ['Form']);
});

test('a reload and another visit bring them all back', async () => {
  await ui(main, '.tab:has-text("Algebra")').click();
  await settle();
  await me.openPage(GUIDE, main);
  await side(main);
  await main.waitForTimeout(1500);
  assert.deepEqual((await names()).sort(), ['Algebra *', 'Form']);
  assert.ok(await box(main).evaluate((e) => document.activeElement === e), 'the focus stays in the main chat');
  await main.click('nav a:text-is("Trip plan")');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await main.click('nav a:text-is("Math study guide")');
  await side(main);
  await settle();
  assert.deepEqual((await names()).sort(), ['Algebra *', 'Form']);
  assert.ok((await ui(main, 'iframe').count()) <= 4);
});

test('a smaller window stacks them, no more than fit, and a page sized by the window still makes room', async () => {
  await me.resize(1280, 860);
  await settle();
  await ui(main, '.tab:has-text("Half")').click();
  await settle();
  const [a, b, c] = await panes(main);
  assert.ok(!c && a.height > 250, 'two at most in this height');
  assert.equal(a.left, b.left);
  assert.ok((await rect(main.locator('fieldset'))).right < a.left);
  await shot(main, '27-smaller-window');
  me.site.flags = { fixed: true };
  await me.openPage(GUIDE, main);
  await side(main);
  await settle();
  const left = (await rect(ui(main, '.panel'))).left;
  assert.ok((await rect(main.locator('fieldset'))).right < left, 'the panel covers the chat');
  assert.equal(await ui(main, '.scrim').isVisible(), false);
  await shot(main, '28-fixed-page');
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  assert.equal(await main.locator('#app').evaluate((e) => e.style.maxWidth + e.getBoundingClientRect().width), String(await main.evaluate(() => innerWidth)), 'and gets it back');
  me.sentNothingElse();
});
