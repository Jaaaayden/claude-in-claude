// Every way text goes from one chat to another, with a long answer, a code block and a formula: all of it
// must arrive, in order and unchanged.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, ui, box, boxText, select, scrollTo, side, pane, press, asks, toast, waitBox } = require('./person.js');
const { LONG } = require('../mock/guide.js');

let me;
let main;
let first;
let second;
const BIG = 'eeee5555-long';
before(async () => {
  me = await makePerson();
  me.site.chats[BIG] = { title: 'Long guide', messages: [{ role: 'user', html: '<p>Everything about slopes, please.</p>' }, { role: 'assistant', html: LONG.html }] };
  main = await me.start('https://claude.ai/chat/' + BIG);
  await me.resize(1860, 1000);
});
after(() => me.end());

const clear = async (page) => {
  await box(page).click();
  await page.locator('body').press('Control+a');
  await page.locator('body').press('Delete');
  await main.waitForTimeout(200);
};
// Waits for the long answer in the message box of `page`: all parts, each once and in order. Returns the
// text. quoted: each line starts with '> '.
async function whole(page, { quoted = true } = {}) {
  await waitBox(page, LONG.end);
  await main.waitForTimeout(400);
  const text = await boxText(page);
  assert.ok(!/\u00a0/.test(text), 'a hard space would break code');
  const lines = text.split('\n').map((l) => (quoted ? l.replace(/^> ?/, '') : l)).filter((l) => l.trim());
  let at = -1;
  for (const part of LONG.lines) {
    const next = lines.indexOf(part, at + 1);
    assert.ok(next > at, 'missing or out of order: ' + JSON.stringify(part) + '\nafter: ' + JSON.stringify(lines[at]) + '\n' + text.length + ' characters');
    at = next;
  }
  assert.equal(lines.filter((l) => l === LONG.lines[0]).length, 1);
  return text;
}
const all = (page) => select(page, LONG.start, LONG.end);

test('main -> side: a long selection with code and a formula', async () => {
  await scrollTo(main, 0);
  await all(main);
  first = await asks(main, main, 'LONG answer please', { subject: 'First', mode: 'passages' });
  assert.equal(await whole(first), (await me.sends(first), me.site.sent.at(-1)), 'and that is what is sent');
});

test('main -> side: with the whole reply as context, and from a bit of code only', async () => {
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'Slopes, part 3 of 40');
  second = await asks(main, main, 'And this?', { subject: 'Second', mode: 'answer' });
  await whole(second, { quoted: false });
  await me.sends(second);
  await main.evaluate(() => window.focus());
  await select(main, LONG.code[1].trim(), LONG.code[3].trim());
  await main.locator('body').press('Alt+w');
  await ui(main, '.choice:has-text("Second")').click();
  await toast(main, 'added to');
  const text = await boxText(second);
  assert.ok(text.includes('> ' + LONG.code[1].trim() + '\n> ' + LONG.code[2] + '\n> ' + LONG.code[3]), text);
  await clear(second);
});

test('side -> side: a selection, and the latest answer while the chat is scrolled up', async () => {
  await scrollTo(first, 99999);
  await scrollTo(first, 0);
  await first.evaluate(() => { document.querySelector('#list').scrollTop = 99999; });
  await main.waitForTimeout(400);
  await all(first);
  await first.locator('body').press('Alt+w'); // there is one other side chat, so no question which
  await whole(second);
  await clear(second);
  await scrollTo(first, 0); // its last answer is no longer on the page
  await box(second).press('Alt+l');
  await ui(main, 'input[value=answer]').check();
  await ui(main, '.choice:has-text("First")').click();
  await whole(second);
  assert.ok((await first.evaluate(() => document.querySelector('#list').scrollTop)) < 5, 'and it is back where it was');
  await clear(second);
});

test('side -> main: a selection, and the last answer while the chat is scrolled up, below a draft', async () => {
  await scrollTo(first, 99999);
  await all(first);
  await (await pane(main, 'First')).locator('[data-do=use]').click();
  await whole(main);
  await clear(main);
  await main.keyboard.insertText('My draft');
  await first.evaluate(() => getSelection().removeAllRanges());
  await scrollTo(first, 0);
  await (await pane(main, 'First')).locator('[data-do=use]').click();
  await ui(main, '.menu:last-child [data-do=answer]').click();
  assert.ok((await whole(main)).startsWith('My draft'));
  await clear(main);
});

test('side -> main: a selection over two messages arrives whole', async () => {
  await box(second).click();
  await second.locator('body').pressSequentially('Shorter?');
  await me.sends(second);
  await scrollTo(second, 99999);
  await select(second, 'Shorter?', 'and divide by');
  await (await pane(main, 'Second')).locator('[data-do=use]').click();
  await waitBox(main, 'and divide by');
  const text = await boxText(main);
  assert.ok(text.includes('> Shorter?') && text.includes('> ### Where the formula comes from') && text.includes('> Start from $ax^2 + bx + c = 0$ and divide by'), text);
  await clear(main);
});

test('code the person pasted themselves keeps its lines, in a selection and in the whole chat', async () => {
  const typed = 'Why does this fail?\n' + LONG.code.join('\n');
  me.site.chats['ffff6666-typed'] = { title: 'Typed', messages: [{ role: 'user', html: '<p>' + typed.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>' }, { role: 'assistant', html: '<p>It divides by zero.</p>' }] };
  const page = await me.openPage('https://claude.ai/chat/ffff6666-typed');
  await select(page, 'Why does this fail?', LONG.code[3]);
  const chat = await asks(page, page, 'And this line?', { subject: 'Typed', mode: 'passages' });
  assert.ok((await boxText(chat)).includes('> Why does this fail?\n> ' + LONG.code.join('\n> ')), await boxText(chat));
  await page.evaluate(() => window.focus());
  await select(page, 'It divides');
  const other = await asks(page, page, 'Always?', { subject: 'Zero', mode: 'chat' });
  assert.ok((await boxText(other)).includes('**Me:** ' + typed), await boxText(other));
  me.sentNothingElse();
  await page.close();
});

test('a side chat in its own window: in both directions', async () => {
  const wait = me.ctx.waitForEvent('page');
  await press(main, 'pop', 'First');
  const win = await wait;
  await win.waitForFunction(() => window.ready);
  await win.waitForTimeout(900);
  // Out of it, by the button on the selection.
  await win.bringToFront();
  const line = win.locator('[data-testid=assistant-message] p').last();
  await line.scrollIntoViewIfNeeded();
  await all(win);
  await win.keyboard.press('Alt+b');
  await whole(main);
  await clear(main);
  // Out of it, by the button in the panel: selected there, then nothing selected.
  await all(win);
  await main.bringToFront();
  await (await pane(main, 'First')).locator('[data-do=use]').click();
  await whole(main);
  await clear(main);
  await win.evaluate(() => getSelection().removeAllRanges());
  await (await pane(main, 'First')).locator('[data-do=use]').click();
  await ui(main, '.menu:last-child [data-do=answer]').click();
  await whole(main);
  await clear(main);
  // Into it.
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await all(main);
  await main.locator('body').press('Alt+w');
  await ui(main, '.choice:has-text("First")').click();
  await whole(win);
  await win.close();
  me.sentNothingElse();
});

test('the pill in its own window offers "Use in main chat", and only there', async () => {
  await main.bringToFront();
  const wait = me.ctx.waitForEvent('page');
  await press(main, 'pop', 'Second');
  const win = await wait;
  await win.waitForFunction(() => window.ready);
  await win.waitForTimeout(900);
  const line = win.locator('p:has-text("Take square roots")').last();
  await line.scrollIntoViewIfNeeded();
  const r = await line.boundingBox();
  await win.mouse.move(r.x + 2, r.y + 12);
  await win.mouse.down();
  await win.mouse.move(r.x + 120, r.y + 12, { steps: 4 });
  await win.mouse.up();
  await ui(win, '.pill [data-do=back]').waitFor();
  await ui(win, '.pill [data-do=back]').click();
  await waitBox(main, 'Take square');
  await win.close();
  await clear(main);
  await scrollTo(main, 0);
  await main.evaluate(() => window.focus());
  await select(main, 'Slopes, part 3 of 40');
  await ui(main, '.pill').waitFor();
  assert.equal(await ui(main, '.pill [data-do=back]').count(), 0);
  me.sentNothingElse();
});
