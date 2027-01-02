// A side chat in Claude's own list: the person opens Rename, and the name goes in by itself.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, select, scrollTo, asks, press } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  main = await me.start();
  await me.resize(1536, 860);
});
after(() => me.end());
const node = async (name) => Object.values((await me.stored()).tree.nodes).find((n) => n.subject === name);
async function sent(text, question, subject) {
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, text);
  const chat = await asks(main, main, question, { subject });
  await me.sends(chat);
  for (let i = 0; i < 30 && !(await node(subject)).title; i++) await main.waitForTimeout(200);
  return chat;
}
// What Rename does on a page: a field with the old name, focused, in the row of that chat or in a dialog.
const rename = (where, { title, href, tag = 'input', type = '', late }) => where.evaluate(([title, href, tag, type, late]) => {
  document.querySelector('#test-row')?.remove();
  const row = document.createElement('div');
  row.id = 'test-row';
  const el = document.createElement(tag);
  if (type) el.type = type;
  if (tag === 'div') el.contentEditable = 'true';
  const put = () => (tag === 'div' ? (el.textContent = title) : (el.value = title));
  if (href) row.append(Object.assign(document.createElement('a'), { href, textContent: 'chat' }));
  row.append(el);
  document.querySelector('nav').append(row);
  if (!late) put();
  el.focus();
  if (late) setTimeout(put, 20);
}, [title, href, tag, type, late]);
const field = async (where) => {
  await where.waitForTimeout(250);
  return where.evaluate(() => { const el = document.querySelector('#test-row').lastChild; return el.value ?? el.textContent; });
};

// A row as in the page's own list.
const listed = (where, items) => where.evaluate((items) => {
  document.querySelector('#test-list')?.remove();
  const box = document.createElement('div');
  box.id = 'test-list';
  for (const [href, title, how] of items) {
    const a = Object.assign(document.createElement('a'), { href });
    a.style.cssText = 'display:flex;align-items:center;width:200px;font:14px/20px system-ui;' + (how === 'low' ? 'height:22px;overflow:hidden' : 'min-height:32px');
    const name = Object.assign(document.createElement('span'), { textContent: title });
    name.style.cssText = 'min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis';
    a.append(name);
    box.append(a);
  }
  document.querySelector('nav').append(box);
}, items);
const line = (where, i) => where.evaluate((i) => {
  const name = document.querySelectorAll('#test-list a span')[i];
  const css = (when) => getComputedStyle(name, when).content;
  return { text: name.textContent, below: css('::after'), before: css('::before'), high: name.getBoundingClientRect().height };
}, i);

test('in Claude\u2019s own list a side chat says whose it is, and nothing else there changes', async () => {
  await sent('A quadratic has the form', 'Why that form?', 'Form');
  await main.waitForTimeout(800);
  assert.equal(await ui(main, '.toast').isVisible(), false, 'no tip');
  await sent('The discriminant', 'What does it tell?', 'Discriminant');
  const at = new URL((await node('Form')).url).pathname;
  const trip = '/chat/cccc3333-trip-plan';
  await listed(main, [[at, 'Popularity of AI harness repos'], [trip, 'Trip plan'], [at, 'In a low row', 'low'], [at, 'Subchat of Math: renamed']]);
  await main.waitForTimeout(600);
  await shot(main, '97-in-claudes-list');
  const of = '"\u21b3\u00a0Math study guide"';
  const one = await line(main, 0);
  const look = await main.evaluate(() => { const s = getComputedStyle(document.querySelector('#test-list a span'), '::after'); return [parseFloat(s.fontSize), parseFloat(s.opacity)]; });
  assert.ok(look[0] <= 10 && look[1] <= 0.5, 'small and faint: ' + look);
  assert.deepEqual([one.text, one.below, one.high > 26], ['Popularity of AI harness repos', of, true]);
  assert.deepEqual((({ below, before }) => [below, before])(await line(main, 1)), ['none', 'none']);
  assert.deepEqual((({ below, before }) => [below, before.startsWith('"\u21b3')])(await line(main, 2)), ['none', true], 'no room for a second line');
  assert.deepEqual((({ below, before }) => [below, before])(await line(main, 3)), ['none', 'none'], 'it says so itself');
  // The page draws its list again, and shows another chat in the same place.
  await listed(main, [[trip, 'Trip plan'], [at, 'Popularity of AI harness repos']]);
  await main.waitForTimeout(600);
  assert.equal((await line(main, 0)).below, 'none');
  assert.equal((await line(main, 1)).below, of);
  await main.evaluate((trip) => (document.querySelectorAll('#test-list a')[1].href = trip, document.querySelector('#test-list').append('.')), trip);
  await main.waitForTimeout(600);
  assert.equal((await line(main, 1)).below, 'none');
  await main.evaluate(() => document.querySelector('#test-list').remove());
});

test('Rename in the list: the better name goes in, however the field is made, and can be undone', async () => {
  const { title } = await node('Form');
  assert.ok(title);
  for (const how of [{}, { late: true }, { type: 'text' }, { tag: 'textarea' }, { tag: 'div' }]) {
    await rename(main, { title, ...how });
    assert.equal(await field(main), 'Subchat of Math study guide: Form', JSON.stringify(how));
  }
  await rename(main, { title });
  await field(main);
  await main.keyboard.press('Control+z');
  assert.equal(await field(main), title);
  await main.keyboard.type('!'); // and it stays as the person wants it
  await main.evaluate(() => { const el = document.querySelector('#test-row').lastChild; el.blur(); el.focus(); });
  assert.ok(!(await field(main)).startsWith('Subchat'));
});

test('other fields and other chats are left alone', async () => {
  const { title } = await node('Form');
  for (const [how, want] of [[{ title: 'Trip plan' }, 'Trip plan'], [{ title: 'Math study guide' }, 'Math study guide'], [{ title: '' }, ''], [{ title, type: 'search' }, title]]) {
    await rename(main, how);
    assert.equal(await field(main), want, JSON.stringify(how));
  }
});

test('two side chats with the same title: the link beside the field tells which, and without one nothing happens', async () => {
  const form = await node('Form');
  const other = await node('Discriminant');
  const worker = me.ctx.serviceWorkers()[0];
  await worker.evaluate(async ([id, title]) => {
    const { tree, rev } = await chrome.storage.local.get(['tree', 'rev']);
    tree.nodes[id].title = title;
    await chrome.storage.local.set({ tree, rev: (rev || 0) + 1 });
  }, [other.id, form.title]);
  const page = await me.openPage(GUIDE); // its side chats are not loaded, so nothing corrects the title
  await page.waitForTimeout(500);
  await rename(page, { title: form.title });
  assert.equal(await field(page), form.title);
  await rename(page, { title: form.title, href: new URL(other.url).pathname });
  assert.equal(await field(page), 'Subchat of Math study guide: Discriminant');
  await page.close();
});

test('the menu of a side chat shows how, with its own name to copy', async () => {
  if (!(await ui(main, '.panel').isVisible())) await main.locator('body').press('Alt+x');
  await press(main, 'group', 'Discriminant');
  await ui(main, '.card').getByText('Subchat of Math study guide: Discriminant').waitFor();
  await ui(main, '.card [data-do=copy-name]').click();
  await ui(main, '.card').getByText('Copied').waitFor();
  me.sentNothingElse();
});
