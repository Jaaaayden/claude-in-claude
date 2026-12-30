// Text goes only into the chat it was meant for, whole, once, and never into the middle of what the person
// is typing. Else nothing is filled, and a message says so and has the text.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { GUIDE, shot, ui, box, boxText, waitBox, count, select, scrollTo, pane, side, press, toast } = require('./person.js');
const { makeTester, sleep, HEAD } = require('./person-more.js');

let me;
let main;
let chat;
before(async () => {
  me = await makeTester();
  main = await me.start();
  await me.resize(1536, 860);
  await me.set({ projectTip: true, groupTip: true });
  chat = await me.askAbout('Otherwise complete', 'Why add that square?', 'Algebra');
  await me.sends(chat);
});
after(() => me.end());
const answered = (page) => page.waitForFunction(() => document.querySelector('[data-is-streaming=false]') && !document.querySelector('[data-is-streaming=true]'));
const askSummary = async (name = 'Algebra') => {
  await me.use('summary', name);
  await toast(main, 'Press Send in \u201c' + name);
};
// The summary has been used.
const over = async (name = 'Algebra') => {
  for (let i = 0; i < 30 && (await me.label(name)) !== 'Use in main chat'; i++) await sleep(100);
  assert.equal(await me.label(name), 'Use in main chat');
};
const ready = async (name = 'Algebra') => {
  for (let i = 0; i < 50 && (await me.label(name)) !== 'Use the summary'; i++) await sleep(150);
  assert.equal(await me.label(name), 'Use the summary');
};

test('1: to another conversation while the side chat still loads: nothing is added there', async () => {
  me.slow = (p) => (p.startsWith('/mock/chat/bbbb') ? 3000 : 0);
  await me.openPage(GUIDE, main);
  await ui(main, '.tab:has-text("Algebra")').waitFor();
  await me.use('answer');
  await sleep(400);
  await main.locator('nav a:has-text("Trip plan")').click();
  await toast(main, 'nothing was added');
  await shot(main, '80-moved-on');
  assert.equal(await boxText(main), '');
  assert.equal(await ui(main, '.toast button:has-text("Copy the text")').count(), 1);
  await sleep(3000);
  assert.equal(await boxText(main), '');
  me.slow = () => 0;
});

test('4: typing in the main box meanwhile: the sentence stays whole, and the text waits for a click', async () => {
  me.slow = (p) => (p.startsWith('/mock/chat/bbbb') ? 2500 : 0);
  await me.openPage(GUIDE, main);
  await ui(main, '.tab:has-text("Algebra")').waitFor();
  await me.clear(main);
  await me.use('answer');
  await box(main).click();
  const mine = 'Please quiz me on the quadratic formula and then on the unit circle.';
  await main.keyboard.type(mine, { delay: 90 });
  await toast(main, 'It waits, since you are typing');
  await main.waitForTimeout(400);
  await shot(main, '81-typing');
  assert.equal(await boxText(main), mine);
  await ui(main, '.toast button:has-text("Add it below")').click();
  await waitBox(main, 'Take square roots');
  const text = await boxText(main);
  assert.ok(text.startsWith(mine + '\n') && count(text, HEAD) === 1, text);
  me.slow = () => 0;
  await me.clear(main);
});

test('4: typing in the main box while a new side chat is still loading: no key goes to the side chat', async () => {
  await scrollTo(main, 0);
  await main.evaluate(() => window.focus());
  await select(main, 'The derivative is the limit');
  me.slow = (p, q) => (p === '/new' ? 1500 : 0);
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').fill('Which limit?');
  await ui(main, 'input#s').fill('Slope');
  await ui(main, 'textarea').press('Enter');
  await ui(main, '.card').waitFor({ state: 'hidden' });
  await box(main).click();
  const mine = 'Now give me ten problems on limits, the last two of them hard, and with answers.';
  await main.keyboard.type(mine, { delay: 60 });
  await sleep(1500);
  me.slow = () => 0;
  assert.equal(await boxText(main), mine);
  const text = await boxText(await me.frame('Slope'));
  assert.match(text, /^Slope: Which limit\?/);
  assert.ok(text.endsWith('The derivative is the limit') || !text.includes('problems'), text);
  await press(main, 'remove', 'Slope');
  await me.clear(main);
});

test('4: a pick for a side chat where the person is typing waits as well', async () => {
  chat = await me.frame();
  await scrollTo(main, 0);
  await main.evaluate(() => window.focus());
  await select(main, 'So every angle', 'a right angle.');
  await main.locator('body').press('Alt+w');
  await waitBox(chat, 'So every angle'); // nobody was typing: at once
  await me.clear(main, chat);
});

test('8: a double click adds it once: with a selection, with the summary, and on the button of the message', async () => {
  await me.fresh();
  chat = await me.frame();
  await select(chat, 'Start from', 'and divide by');
  await (await me.useButton()).dblclick();
  await waitBox(main, HEAD);
  await sleep(1200);
  assert.equal(count(await boxText(main), HEAD), 1);
  await chat.evaluate(() => getSelection().removeAllRanges());
  for (const how of ['button', 'message']) {
    await me.clear(main);
    await askSummary();
    await me.sends(chat);
    await toast(main, 'is ready');
    await sleep(500);
    if (how === 'button') await (await me.useButton()).dblclick();
    else await ui(main, '.toast button:has-text("Use in main chat")').dblclick();
    await waitBox(main, HEAD);
    await sleep(1200);
    assert.equal(count(await boxText(main), HEAD), 1, how);
    await over();
  }
  await me.clear(main);
  // One click still opens the choice, and so does a double click.
  await (await me.useButton()).dblclick();
  await ui(main, '.menu').waitFor();
  await main.keyboard.press('Escape');
});

test('9: the request deleted and something else sent: no summary, though it has the same words', async () => {
  await askSummary();
  await me.clear(main, chat);
  await main.keyboard.insertText('What is this about, and what is the other side of the main result, in about two lines?');
  await me.sends(chat);
  await sleep(1300);
  assert.equal(await me.label(), 'Use in main chat');
  assert.doesNotMatch(await me.message(main), /is ready/);
  assert.equal((await me.node('Algebra')).sum, undefined, 'and it is no longer waited for');
});

test('9: a request the person changed counts', async () => {
  await askSummary();
  await me.clear(main, chat);
  await main.keyboard.insertText('Sum it up in one line, please');
  await me.sends(chat);
  await ready();
  await me.use();
  await waitBox(main, HEAD);
  await me.clear(main);
});

test('9: asked during an answer, then deleted: the end of that answer is no summary', async () => {
  me.site.flags = { slow: 900 };
  await me.fresh();
  me.site.flags = {};
  chat = await me.frame();
  await box(chat).click();
  await main.keyboard.insertText('What is it for?');
  await sleep(500);
  me.pressed.push(await boxText(chat));
  await chat.click('#send');
  await sleep(2600);
  await me.use('summary');
  await toast(main, 'Press Send in');
  await answered(chat);
  await sleep(1200);
  await me.clear(main, chat);
  await sleep(1500);
  assert.equal(await me.label(), 'Use in main chat');
  assert.doesNotMatch(await me.message(main), /is ready/);
});

test('10: "Use the summary" is that, also with something selected and after a reload; then it is over', async () => {
  await me.fresh();
  chat = await me.frame();
  await askSummary();
  await me.sends(chat);
  await ready();
  await me.openPage(GUIDE, main);
  chat = await me.frame();
  await ready();
  await shot(main, '82-summary-after-reload');
  await select(chat, 'It works for', 'every');
  await me.use();
  await waitBox(main, 'It works for every quadratic.');
  assert.match(await boxText(main), /Half of b squared/);
  await over();
  await sleep(500);
  await me.openPage(GUIDE, main);
  await me.frame();
  await sleep(1200);
  assert.equal(await me.label(), 'Use in main chat');
  await me.clear(main);
});

test('10: after a message nothing came of, the focus is where it was', async () => {
  await me.askAbout('The chain rule', 'Chain?', 'Chain');
  const b = await me.useButton('Chain');
  await b.focus();
  await main.keyboard.press('Enter');
  await ui(main, '.menu').waitFor();
  await main.keyboard.press('Enter');
  await toast(main, 'There is no answer');
  await sleep(300);
  assert.equal(await main.evaluate(() => document.querySelector('rabbit-hole-panel').shadowRoot.activeElement?.dataset.do), 'use');
  await press(main, 'remove', 'Chain');
});

test('two summaries at once: each is its own', async () => {
  const other = await me.askAbout('The discriminant', 'What is it for?', 'Discriminant');
  await me.sends(other);
  chat = await me.frame();
  await askSummary('Algebra');
  await askSummary('Discriminant');
  for (const f of [chat, other]) {
    me.pressed.push(await boxText(f));
    await f.click('#send');
  }
  await ready('Algebra');
  await ready('Discriminant');
  await me.use(null, 'Discriminant');
  await waitBox(main, 'side chat "Discriminant"');
  await sleep(700);
  assert.deepEqual([await me.label('Algebra'), await me.label('Discriminant')], ['Use the summary', 'Use in main chat']);
  await me.use(null, 'Algebra');
  await waitBox(main, 'side chat "Algebra"');
  const text = await boxText(main);
  assert.equal(count(text, HEAD), 2);
  assert.ok(text.indexOf('"Discriminant"') < text.indexOf('"Algebra"'));
  await me.clear(main);
});

test('removed while its summary is on its way, and brought back', async () => {
  await askSummary('Discriminant');
  await press(main, 'remove', 'Discriminant');
  await ui(main, '.undo button').waitFor();
  await sleep(600);
  await ui(main, '.undo button').click();
  await ui(main, '.pane.on:has(.path b:text-is("Discriminant"))').waitFor();
  await sleep(1500);
  const again = await me.frame('Discriminant');
  if (!(await boxText(again)).includes('Sum up')) await askSummary('Discriminant'); // the page kept no draft
  await me.sends(again);
  await ready('Discriminant');
  // Gone for good with a message about it still on show: its button does no harm.
  await toast(main, 'is ready');
  await press(main, 'remove', 'Discriminant');
  await sleep(500);
  assert.doesNotMatch(await me.message(main), /is ready/);
  assert.equal(await boxText(main), '');
});

test('5: a side chat that was sent and then fails to load stays that side chat', async () => {
  const id = '0190aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
  me.site.projects[id] = { name: 'Side chats' };
  await me.set({ project: { id, name: 'Side chats', on: true } });
  await sleep(300);
  const c = await me.askAbout('The area of a circle', 'Why pi?', 'Circle');
  await me.sends(c);
  me.dead = (p, q) => q.resourceType() === 'document' && p.includes('/chat/bbbb');
  await c.evaluate(() => location.reload()).catch(() => {});
  await ui(main, '.notice:has-text("did not load")').waitFor();
  me.dead = () => false;
  await shot(main, '83-did-not-load');
  const n = await me.node('Circle');
  assert.ok(n.url && !n.plain, JSON.stringify(n));
  assert.doesNotMatch(await me.message(main), /another chat/);
  await ui(main, 'button:text-is("Load it again")').click();
  const again = await side(main);
  assert.equal(again.url(), n.url);
  await me.set({ project: null });
});

test('the service worker is stopped between two steps: nothing is lost', async () => {
  await me.fresh();
  chat = await me.frame();
  await me.stopWorker();
  await askSummary();
  await sleep(500);
  await me.stopWorker();
  await main.bringToFront();
  await me.sends(chat);
  await ready();
  await me.stopWorker();
  await main.bringToFront();
  await me.use();
  await waitBox(main, HEAD);
  await over();
  await sleep(700);
  assert.equal((await me.node('Algebra')).sum, undefined);
  await me.clear(main);
});

test('with less motion it all works the same', async () => {
  await main.emulateMedia({ reducedMotion: 'reduce' });
  await me.fresh();
  chat = await me.frame();
  await askSummary();
  await me.sends(chat);
  await toast(main, 'is ready');
  await ui(main, '.toast button:has-text("Use in main chat")').click();
  await waitBox(main, HEAD);
  await (await pane(main, 'Algebra')).locator('[data-do=more]').click();
  await main.keyboard.press('Alt+a');
  await main.keyboard.press('Escape');
  await toast(main, 'Select some text first');
  assert.equal(await main.evaluate(() => document.querySelector('rabbit-hole-panel').shadowRoot.getAnimations().filter((a) => a.playState === 'running').length), 0);
  await me.clear(main);
  await main.emulateMedia({ reducedMotion: null });
});

test('10: in a small window a message behind the menu is still there after the card', async () => {
  await me.fresh();
  await me.resize(700, 380);
  await me.openPage(GUIDE, main);
  await sleep(1200);
  if (!(await ui(main, '.panel').isVisible())) await main.keyboard.press('Alt+x');
  await sleep(700);
  await ui(main, '.pane.on').last().locator('[data-do=more]').click();
  await sleep(300);
  await main.keyboard.press('Alt+a');
  await sleep(300);
  assert.match(await ui(main, '.notes').getAttribute('class'), /held/, 'it waits behind the menu');
  await ui(main, '.menu:last-child [data-do=link]').click();
  await ui(main, '.card').waitFor();
  await main.keyboard.press('Escape');
  await toast(main, 'Select some text first');
  await me.resize(1536, 860);
  me.sentNothingElse();
});
