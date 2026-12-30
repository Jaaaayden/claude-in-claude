// One Claude project for all side chats: chosen on its page or by its link, and what happens when that
// page is not as hoped. The mock project page is a guess: the real one was never seen.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, box, boxText, waitBox, select, scrollTo, side, pane, press, asks, tabs, toast, rect } = require('./person.js');

const ID = '0190aaaa-bbbb-7ccc-8ddd-eeeeffff0000';
const PAGE = 'https://claude.ai/project/' + ID;
let me;
let main;
before(async () => {
  me = await makePerson();
  me.site.projects[ID] = { name: 'Side chats' };
  main = await me.start();
  await me.resize(1536, 860);
});
after(() => me.end());
beforeEach(() => { me.site.projects = { [ID]: { name: 'Side chats' } }; });
const settle = (ms = 500) => main.waitForTimeout(ms);
const stored = async () => (await me.stored()).project;
const opened = () => me.site.requests.filter((r) => /^GET \/(new|project\/[\w-]+)$/.test(r));
const node = async (name) => Object.values((await me.stored()).tree.nodes).find((n) => n.subject === name);
const preset = async (text, subject) => {
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, text);
  return asks(main, main, 'Why?', { subject });
};
// The same, when the project will not open: the page in the box is replaced on the way.
const presetPlain = async (text, subject, question) => {
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, text);
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').fill(question);
  await ui(main, 'input#s').fill(subject);
  await ui(main, 'textarea').press('Enter');
  await toast(main, 'could not be opened, so \u201c' + subject + '\u201d is a normal chat');
  return side(main, question);
};
// group: stay on the first card, the one about Claude's list, which is there while no project is used.
async function openCard(group) {
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=project]').click();
  await ui(main, '.card').waitFor();
  await settle(350);
  if (group || !(await ui(main, '.card [data-do=use-project]').isVisible())) return;
  await ui(main, '.card [data-do=use-project]').click();
  await settle(350);
}

let early;
test('without a project a side chat starts as before, and the card tells how to use one', async () => {
  early = await preset('A quadratic has the form', 'Early');
  await me.sends(early);
  assert.deepEqual(opened(), ['GET /new']);
  await openCard(true);
  assert.match(await ui(main, '.card').innerText(), /Keep it with its main chat/);
  await ui(main, '.card [data-do=use-project]').click();
  await settle(350);
  await shot(main, '61-how-to');
  assert.match(await ui(main, '.card').innerText(), /A classic project, one without a coordinator/);
  assert.equal(await ui(main, '.card a').getAttribute('href'), 'https://claude.ai/projects');
  // Only links of claude.ai projects.
  for (const bad of ['https://claude.ai.evil.example/project/' + ID, GUIDE, 'Side chats']) {
    await ui(main, 'input#p').fill(bad);
    await ui(main, 'input#p').press('Enter');
    assert.ok(await ui(main, '.wrong').isVisible(), bad);
  }
  assert.ok(!(await stored()), 'nothing chosen yet');
  await main.keyboard.press('Escape');
  await me.sends(await preset('The discriminant', 'Second'));
});

test('"Use this project" on its page: new side chats start there, filled and not sent', async () => {
  const page = await me.openPage(PAGE);
  await toast(page, 'Keep new side chats together in this project?');
  await page.waitForTimeout(400);
  await shot(page, '62-on-the-project-page');
  await ui(page, '.toast button:has-text("Use this project")').click();
  await toast(page, 'New side chats start in \u201cSide chats\u201d');
  assert.deepEqual(await stored(), { id: ID, name: 'Side chats', on: true });
  await page.close();
  me.site.requests.length = 0;
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').waitFor();
  assert.match(await ui(main, '.card .foot').innerText(), /In \u201cSide chats\u201d\. Then press Send there/);
  await ui(main, 'textarea').fill('Why add that square?');
  await ui(main, 'input#s').fill('Square');
  await ui(main, 'textarea').press('Enter');
  await ui(main, '.card').waitFor({ state: 'hidden' });
  const chat = await side(main, 'Why add that square?');
  assert.equal(chat.url(), PAGE);
  assert.deepEqual(opened(), ['GET /project/' + ID]);
  await settle(1500);
  await shot(main, '63-in-the-project');
  // Only the message box was filled, not the project's own fields.
  assert.equal(await chat.locator('#instructions').inputValue(), '');
  assert.equal(await chat.locator('.files').textContent(), 'Add text to the files');
  me.sentNothingElse();
  await me.sends(chat);
  assert.equal(Object.values(me.site.inProject).length, 1);
  const n = await node('Square');
  assert.ok(/\/chat\//.test(n.url) && !n.plain && !n.seed, JSON.stringify(n));
});

test('a chat that keeps the project in its address is linked, and opens again after a reload', async () => {
  me.site.projects[ID].inside = true;
  const chat = await preset('So every angle', 'Angle');
  await me.sends(chat);
  assert.match((await node('Angle')).url, new RegExp('/project/' + ID + '/chat/'));
  await me.openPage(GUIDE, main);
  await ui(main, '.tab[aria-current=true]:has-text("Angle")').waitFor();
  const again = await side(main);
  await again.waitForFunction(() => document.querySelector('[data-testid=assistant-message]'));
  assert.equal(await ui(main, '.toast:has-text("another chat")').count(), 0);
});

test('no message box on the project page: a normal chat, and one sentence that says so', async () => {
  me.site.projects[ID].noBox = true;
  me.site.requests.length = 0;
  const chat = await presetPlain('Factor when the roots', 'Factor', 'When does this fail?');
  assert.ok((await ui(main, '.toast').innerText()).startsWith('\u201cSide chats\u201d could not'));
  await settle();
  await shot(main, '64-no-message-box');
  assert.equal(chat.url(), 'https://claude.ai/new');
  assert.deepEqual(opened(), ['GET /project/' + ID, 'GET /new']);
  assert.equal((await boxText(chat)).split('When does this fail?').length - 1, 1, 'once');
  me.sentNothingElse();
  await me.sends(chat);
  assert.ok((await node('Factor')).url);
});

test('the project is gone: the same', async () => {
  me.site.projects = {};
  const chat = await presetPlain('An angle inscribed', 'Arc', 'Why?');
  assert.equal(chat.url(), 'https://claude.ai/new');
  // Not sent, then loaded again: it does not wait for the project a second time.
  me.site.requests.length = 0;
  await me.openPage(GUIDE, main);
  await ui(main, '.tab[aria-current=true]:has-text("Arc")').waitFor(); // it was open, and is again
  await side(main, 'Why?');
  assert.ok(!opened().some((r) => r.includes('/project/')), opened().join());
  me.sentNothingElse();
});

test('a side chat that is not sent yet moves to its own window: the project there as well, or a normal chat', async () => {
  const pop = async () => {
    const wait = me.ctx.waitForEvent('page');
    await press(main, 'pop');
    const win = await wait;
    await win.waitForFunction(() => window.ready, null, { timeout: 20000 });
    return win;
  };
  await preset('The derivative is the limit', 'Slope');
  let win = await pop();
  await waitBox(win, 'Slope: Why?');
  assert.equal(win.url(), PAGE);
  assert.equal(await ui(win, '.toast:has-text("Keep new side chats")').count(), 0);
  await win.close();
  me.site.projects[ID].noBox = true;
  await main.bringToFront();
  await settle();
  await presetPlain('The chain rule says', 'Chain', 'And then?');
  me.site.projects[ID].noBox = false;
  await preset('Every quadratic is solved', 'Solved');
  me.site.projects[ID].noBox = true;
  win = await pop();
  await win.waitForURL('https://claude.ai/new', { timeout: 20000 });
  await waitBox(win, 'Solved: Why?');
  await toast(win, 'so \u201cSolved\u201d is a normal chat');
  await win.close();
  me.sentNothingElse();
});

test('turned off, and on again', async () => {
  await main.bringToFront();
  await me.openPage(GUIDE, main);
  await openCard();
  assert.match(await ui(main, '.card').innerText(), /In \u201cSide chats\u201d/);
  assert.equal(await ui(main, '.card a').getAttribute('href'), PAGE);
  await shot(main, '65-chosen');
  await ui(main, '.card [data-do=turn]').click();
  await toast(main, 'New side chats start as normal chats');
  await main.keyboard.press('Escape');
  me.site.requests.length = 0;
  const chat = await preset('The area of a circle', 'Area');
  assert.equal(chat.url(), 'https://claude.ai/new');
  assert.ok(!opened().some((r) => r.includes('/project/')));
  await openCard();
  await shot(main, '66-turned-off');
  await ui(main, 'button:has-text("Use \u201cSide chats\u201d again")').click();
  assert.equal((await stored()).on, true);
});

test('by its link: the name comes once the project has opened', async () => {
  const other = '0190cccc-dddd-7eee-8fff-000011112222';
  me.site.projects[other] = { name: 'Questions' };
  await openCard();
  await ui(main, 'input#p').fill('claude.ai/project/' + other + '?tab=chats');
  await ui(main, '.card [data-do=paste]').click();
  await toast(main, 'New side chats start in your project');
  await main.keyboard.press('Escape');
  const chat = await preset('Work through one part', 'Parts');
  assert.equal(chat.url(), 'https://claude.ai/project/' + other);
  await settle();
  assert.deepEqual(await stored(), { id: other, name: 'Questions', on: true });
});

test('waved away once, the offer does not come back by itself, but the card still has it', async () => {
  await me.ctx.serviceWorkers()[0].evaluate(() => chrome.storage.local.remove(['project', 'projectTip']));
  const page = await me.openPage(PAGE);
  await toast(page, 'Keep new side chats together');
  await ui(page, '.toast .icon').click();
  await page.waitForTimeout(400);
  await me.openPage(PAGE, page);
  await page.waitForTimeout(1500);
  assert.equal(await ui(page, '.toast').isVisible(), false);
  await page.keyboard.press('Alt+m');
  await ui(page, '.list [data-do=project]').click();
  await ui(page, '.card [data-do=use-project]').click();
  await ui(page, '.card .go:has-text("Use this project")').click();
  assert.equal((await stored()).id, ID);
  await page.close();
});

test('side chats from before the project still open where they were', async () => {
  await main.bringToFront();
  await me.openPage(GUIDE, main);
  await ui(main, '.tab:has-text("Early")').click();
  const chat = await side(main);
  assert.match(chat.url(), /^https:\/\/claude\.ai\/chat\/bbbb0001/);
  assert.equal(await ui(main, '.toast.bad').count(), 0);
});

test('in the dark', async () => {
  me.site.flags = { dark: true };
  await me.openPage(GUIDE, main);
  await openCard();
  await shot(main, '67-dark-project');
  me.sentNothingElse();
  const odd = me.site.requests.filter((r) => r.startsWith('POST') && r !== 'POST /mock/send');
  assert.deepEqual(odd, []);
});
