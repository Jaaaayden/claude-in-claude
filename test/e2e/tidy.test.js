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

test('a click on a picked passage takes it back, but not a selection, a double click or a link in it', async () => {
  await me.resize(1280, 860);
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
  await main.mouse.click(at.x + 200, at.y + 12);
  await settle(600);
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
  await ui(main, '.strip').waitFor({ state: 'hidden' });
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
  assert.ok(near <= 12, 'next to it: ' + where);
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
        assert.ok(seen === all || seen > h * 0.45, `shows ${seen} of ${all}` + size);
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

test('nothing asks for a side chat first: what needs one is not there', async () => {
  await main.evaluate(() => 0);
  await me.openPage('https://claude.ai/chat/cccc3333-trip-plan', main);
  await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=options]').click();
  const items = await ui(main, '.menu:last-child button').evaluateAll((els) => els.map((e) => e.dataset.do));
  assert.deepEqual(items, ['few', 'keys', 'project', 'check']);
  assert.equal(await ui(main, ':text("Send a side chat first")').count(), 0);
  me.sentNothingElse();
});
