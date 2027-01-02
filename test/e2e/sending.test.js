// Between Send and the first words of an answer: claude.ai makes the chat, which can take seconds.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, asks, boxText } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson({ ext: process.env.EXT });
  main = await me.start();
});
after(() => me.end());

async function ask(i, question) {
  await main.evaluate((i) => { window.focus(); getSelection().selectAllChildren([...document.querySelectorAll('.md p')].at(i)); }, i);
  const chat = await asks(main, main, question);
  await chat.waitForTimeout(1600);
  // Was that card on screen in any frame that was drawn?
  await chat.evaluate(() => {
    window.cards = [];
    const look = () => { const c = document.querySelector('#card'); if (c && c.checkVisibility()) window.cards.push(c.innerText); requestAnimationFrame(look); };
    look();
  });
  return chat;
}
const sends = async (chat, key) => {
  me.pressed.push(await boxText(chat));
  await (key ? chat.locator('[data-testid=chat-input]').press('Enter') : chat.click('#send'));
};
const dots = () => ui(main, '.pane.on .works').count();
const arrives = (chat) => chat.waitForFunction(() => location.pathname.includes('/chat/') && document.querySelector('[data-is-streaming=false]'));

test('two side chats sent together both show at once that they are at work, without a card that only says Loading', async () => {
  me.site.flags = { wait: 4000, card: true };
  await me.openPage(GUIDE, main);
  const a = await ask(0, 'First question');
  const b = await ask(1, 'Second question');
  await sends(a);
  await sends(b, true);
  await main.waitForTimeout(400);
  await shot(main, '130-both-sending');
  assert.equal(await dots(), 2);
  assert.equal(await ui(main, '.toast').evaluate((t) => !t.hidden && !t.inert), false, 'the hint to press Send is gone');
  await Promise.all([arrives(a), arrives(b)]);
  await main.waitForTimeout(700);
  assert.deepEqual([await a.evaluate(() => window.cards), await b.evaluate(() => window.cards)], [[], []]);
  assert.equal(await dots(), 0);
});

test('one that is being made stays, however many others are opened', async () => {
  me.site.flags = { wait: 25000 };
  const c = await ask(2, 'Third question');
  await sends(c);
  await main.waitForTimeout(400);
  for (let i = 3; i < 6; i++) await ask(i, 'Later question ' + i);
  assert.equal(c.isDetached(), false);
  await arrives(c);
  await main.waitForTimeout(600);
  const { tree } = await me.stored();
  assert.ok(Object.values(tree.nodes).find((n) => n.question === 'Third question').url, 'and it is on the map');
});

test('a card with something to say shows, and a Send that failed does not count as work for ever', async () => {
  me.site.flags = { wait: 2000, card: 'Connect GitHub to go on', fails: true };
  await me.openPage(GUIDE, main);
  const d = await ask(-1, 'Fourth question');
  me.site.flags = {};
  await sends(d);
  me.pressed.pop(); // it never arrives
  await main.waitForTimeout(400);
  const before = await dots();
  await d.waitForTimeout(2200);
  assert.deepEqual([...new Set(await d.evaluate(() => window.cards))].map((t) => t.split('\n')[0]), ['Connect GitHub to go on']);
  assert.ok(before >= 1);
  await d.waitForTimeout(6000); // typed soon after Send, it may still be on its way
  await d.locator('[data-testid=chat-input]').press('End');
  await main.keyboard.type(' again');
  await main.waitForTimeout(700);
  assert.equal(await dots(), before - 1);
  assert.match(await boxText(d), /Fourth question/);
  me.sentNothingElse();
});
