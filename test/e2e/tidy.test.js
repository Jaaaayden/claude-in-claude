// What stands where, and what can be taken back: the button on a selection, picked passages, names and cards.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, select, scrollTo, painted, asks, press, pane, tabs, rect, side, option } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  me.site.flags = { floats: true };
  main = await me.start();
  await me.resize(1280, 860);
});
after(() => me.end());
const settle = (ms = 450) => main.waitForTimeout(ms);
const HARNESS = 'https://claude.ai/chat/ffff6666-harness';
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
const top = async () => {
  await main.evaluate(() => (window.focus(), getSelection().removeAllRanges()));
  await scrollTo(main, 0);
};
// Selects by dragging, as the page's own buttons come with the mouse.
async function drags(from, to) {
  await select(main, from, to);
  // Into view, clear of the message box.
  await main.evaluate(() => { const list = document.querySelector('#list'); const r = getSelection().getRangeAt(0).getBoundingClientRect(); const v = list.getBoundingClientRect(); if (r.top > v.bottom - 160) list.scrollTop += r.top - v.top - 120; });
  await settle(300);
  await main.evaluate(() => document.querySelector('#list').dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
  await ui(main, '.pill').waitFor();
  await settle(1200);
}

test('the button on a selection stays clear of the page\u2019s own buttons, the arrow and the message box', async () => {
  for (const [w, h] of [[1280, 860], [1280, 700], [1536, 860], [760, 700]]) {
    await me.resize(w, h);
    for (const [from, to] of [['Here is a study', 'at a time.'], ['A quadratic has', 'on the same arc.'], ['Otherwise complete', 'the quadratic formula:'], ['Factor when', 'secant line:'], ['Geometry', 'Geometry'], ['The area of', 'The area of']]) {
      await top();
      await drags(from, to);
      const pill = await rect(ui(main, '.pill'));
      const where = `${w}x${h} ${from}: ${JSON.stringify(pill)}`;
      for (const css of ['#reply', '#down', 'fieldset']) if (await main.locator(css).isVisible()) assert.ok(apart(pill, await rect(main.locator(css))), css + ' at ' + where);
      assert.ok(pill.left >= 0 && pill.right <= w && pill.top >= 0, where);
      if (w === 1280 && h === 700 && from === 'A quadratic has') await shot(main, '98-long-selection');
    }
  }
  await me.resize(1280, 860);
  await main.locator('#list').evaluate((e) => (e.scrollTop = 460)); // a table, to its last cell
  await settle(350);
  await drags('Function', 'Derivative');
  assert.ok(apart(await rect(ui(main, '.pill')), await rect(main.locator('#down'))));
});

// The rectangle of the selected letters themselves.
const letters = () => main.evaluate(() => {
  const range = getSelection().getRangeAt(0);
  const walk = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT, (n) => (range.intersectsNode(n) && n.nodeValue.trim() && !(n === range.endContainer && !range.endOffset) ? 1 : 2));
  const all = [];
  while (walk.nextNode()) {
    const r = document.createRange();
    r.selectNodeContents(walk.currentNode);
    all.push(...r.getClientRects());
  }
  return { top: Math.min(...all.map((r) => r.top)), bottom: Math.max(...all.map((r) => r.bottom)), left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)) };
});
// As a triple click or a long drag leaves it: up to the start of the paragraph after the table.
const table = () => main.evaluate(() => {
  const t = document.querySelector('table.airy');
  const next = document.querySelector('table.airy + p');
  window.focus();
  getSelection().setBaseAndExtent(t.querySelector('th').firstChild, 0, next, 0);
  document.querySelector('#list').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
});

test('the button joins the page\u2019s own bar in one row, also for a table with much air', async () => {
  await me.openPage(HARNESS, main);
  for (const w of [1280, 1000]) {
    await me.resize(w, 860);
    await top();
    await table();
    await ui(main, '.pill').waitFor();
    await settle(1200);
    const bar = await rect(main.locator('#reply'));
    const pill = await rect(ui(main, '.pill'));
    const where = JSON.stringify({ w, bar, pill });
    assert.ok(Math.abs((bar.top + bar.bottom) / 2 - (pill.top + pill.bottom) / 2) < 3, 'in line: ' + where);
    assert.ok(Math.min(Math.abs(pill.left - bar.right), Math.abs(bar.left - pill.right)) <= 12, 'next to it: ' + where);
    if (w === 1280) await shot(main, '120-beside-reply');
  }
  await me.resize(1280, 860);
});

test('without that bar it stands right under the last selected letters, not under the empty part of the cells', async () => {
  await main.evaluate(() => (window.MOCK.noBar = true));
  await top();
  await table();
  await ui(main, '.pill').waitFor();
  await settle(1200);
  const pill = await rect(ui(main, '.pill'));
  const text = await letters();
  await shot(main, '121-under-the-letters');
  assert.ok(pill.top - text.bottom >= 0 && pill.top - text.bottom <= 14, JSON.stringify({ pill, text }));
  assert.ok(pill.left <= text.right && pill.right >= text.left, JSON.stringify({ pill, text }));
});

test('neither the time the answer came nor its source links go along with a question', async () => {
  await me.openPage(HARNESS, main);
  await top();
  await select(main, 'For your harness', 'about quality.');
  await main.locator('body').press('Alt+q');
  await ui(main, 'input[value=answer]').check();
  await ui(main, 'textarea').fill('Which one is best?');
  await ui(main, 'textarea').press('Enter');
  const chat = await side(main, 'Which one is best?');
  await settle(1500);
  const text = await chat.evaluate(() => document.querySelector('[data-testid=chat-input]').innerText);
  await chat.evaluate(() => { const b = document.querySelector('[data-testid=chat-input]'); b.scrollTop = b.scrollHeight; });
  await shot(main, '122-no-time');
  assert.match(text, /Use Archon as the reference for session journals\.\s*$/);
  assert.ok(text.includes('| Archon | 3 | not found |') && text.includes('| unsorry | 36 | Jul 21 |'), text);
  assert.doesNotMatch(text, /7:33|github\.com|arxiv/);
  await main.keyboard.press('Escape');
  await main.locator('body').press('Alt+x');
});

// A choice in the menu on highlighted text.
const inText = (what) => ui(main, `.on-text .menu:last-child [data-do=${what}]`);
const noMenu = () => ui(main, '.on-text .menu').waitFor({ state: 'detached' });

test('a click on a picked passage offers to clear it, but not a selection, a double click or a link in it', async () => {
  await me.resize(1280, 860);
  await me.openPage(GUIDE, main);
  await top();
  const pick = async (from, to) => (await select(main, from, to), await main.locator('body').press('Alt+a'), await settle(250));
  await pick('Here is a study guide', 'at a time.');
  await pick('Every quadratic is', 'the quadratic formula:');
  assert.equal((await painted(main, 'rh-tray')).length, 2);
  const at = await main.locator('p:has-text("Here is a study guide")').first().boundingBox();
  await main.mouse.dblclick(at.x + 60, at.y + 12);
  await settle();
  assert.ok(await main.evaluate(() => !getSelection().isCollapsed));
  await main.mouse.click(at.x + 60, at.y + 12); // only clears that selection
  await settle();
  await main.mouse.move(at.x + 30, at.y + 12);
  await main.mouse.down();
  await main.mouse.move(at.x + 120, at.y + 12, { steps: 4 });
  await main.mouse.up();
  await settle();
  assert.equal((await painted(main, 'rh-tray')).length, 2, 'still both');
  await main.evaluate(() => {
    getSelection().removeAllRanges();
    const p = [...document.querySelectorAll('.md p')].find((x) => x.textContent.startsWith('Here is a study guide'));
    const r = document.createRange();
    r.setStart(p.firstChild, 0);
    r.setEnd(p.firstChild, 4);
    const a = Object.assign(document.createElement('a'), { href: '#there' });
    r.surroundContents(a);
    a.addEventListener('click', (e) => e.preventDefault()); // going there would draw the page anew
  });
  await settle();
  await main.mouse.click(at.x + 8, at.y + 12);
  await settle();
  assert.equal((await painted(main, 'rh-tray')).length, 2, 'the link is followed instead');
  assert.equal(await ui(main, '.on-text .menu').count(), 0);
  await main.mouse.click(at.x + 200, at.y + 12);
  await inText('clearAll').waitFor();
  const menu = await rect(ui(main, '.on-text .menu'));
  assert.ok(Math.abs(menu.left - (at.x + 200)) < 4 && menu.top > at.y + 12 && menu.top < at.y + 50, 'at the click: ' + JSON.stringify({ menu, at }));
  await shot(main, '131-clear-in-text');
  // Whoever goes on typing is not caught by the menu.
  await main.keyboard.type('It is');
  await noMenu();
  assert.equal((await painted(main, 'rh-tray')).length, 2);
  assert.match(await main.locator('[data-testid=chat-input]').innerText(), /t is/);
  await main.locator('[data-testid=chat-input]').fill('');
  await main.mouse.click(at.x + 200, at.y + 12);
  await inText('clear').waitFor();
  await main.keyboard.press('ArrowDown');
  await main.keyboard.press('ArrowDown');
  assert.equal(await main.evaluate(() => document.activeElement.localName), 'rabbit-hole-panel', 'the arrows go into it');
  await main.keyboard.press('Escape');
  await noMenu();
  assert.equal((await painted(main, 'rh-tray')).length, 2, 'Escape leaves it');
  await main.mouse.click(at.x + 200, at.y + 12);
  await inText('clear').click();
  await settle();
  assert.deepEqual((await painted(main, 'rh-tray')).map((t) => t.slice(0, 15)), ['Every quadratic']);
});

test('a side chat without a name is called what Claude calls it, and its question until then', async () => {
  await me.openPage(GUIDE, main);
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.locator('body').press('Alt+q');
  await ui(main, 'input#s').fill('');
  await ui(main, 'textarea').fill('Compare these two, please');
  await ui(main, 'textarea').press('Enter');
  const chat = await side(main, 'Compare these two');
  assert.deepEqual(await tabs(main), ['1 Compare these two, please *']);
  await me.sends(chat);
  const id = new URL(chat.url()).pathname.split('/').pop();
  me.site.chats[id].title = 'Popularity of AI harness repos';
  await me.openPage(GUIDE, main);
  await side(main);
  await ui(main, '.tab:has-text("Popularity of AI harness repos")').waitFor();
  assert.equal(await (await pane(main)).locator('.path b').innerText(), 'Popularity of AI harness repos');
  assert.equal(await ui(main, ':text("Untitled")').count(), 0);
  await shot(main, '99-named-by-claude');
});

test('a selection without a heading, e.g. a table on its own, gets no made-up name', async () => {
  me.site.chats['eeee5555-table'] = { title: 'Harness repos', messages: [{ role: 'user', html: '<p>Compare.</p>' }, { role: 'assistant', html: '<table><tr><th>Project</th><th>What it saves</th></tr><tr><td>unsorry</td><td>One file per lemma</td></tr></table>' }] };
  await me.openPage('https://claude.ai/chat/eeee5555-table', main);
  await select(main, 'Project', 'per lemma');
  await main.locator('body').press('Alt+q');
  assert.equal(await ui(main, 'input#s').inputValue(), '');
  await main.keyboard.press('Escape');
  await me.openPage(GUIDE, main);
});

test('picked passages in the panel: Clear, and one click for one', async () => {
  await side(main);
  await top();
  for (const [a, b] of [['Every quadratic is', 'the quadratic formula:'], ['Here is a study', 'at a time.']]) {
    await select(main, a, b);
    await main.locator('body').press('Alt+a');
    await settle(250);
  }
  assert.match(await ui(main, '.strip').innerText(), /2 passages picked/);
  await shot(main, '100-clear');
  const at = await main.locator('p:has-text("Here is a study guide")').first().boundingBox();
  await main.mouse.click(at.x + 200, at.y + 12);
  await inText('clear').click();
  await ui(main, '.strip:has-text("1 passage picked")').waitFor();
  await ui(main, '.strip [data-do=clear]').click();
  await ui(main, '.strip').waitFor({ state: 'hidden' });
  assert.deepEqual(await painted(main, 'rh-tray'), []);
  // In a side chat too.
  const chat = await side(main);
  await select(chat, 'Start from');
  await chat.locator('body').press('Alt+a');
  await ui(main, '.strip:has-text("1 passage picked")').waitFor();
  await chat.locator('p:has-text("Start from")').last().click({ position: { x: 20, y: 12 } });
  await shot(main, '132-clear-in-side-chat');
  await inText('clear').click();
  await ui(main, '.strip').waitFor({ state: 'hidden' });
});

test('the menu on text opens only on the letters, at the line that was clicked, and never beside a card or another menu', async () => {
  await me.openPage(GUIDE, main);
  if (await ui(main, '.panel').isVisible()) await main.locator('body').press('Alt+x');
  await top();
  await select(main, 'Algebra', 'to both sides.'); // a heading, a paragraph and a list
  await main.locator('body').press('Alt+a');
  await settle(300);
  const line = await main.locator('li:has-text("Factor when")').first().boundingBox();
  const head = await main.locator('h2:has-text("Algebra")').first().boundingBox();
  await main.mouse.click(head.x + head.width - 30, head.y + head.height / 2); // the empty part of its line
  await settle();
  assert.equal(await ui(main, '.on-text .menu').count(), 0);
  await main.mouse.click(line.x + 60, line.y + 12);
  await inText('clear').waitFor();
  const menu = await rect(ui(main, '.on-text .menu'));
  assert.ok(menu.top > line.y && menu.top < line.y + 60, JSON.stringify({ menu, line }));
  await main.locator('#model').click();
  await noMenu();
  await main.keyboard.press('Escape');
  await main.mouse.click(line.x + 60, line.y + 12);
  await inText('clear').waitFor();
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').waitFor();
  await noMenu();
  // Esc on the page closes the card too.
  await main.mouse.click(head.x + head.width - 30, head.y - 12);
  await main.keyboard.press('Escape');
  await ui(main, '.card').waitFor({ state: 'hidden' });
  assert.equal((await painted(main, 'rh-tray')).length, 1, 'picked before, so still picked');
  await main.mouse.click(line.x + 60, line.y + 12);
  await inText('clear').click();
  await settle();
});

test('a double click on Ask on the side leaves the keys in the question, and cancelling picks nothing', async () => {
  await top();
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.evaluate(() => document.querySelector('#list').dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
  await ui(main, '.pill').waitFor();
  await settle(1200);
  await ui(main, '.pill [data-do=ask]').dblclick();
  await settle();
  await main.keyboard.type('Why?');
  assert.equal(await ui(main, 'textarea').inputValue(), 'Why?');
  await main.keyboard.press('Escape');
  await settle();
  assert.deepEqual(await painted(main, 'rh-tray'), []);
});

test('underlined text opens its side chat or is cleared, which can be undone', async () => {
  await me.openPage(GUIDE, main);
  if (await ui(main, '.panel').isVisible()) await main.locator('body').press('Alt+x');
  await main.waitForTimeout(600);
  await top();
  const lines = async () => (await painted(main, 'rh-source')).length;
  await main.evaluate(() => { const r = [...CSS.highlights.get('rh-source')][0]; r.startContainer.parentElement.scrollIntoView({ block: 'center' }); });
  await settle();
  const line = () => main.evaluate(() => { const r = [...CSS.highlights.get('rh-source')][0].getClientRects()[0]; return { x: r.left + Math.min(40, r.width / 2), y: r.top + r.height / 2 }; });
  const before = await lines();
  const shownMarks = () => ui(main, '.mark').evaluateAll((els) => els.filter((e) => e.style.display !== 'none').length);
  const numbers = await shownMarks();
  let p = await line();
  await main.mouse.click(p.x, p.y);
  await inText('quiet').waitFor();
  await settle(300);
  await shot(main, '133-underlined');
  assert.ok(await ui(main, '.on-text .menu').evaluate((m) => m.scrollWidth <= m.clientWidth), 'a long name ends in dots');
  await main.mouse.wheel(0, 60);
  await noMenu();
  await settle();
  p = await line();
  await main.mouse.click(p.x, p.y);
  await inText('quiet').click();
  await ui(main, '.undo:has-text("Cleared from the text")').waitFor();
  assert.equal(await lines(), before - 1);
  assert.equal(await shownMarks(), numbers - 1);
  const nodes = Object.values((await me.stored()).tree.nodes);
  assert.ok(nodes.some((n) => n.passages?.some((q) => q.quiet)), 'kept, so a reload does not bring it back');
  await ui(main, '.undo button').click();
  await settle(600);
  assert.equal(await lines(), before);
  p = await line();
  await main.mouse.click(p.x, p.y);
  await inText('open').first().click();
  await ui(main, '.panel').waitFor();
  await side(main);
});

// Is the card at that button: right under or over it, in line with it, and all of it in the window?
async function at(button, name) {
  await settle();
  const b = await rect(button);
  const c = await rect(ui(main, '.card'));
  const { width, height } = await main.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const where = name + ' ' + JSON.stringify({ b, c, width, height });
  assert.ok(c.left >= 0 && c.right <= width && c.top >= 0 && c.bottom <= height, 'in the window: ' + where);
  const near = Math.min(Math.abs(c.top - b.bottom), Math.abs(b.top - c.bottom));
  const full = c.bottom - c.top > height * 0.7; // one that needs most of the window may cover it
  assert.ok(near <= 12 || full || !apart(b, c), 'next to it: ' + where);
  assert.ok(c.left <= b.right && c.right >= b.left, 'in line with it: ' + where);
}
test('every card stands at the button it came from, at any size', async () => {
  for (const [w, h] of [[1536, 860], [1280, 700], [760, 640]]) {
    await me.resize(w, h);
    await me.openPage(GUIDE, main);
    if (!(await ui(main, '.panel').isVisible())) await main.locator('body').press('Alt+x');
    await side(main);
    const size = ` ${w}x${h}`;
    await press(main, 'group');
    await at((await pane(main)).locator('[data-do=more]'), 'group' + size);
    await shot(main, `101-name-card-${w}`);
    await main.keyboard.press('Escape');
    await main.keyboard.press('Alt+m');
    for (const what of ['keys', 'project', 'check']) {
      await option(main, what);
      await at(ui(main, '.list [data-do=options]'), what + size);
      if (what === 'keys') {
        await shot(main, `102-hotkeys-${w}`);
        const [seen, all] = await ui(main, '.card .body').evaluate((b) => [b.clientHeight, b.scrollHeight]);
        assert.ok(seen === all || h < 700, `shows ${seen} of ${all}` + size);
      }
      await main.keyboard.press('Escape');
      await settle(250);
    }
    await main.keyboard.press('Alt+m');
    const chat = await side(main);
    await select(chat, 'Start from');
    await chat.locator('body').press('Alt+a');
    await ui(main, '.strip .count').click();
    await at(ui(main, '.strip .count'), 'picked' + size);
    await shot(main, `103-picked-${w}`);
    await ui(main, '.card button:text-is("Clear")').click();
    await settle(250);
  }
});

test('the question card shows all of itself, wherever the text is', async () => {
  await me.resize(1280, 800);
  await me.openPage(GUIDE, main);
  for (const text of ['Here is a study guide', 'The discriminant', 'Every quadratic is', 'In a right triangle']) {
    await top();
    await select(main, text);
    await main.locator('body').press('Alt+q');
    await ui(main, 'textarea').waitFor();
    await settle();
    const [seen, all] = await ui(main, '.card .body').evaluate((b) => [b.clientHeight, b.scrollHeight]);
    const card = await rect(ui(main, '.card'));
    if (text === 'The discriminant') await shot(main, '123-whole-card');
    assert.equal(seen, all, text);
    if (text === 'The discriminant') assert.ok(apart(card, await main.evaluate(() => { const r = [...CSS.highlights.get('rh-tray')][0].getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })), 'beside its passage');
    assert.ok(card.top >= 0 && card.bottom <= (await main.evaluate(() => innerHeight)), text);
    await main.keyboard.press('Escape');
    await settle(250);
    await main.evaluate(() => 0);
    if (await ui(main, '.strip [data-do=clear]').isVisible()) await ui(main, '.strip [data-do=clear]').click();
    else if (await ui(main, '.chip').isVisible()) await ui(main, '.chip').click(), await ui(main, '.card button:text-is("Clear")').click();
    await settle(250);
  }
});

test('what scrolls in our parts has a thin bar in the colours of the page', async () => {
  for (const dark of [true, false]) {
    me.site.flags = { floats: true, dark };
    await me.resize(1000, 480); // low, so that things scroll
    await me.openPage(GUIDE, main);
    await main.keyboard.press('Alt+m');
    if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
    const look = (css) => ui(main, css).first().evaluate((e) => { const s = getComputedStyle(e); return [s.colorScheme, s.scrollbarWidth, s.scrollbarColor !== 'auto']; });
    const want = [dark ? 'dark' : 'light', 'thin', true];
    assert.deepEqual(await look('.rows'), want);
    await ui(main, '.list [data-do=options]').click();
    assert.deepEqual(await look('.menu:last-child'), want);
    await main.keyboard.press('Escape');
    await option(main, 'keys');
    await settle();
    assert.deepEqual(await look('.card .body'), want);
    assert.ok(await ui(main, '.card .body').evaluate((b) => b.scrollHeight > b.clientHeight), 'it does scroll here');
    await shot(main, dark ? '124-scrolls-dark' : '125-scrolls-light');
    await main.keyboard.press('Escape');
    await main.keyboard.press('Alt+m');
    await main.evaluate(() => 0);
  }
  me.site.flags = { floats: true };
  await me.resize(1280, 860);
});

test('grouping in Claude\u2019s own list is one click away in our list', async () => {
  await me.openPage(GUIDE, main);
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=group]').click();
  await at(ui(main, '.list [data-do=group]'), 'group in the list');
  await shot(main, '126-group');
  assert.match(await ui(main, '.card').innerText(), /Group in Claude\u2019s list[\s\S]*Move to section[\s\S]*Math study guide[\s\S]*Rename[\s\S]*Subchat of Math study guide/);
  await main.keyboard.press('Escape');
});

test('nothing asks for a side chat first: what needs one is not there', async () => {
  await main.evaluate(() => 0);
  await me.openPage('https://claude.ai/chat/cccc3333-trip-plan', main);
  await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=options]').click();
  const items = await ui(main, '.menu:last-child button').evaluateAll((els) => els.map((e) => e.dataset.do));
  assert.deepEqual(items, ['few', 'keys', 'project', 'check']);
  await main.keyboard.press('Escape');
  assert.equal(await ui(main, '.list [data-do=group]').isVisible(), false);
  assert.equal(await ui(main, ':text("Send a side chat first")').count(), 0);
  me.sentNothingElse();
});
