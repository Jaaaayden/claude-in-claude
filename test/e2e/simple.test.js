// What a new user sees: select, ask, read. The rest is behind one "..." each, and can be brought out.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, box, boxText, waitBox, select, scrollTo, side, panes, tabs, option } = require('./person.js');

let me;
let main;
let first;
before(async () => {
  me = await makePerson({ fresh: true });
  main = await me.start();
  await me.resize(1280, 860);
  await scrollTo(main, 0);
});
after(() => me.end());
const settle = (ms = 450) => main.waitForTimeout(ms);
const shown = (where, css = 'button') => ui(where, css).evaluateAll((els) => els.filter((e) => e.checkVisibility()).map((e) => e.textContent.trim() || e.getAttribute('aria-label')));

test('the first question takes a selection, one button and one field', async () => {
  assert.equal((await me.stored()).buttons, 'few');
  await select(main, 'Otherwise complete', 'to both sides.');
  await ui(main, '.pill').waitFor();
  assert.deepEqual(await shown(main, '.pill button'), ['Ask on the side', '\u22ef']);
  await shot(main, '110-select');
  await ui(main, '.pill [data-do=ask]').click();
  await settle();
  await shot(main, '111-ask');
  assert.deepEqual(await ui(main, '.card').evaluate((c) => [...c.querySelectorAll('textarea, input, summary')].filter((e) => e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }) && e.getClientRects().length).map((e) => e.id || e.textContent)), ['q', 'Claude also reads: The part it\u2019s in, 100 words']);
  await ui(main, 'textarea').fill('Why add that square?');
  await ui(main, 'textarea').press('Enter');
  await ui(main, '.card').waitFor({ state: 'hidden' });
  await ui(main, '.pane.on iframe').waitFor();
  const [one] = await panes(main);
  assert.equal(one.name, 'Algebra');
  first = await (await ui(main, '.pane.on iframe').elementHandle()).contentFrame();
  await waitBox(first, 'Why add that square?');
  await me.sends(first);
  await settle();
  await shot(main, '112-answer');
  assert.equal(await ui(main, '.bar').isVisible(), false, 'its name and its Close are there once');
  assert.deepEqual(await shown(main, '.panel button'), ['More for Algebra', 'Close Algebra']);
});

test('what goes along, and the name, can still be chosen', async () => {
  await scrollTo(main, 0);
  await select(main, 'The discriminant');
  await main.locator('body').press('Alt+q');
  assert.equal(await ui(main, '.frames > div').count(), 0);
  await ui(main, 'summary').click();
  await settle();
  assert.equal(await ui(main, '.frames > div').count(), 1);
  await ui(main, 'input[value=passages]').check();
  assert.match(await ui(main, 'summary').innerText(), /Just what I selected, \d+ words/);
  await shot(main, '113-ask-more');
  await main.keyboard.press('Escape');
  await settle();
  assert.equal(await ui(main, '.frames > div').count(), 0, 'no outline stays');
  assert.equal(await ui(main, '.strip').isVisible(), false, 'nothing stays picked');
  await main.evaluate(() => getSelection().removeAllRanges());
});

test('text goes to the main chat, or into a side chat of its own, from a selection in the side chat', async () => {
  await select(first, 'Expanding', 'gives').catch(() => select(first, 'Start from'));
  await ui(first, '.pill').waitFor();
  assert.deepEqual(await shown(first, '.pill button'), ['Ask on the side', 'Use in main chat', '\u22ef']);
  await settle();
  await shot(main, '114-select-in-side-chat');
  await ui(first, '.pill [data-do=use]').click();
  await waitBox(main, 'From my side chat "Algebra"');
  await box(main).press('Control+a');
  await main.keyboard.press('Delete');
  await select(first, 'half the middle').catch(() => select(first, 'and divide by'));
  await ui(first, '.pill [data-do=ask]').click();
  await ui(main, 'textarea').fill('Why half?');
  await ui(main, 'textarea').press('Enter');
  await ui(main, '.card').waitFor({ state: 'hidden' });
  await settle(900);
  assert.equal((await tabs(main)).length, 2, 'with two there is a row to choose from');
  assert.match((await tabs(main))[1], /^1\.1 (Completing the square|Where the formula comes from|Half of b) \*$/);
  await shot(main, '115-nested');
});

test('everything else is in the menu of a side chat', async () => {
  await ui(main, '.pane.on [data-do=more]').first().click();
  const items = await ui(main, '.menu:last-child button').evaluateAll((els) => els.map((e) => e.dataset.do));
  assert.deepEqual(items, ['use', 'source', 'done', 'link', 'only', 'group', 'pop', 'list', 'remove']);
  await settle();
  await shot(main, '116-menu');
  await ui(main, '.menu:last-child [data-do=use]').click();
  await ui(main, '.menu:last-child [data-do=answer]').click();
  await waitBox(main, 'From my side chat "Algebra"');
  assert.match(await boxText(main), /Completing the square|Half of b/);
});

test('"..." on a selection brings out the rest, for this one', async () => {
  await scrollTo(main, 0);
  await select(main, 'Every quadratic is');
  await ui(main, '.pill [data-do=more]').click();
  await settle();
  assert.deepEqual((await shown(main, '.pill button')).map((t) => t.replace(/Alt\+.$/, '')), ['Ask on the side', 'Add to\u2026', 'Pick']);
  await ui(main, '.pill [data-do=add]').click();
  await ui(main, '.strip:has-text("1 passage picked")').waitFor();
  await ui(main, '.strip [data-do=clear]').click();
});

test('Options shows all buttons, and that stays', async () => {
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await option(main, 'few');
  assert.equal((await me.stored()).buttons, 'all');
  await main.keyboard.press('Alt+m');
  await me.openPage(GUIDE, main);
  await settle();
  assert.ok(await ui(main, '.pane.on [data-do=use]').first().isVisible());
  assert.ok(await ui(main, '.pane.on [data-do=source]').first().isVisible());
});

test('whoever had side chats before the choice existed keeps every button', async () => {
  const worker = me.ctx.serviceWorkers()[0] || (await me.ctx.waitForEvent('serviceworker'));
  await worker.evaluate(() => chrome.storage.local.remove('buttons'));
  await me.openPage(GUIDE, main);
  assert.equal((await me.stored()).buttons, 'all');
  await worker.evaluate(() => chrome.storage.local.remove(['buttons', 'tree']));
  await me.openPage(GUIDE, main);
  assert.equal((await me.stored()).buttons, 'few');
  me.sentNothingElse();
});
