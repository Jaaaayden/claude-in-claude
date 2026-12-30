// The savings popup, from what the extension measured on the mock chat.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, shot, ui, box, select, scrollTo, asks } = require('./person.js');
const S = require('../../src/lib/savings.js');

let me;
let main;
let popup;
before(async () => {
  me = await makePerson();
  main = await me.start();
});
after(() => me.end());

const meter = async (ready) => {
  for (let i = 0; i < 40; i++) {
    const { meter } = await me.stored();
    if (meter && ready(meter)) return meter;
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.fail('never measured: ' + JSON.stringify((await me.stored()).meter));
};
const mainId = (m) => Object.keys(m.main)[0];
const live = (m) => Object.values(m.main[mainId(m)]?.turns || {}).filter((t) => t[2]).length;

// Opens the popup as a page. on: the page it was opened over, as Chrome itself would report it.
async function open(on) {
  const worker = me.ctx.serviceWorkers()[0];
  const id = on && (await worker.evaluate(async (url) => (await chrome.tabs.query({})).find((t) => t.active && t.id && url), on.url()))?.id;
  const page = await me.ctx.newPage();
  await page.setViewportSize({ width: 300, height: 430 });
  await page.addInitScript((id) => { chrome.tabs.query = async () => (id ? [{ id }] : []); }, id);
  await page.goto('chrome-extension://' + new URL(worker.url()).host + '/src/popup.html');
  await page.waitForFunction(() => document.querySelector('#big').textContent);
  return page;
}

test('before any side question the popup says what to do', async () => {
  popup = await open(null);
  assert.equal(await popup.innerText('#big'), 'Nothing to count yet');
  assert.equal(await popup.locator('#parts').isVisible(), false);
  assert.equal(await popup.locator('#list').isVisible(), false);
  await shot(popup, 's1-empty');
  await popup.close();
});

test('a side question and a later main question are measured, as sizes only', async () => {
  await main.bringToFront();
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  const frame = await asks(main, main, 'Why add that square?');
  await frame.click('#model');
  await frame.click('#menu button:text-is("Haiku 4.5")');
  await me.sends(frame);
  const first = await meter((m) => m.side.length === 1 && Object.keys(m.main).length === 1);
  const r = first.side[0];
  assert.equal(r.model, 'Haiku 4.5');
  assert.equal(r.main, 'Opus 5.6 High');
  assert.equal(r.q - r.quoted, 'Why add that square?'.length);
  assert.ok(r.a > 0 && r.ctx > 500, JSON.stringify(r));
  assert.equal(live(first), 0, 'old messages are not new questions');

  await box(main).click();
  await main.keyboard.type('And the next topic?');
  await me.sends(main);
  const later = await meter((m) => live(m) === 1);
  assert.equal(later.side.length, 1);
  assert.ok(!/square|topic|Algebra/.test(JSON.stringify(later)), 'text was stored');
  assert.ok(S.savings(later).clean > 0);
  me.sentNothingElse();
});

test('the popup shows the saving for this chat and for all', async () => {
  const s = S.savings(await meter(() => true));
  popup = await open(main);
  assert.equal(await popup.innerText('#big'), S.money(s.dollars) + (s.dollars < 0 ? ' more' : ' saved'));
  assert.match(await popup.innerText('#sub'), /over 1 side question$/);
  assert.equal(await popup.getAttribute('#one', 'aria-pressed'), 'true');
  await shot(popup, 's2-light');
  await popup.click('#all');
  assert.equal(await popup.getAttribute('#all', 'aria-pressed'), 'true');
  await popup.emulateMedia({ colorScheme: 'dark' });
  await shot(popup, 's3-dark');
});

test('its button opens the list of side chats', async () => {
  await popup.click('#list');
  await main.bringToFront();
  await ui(main, '.row').first().waitFor();
});
