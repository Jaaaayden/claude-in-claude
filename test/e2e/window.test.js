// A side chat in a window of its own, and the project, when things go another way than planned.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { GUIDE, TRIP, shot, ui, box, boxText, waitBox, count, select, scrollTo, side, rows, seeMarks, toast } = require('./person.js');
const { makeTester, sleep, HEAD } = require('./person-more.js');
const old = require('../mock/data-0.4.0.json');

const ID = '0190aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
let me;
let main;
before(async () => {
  me = await makeTester();
  me.site.projects[ID] = { name: 'Side chats' };
  main = await me.start();
  await me.resize(1536, 860);
  await me.set({ projectTip: true, groupTip: true });
  await me.sends(await me.askAbout('Otherwise complete', 'Why add that square?', 'Algebra'));
});
after(() => me.end());
const project = (more) => me.set({ project: { id: ID, name: 'Side chats', on: true, ...more } });

test('7 and 11: from a side chat inside it to the main chat, and its own selection comes first', async () => {
  const win = await me.pop('Algebra');
  await win.bringToFront();
  await select(win, 'Start from', 'and divide by');
  await win.locator('body').press('Alt+q');
  await ui(win, 'textarea').fill('Nested?');
  await ui(win, 'input#s').fill('Nested');
  await ui(win, 'textarea').press('Enter');
  await ui(win, '.card').waitFor({ state: 'hidden' });
  const inner = await side(win, 'Nested?');
  await me.sends(inner);
  await select(inner, 'Start from', 'and divide by');
  await me.use(null, 'Nested', win);
  await waitBox(main, 'From my side chat "Nested"');
  assert.equal(await boxText(win), '', 'not into its own box');
  await me.clear(main);
  await win.bringToFront();
  await win.evaluate(() => window.focus());
  await select(win, 'Take square roots');
  await win.locator('body').press('Alt+b');
  await waitBox(main, 'From my side chat "Algebra"');
  assert.match(await boxText(main), /> Take square roots$/);
  assert.equal(count(await boxText(main), HEAD), 1);
  await win.close();
  await me.clear(main);
});

test('10: "Short summary" twice asks once', async () => {
  await me.fresh();
  const win = await me.pop('Algebra');
  for (let i = 0; i < 2; i++) {
    await main.bringToFront();
    await me.use('summary');
    await toast(win, i ? 'already' : 'Request for a short summary added');
  }
  assert.equal(count(await boxText(win), 'Sum up'), 1);
  await me.clear(win);
  await win.close();
});

test('2: the main tab is on its way to another conversation: nothing is added there', async () => {
  await me.fresh();
  const win = await me.pop('Algebra');
  await win.bringToFront();
  await select(win, 'Start from', 'and divide by');
  me.slow = (p) => (p === '/mock/page.js' ? 3000 : 0);
  const go = main.goto(TRIP).catch(() => {});
  await sleep(1000);
  await win.keyboard.press('Alt+b');
  await toast(win, 'nothing was added');
  await shot(win, '84-main-tab-gone');
  assert.equal(await ui(win, '.toast button:has-text("Copy the text")').count(), 1);
  await go;
  me.slow = () => 0;
  await sleep(4000);
  assert.equal(await boxText(main), '');
  // Back there, it works.
  await me.openPage(GUIDE, main);
  await win.bringToFront();
  await win.keyboard.press('Alt+b');
  await waitBox(main, HEAD);
  await win.close();
  await me.clear(main);
});

test('3: minimized and scrolled up: never an older answer', async () => {
  await me.fresh();
  const c = await me.askAbout('The discriminant', 'LONG answer please', 'Long');
  await me.sends(c);
  await box(c).click();
  await main.keyboard.insertText('What is it for?');
  await me.sends(c);
  const win = await me.pop('Long');
  await scrollTo(win, 0);
  const windows = (state) => me.ctx.serviceWorkers()[0].evaluate(async (state) => {
    for (const w of await chrome.windows.getAll({ windowTypes: ['popup'] })) await chrome.windows.update(w.id, { state });
  }, state);
  await windows('minimized');
  await sleep(800);
  await main.bringToFront();
  await me.use('answer', 'Long');
  // Chromium without a screen may draw all the same: then it must be the right one.
  let told = '';
  for (let i = 0; i < 60 && !told && !(await boxText(main)); i++) {
    await sleep(150);
    told = /out of sight/.test(await me.message(main));
  }
  const text = await boxText(main);
  if (told) assert.equal(text, '');
  else await waitBox(main, 'Where the formula comes from');
  assert.ok(!text.includes('Slopes'));
  if (told) {
    await ui(main, '.toast button:has-text("Go to window")').click();
    await sleep(1200);
    const states = await me.ctx.serviceWorkers()[0].evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['popup'] })).map((w) => w.state));
    assert.deepEqual(states, ['normal']); // it came back by itself
    await main.bringToFront();
    await me.use('answer', 'Long');
    await waitBox(main, 'Where the formula comes from');
  }
  await win.close();
  await me.clear(main);
});

test('3: a page that does not draw: it says so, and adds nothing', async () => {
  await me.fresh('Long');
  const win = await me.pop('Long');
  await scrollTo(win, 0);
  // As in a window that is minimized or covered: our script there gets no frames.
  const cdp = await me.ctx.newCDPSession(win);
  const worlds = [];
  cdp.on('Runtime.executionContextCreated', ({ context }) => context.auxData.type === 'isolated' && worlds.push(context.id));
  await cdp.send('Runtime.enable');
  await sleep(300);
  const all = (expression) => Promise.all(worlds.map((contextId) => cdp.send('Runtime.evaluate', { contextId, expression })));
  await all('globalThis.was = requestAnimationFrame; globalThis.requestAnimationFrame = () => 0');
  await main.bringToFront();
  await me.use('answer', 'Long');
  await toast(main, 'The newest answer in \u201cLong\u201d is out of sight');
  assert.equal(await boxText(main), '');
  await all('globalThis.requestAnimationFrame = globalThis.was');
  await me.use('answer', 'Long');
  await waitBox(main, 'Where the formula comes from');
  await win.close();
  await me.clear(main);
});

test('6: project on, not sent, and the person goes to another page: they stay there', async () => {
  await project();
  await me.fresh();
  await me.askAbout('So every angle', 'Why?', 'Angle');
  const win = await me.pop('Angle');
  await waitBox(win, 'Angle: Why?');
  await sleep(1500);
  await win.evaluate(() => history.pushState({}, '', '/recents'));
  await me.clear(win);
  await sleep(3000);
  assert.equal(win.url(), 'https://claude.ai/recents');
  assert.equal(await boxText(win), '', 'the question has no business there');
  assert.ok(!(await me.node('Angle')).plain);
  await win.close();
});

test('10: the project was turned off since: a plain side chat says nothing about it', async () => {
  me.site.projects[ID].noBox = true;
  await me.fresh();
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'Factor when');
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').fill('When?');
  await ui(main, 'input#s').fill('Factor');
  await ui(main, 'textarea').press('Enter');
  await toast(main, 'could not be opened, so \u201cFactor\u201d is a normal chat');
  await project({ on: false });
  await sleep(1500);
  const win = await me.pop('Factor');
  await toast(win, 'Question about Factor added');
  await win.close();
  me.site.projects[ID].noBox = false;
});

test('10: "Use this project" after the extension was updated says that the page needs a reload', async () => {
  await me.ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.remove(['project', 'projectTip']));
  const page = await me.openPage('https://claude.ai/project/' + ID);
  await toast(page, 'Keep new side chats together');
  await me.ctx.serviceWorkers()[0].evaluate(() => chrome.runtime.reload()).catch(() => {});
  await sleep(2500);
  await ui(page, '.toast button:has-text("Use this project")').click();
  await toast(page, 'reload this page');
  await page.close();
  me.sentNothingElse();
});

test('data as 0.4.0 stored it: everything is there, opens, and can be used', async () => {
  const him = await makeTester();
  try {
    const page = await him.start('https://claude.ai/new');
    Object.assign(him.site.chats, old.chats);
    await him.set(old.storage);
    await him.resize(1536, 860);
    await him.openPage(GUIDE, page);
    await scrollTo(page, 0);
    await seeMarks(page, ['1', '\u2713']);
    await scrollTo(page, 500);
    await seeMarks(page, ['3']);
    await page.keyboard.press('Alt+m');
    await ui(page, '.row').first().waitFor();
    assert.deepEqual(await rows(page), [['1', 'Algebra', 1, ''], ['1.1', 'Half', 2, ''], ['\u2713', 'Discriminant', 1, 'Done'], ['3', 'Not sent', 1, 'Not sent']]);
    assert.match(await ui(page, '.strip').innerText(), /1 passage picked/);
    await shot(page, '85-data-from-040');
    await page.keyboard.press('Alt+1');
    const c = await side(page);
    assert.equal(c.url(), old.storage.tree.nodes.n2.url);
    await sleep(1500); // a chat that has just opened takes the focus, and a selection with it
    await select(c, 'Start from', 'and divide by');
    await him.use(null, 'Algebra');
    await waitBox(page, HEAD);
    await page.keyboard.press('Alt+3');
    await waitBox(await him.frame('Not sent'), 'Show me with a drawing');
    const { tree, boxWidth } = await him.stored();
    assert.equal(boxWidth, old.storage.boxWidth);
    for (const [id, was] of Object.entries(old.storage.tree.nodes)) {
      const { usage, ...rest } = was;
      const { usage: now, ...left } = tree.nodes[id];
      delete left.title; // new: what claude.ai calls it, noted once it was opened
      assert.deepEqual(left, rest, id);
    }
    him.sentNothingElse();
  } finally {
    await him.end();
  }
});
