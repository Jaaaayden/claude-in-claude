// The real extension in full Chromium, on the mock chat served as https://claude.ai.
// One long session, in order: later tests build on earlier ones.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, TRIP, shot, ui, box, boxText, waitBox, count, select, scrollTo, painted, side, pane, press, asks, tabs, rows, marks, seeMarks, toast, rect } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  main = await me.start();
});
after(() => me.end());

const settle = (page = main) => page.waitForTimeout(500);

test('passages from two sections are picked and stay highlighted', async () => {
  await main.keyboard.press('Alt+a');
  await toast(main, 'Select some text first');
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.keyboard.press('Alt+a');
  await select(main, 'So every angle', 'a right angle.');
  await main.keyboard.press('Alt+a');
  await settle();
  await shot(main, '01-two-passages');
  assert.match(await ui(main, '.chip').innerText(), /^2 passages/);
  assert.equal((await painted(main, 'rh-tray')).length, 2);
  // They come back after a reload, when their message is on the page again.
  await me.openPage(GUIDE, main);
  await scrollTo(main, 0);
  await settle();
  assert.equal((await painted(main, 'rh-tray')).length, 2);
});

let algebra;
let geometry;

test('a question opens a side chat beside the page, filled and not sent', async () => {
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').waitFor();
  assert.equal(await ui(main, 'input#s').inputValue(), 'Algebra');
  await settle();
  await shot(main, '02-ask');
  await main.keyboard.press('Escape');
  await settle();
  const before = await rect(main.locator('fieldset'));
  algebra = await asks(main, main, 'Why add that square?', { mode: 'sections' });
  await toast(main, 'press Send');
  await settle();
  await shot(main, '03-side-chat');

  const text = await boxText(algebra);
  assert.match(text, /^Algebra: Why add that square\?/);
  assert.equal(count(text, '\\left(\\frac{b}{2a}\\right)^2$ to both sides.'), 2, 'in the passage and in its section');
  assert.ok(text.includes('[2] Geometry') && !text.includes('## Calculus') && !text.includes('Claude responded'));
  assert.deepEqual(me.site.sent, []);

  // The chat moved aside instead of being covered.
  const panel = await rect(ui(main, '.panel'));
  const field = await rect(main.locator('fieldset'));
  assert.ok(field.right < panel.left, 'the panel covers the message box');
  assert.ok(field.left < before.left);
  // Claude's own furniture is hidden in the panel only.
  assert.equal(await algebra.locator('[data-testid=sidebar-compact-trigger]').isVisible(), false);
  assert.equal(await main.locator('nav').isVisible(), true);
  assert.equal(await algebra.locator('#model').isVisible(), true);
  assert.deepEqual(await main.evaluate(() => window.leaked.filter((k) => k.length === 1)), [], 'typing in our card reached the page');
});

test('the model is changed in the panel, and only the person sends', async () => {
  await algebra.click('#model');
  await algebra.click('#menu button:text-is("Haiku 4.5")');
  await me.sends(algebra);
  me.sentNothingElse();
  assert.deepEqual(me.site.models, ['Haiku 4.5']);
  const [node] = Object.values((await me.stored()).tree.nodes).filter((n) => n.parent);
  assert.match(node.url, /\/chat\/bbbb0001/);
  const u = node.usage;
  assert.deepEqual([u.v, u.mode, u.model, u.mainModel, u.seedChars, u.addedChars], [1, 'sections', 'Haiku 4.5', 'Opus 5.6 High', me.pressed[0].length, 0]);
  assert.ok(Math.abs(u.created - Date.now()) < 120000);
});

test('a second side chat, from a drag that cuts through a formula', async () => {
  await scrollTo(main, 500);
  const li = main.locator('li:has-text("The area of a circle")');
  const f = await li.locator('.katex-html').boundingBox();
  const r = await li.boundingBox();
  await main.mouse.move(r.x + 2, r.y + r.height / 2);
  await main.mouse.down();
  await main.mouse.move(f.x + 6, f.y + f.height / 2, { steps: 5 });
  await main.mouse.up();
  geometry = await asks(main, main, 'Where does pi come from?', { mode: 'passages' });
  assert.match(await boxText(geometry), /> The area of a circle is \$\\pi r\^2\$/);
  await me.sends(geometry);
  me.sentNothingElse();
  assert.deepEqual(await tabs(main), ['1 Algebra', '2 Geometry *']);
});

let square;
test('a side chat in a side chat, shown as a path', async () => {
  await ui(main, '.tab:has-text("Algebra")').click();
  algebra = await side(main);
  await select(algebra, 'The left side becomes a perfect square.');
  square = await asks(main, algebra, 'Why half of b?', { mode: 'answer' });
  const text = await boxText(square);
  assert.match(text, /^Completing the square: Why half of b\?/);
  assert.ok(text.includes('### Where the formula comes from') && !text.includes('Claude responded'));
  await me.sends(square);
  assert.deepEqual(await tabs(main), ['1 Algebra', '1.1 Completing the square *', '2 Geometry']);
  assert.equal((await (await pane(main)).locator('.path').innerText()).replace(/\s+/g, ' '), 'Algebra \u203a Completing the square');
  await ui(main, '.toast').waitFor({ state: 'hidden', timeout: 12000 });
  await shot(main, '04-nested');
  me.sentNothingElse();
});

test('markers sit beside their passages, name the question, and open their chat', async () => {
  await scrollTo(main, 500);
  await seeMarks(main, ['1', '2']); // Algebra was asked about two passages, one of them in Geometry
  await scrollTo(main, 0);
  await seeMarks(main, ['1']);
  const mark = ui(main, '.mark[data-id=n2]').first();
  const at = await rect(mark);
  const li = await rect(main.locator('li:has-text("Otherwise complete the square")'));
  assert.ok(Math.abs(at.top - li.top) < 14 && at.left > li.right - 30, 'beside its passage');
  await mark.hover();
  await ui(main, '.tip').waitFor();
  assert.match(await ui(main, '.tip').innerText(), /Algebra\s+Why add that square\?/);
  await shot(main, '05-marker');
  await mark.click(); // it is on show: closed
  await settle();
  assert.equal(await ui(main, '.pane.on').count(), 1);
  await mark.click();
  await settle();
  assert.deepEqual(await tabs(main), ['1 Algebra *', '1.1 Completing the square', '2 Geometry']);
  // The nested one has its marker inside the side chat.
  await algebra.getByText('The left side becomes a perfect square.').last().scrollIntoViewIfNeeded(); // a short side chat may not show it yet
  await seeMarks(algebra, ['1.1']);
  await algebra.locator('rabbit-hole-panel .mark').click(); // closes it, as in the main chat
  await settle();
  assert.equal(await ui(main, '.pane.on').count(), 1);
  await algebra.locator('rabbit-hole-panel .mark').click();
  await settle();
  assert.equal((await tabs(main))[1], '1.1 Completing the square *');
});

test('hotkeys work inside the frame: next, previous, by number, source and back, close and reopen', async () => {
  square = await side(main);
  await box(square).click();
  await square.locator('body').press('Alt+j');
  await settle();
  assert.equal((await tabs(main))[2], '2 Geometry *');
  assert.equal(await main.evaluate(() => document.activeElement.localName), 'rabbit-hole-panel');
  geometry = await side(main);
  await box(geometry).press('Alt+k');
  await settle();
  assert.equal((await tabs(main))[1], '1.1 Completing the square *');
  await box(square).press('Alt+2');
  await settle();
  assert.equal((await tabs(main))[2], '2 Geometry *');

  // To the source, though its message is no longer on the page, and back.
  await scrollTo(main, 99999);
  assert.equal(await main.locator('h2:text-is("Geometry")').count(), 0);
  await box(geometry).press('Alt+s');
  await toast(main, 'The lines you asked about');
  assert.deepEqual((await painted(main, 'rh-flash')).map((s) => s.slice(0, 21)), ['The area of a circle ']);
  await shot(main, '06-source');
  const seen = await main.locator('li:has-text("The area of a circle")').boundingBox();
  assert.ok(seen.y > 0 && seen.y < 600);
  assert.ok(await box(main).evaluate((e) => document.activeElement === e), 'the main chat has the focus');
  await main.keyboard.press('Alt+s');
  await settle();
  assert.ok(await box(geometry).evaluate((e) => document.hasFocus() && document.activeElement === e), 'back in the side chat');

  // The source of a nested one is in the side chat above it.
  await box(geometry).press('Alt+k');
  await settle();
  await box(square).press('Alt+s');
  await toast(main, 'The lines you asked about');
  assert.equal((await tabs(main))[0], '1 Algebra *');
  assert.deepEqual(await painted(algebra, 'rh-flash'), ['The left side becomes a perfect square.']);
  await box(algebra).press('Alt+s');
  await settle();
  assert.equal((await tabs(main))[1], '1.1 Completing the square *');

  await box(square).press('Alt+x');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  assert.ok(await box(main).evaluate((e) => document.activeElement === e));
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor();
  assert.equal((await tabs(main))[1], '1.1 Completing the square *');
  me.sentNothingElse();
});

test('passages with several places: Next goes to the second', async () => {
  await ui(main, '.tab:has-text("Algebra")').click();
  await press(main, 'source');
  await toast(main, 'Place 1 of 2');
  await ui(main, '.toast button:text-is("Next")').click();
  await toast(main, 'Place 2 of 2');
});

test('more passages go into an open side chat, after a draft, by a quick picker', async () => {
  await main.keyboard.press('Alt+2');
  geometry = await side(main);
  await box(geometry).click();
  await geometry.locator('body').pressSequentially('My own words');
  await main.evaluate(() => window.focus());
  await scrollTo(main, 500);
  await select(main, 'An angle inscribed in a circle', 'the same arc.');
  await main.locator('body').press('Alt+w');
  await ui(main, '.choice').first().waitFor();
  await settle();
  await shot(main, '07-add-picker');
  assert.equal(await ui(main, '.choice').count(), 3);
  assert.match(await ui(main, '.choice[aria-selected=true]').innerText(), /Geometry/, 'the one on show is first in line');
  await main.keyboard.press('Enter');
  await toast(main, 'below the text already there');
  await shot(main, '08-added');
  const text = await boxText(geometry);
  assert.match(text, /^My own words\n+Here is another passage to consider:\n+Math study guide > Geometry\n> An angle inscribed in a circle/);
  await scrollTo(main, 500);
  await settle();
  assert.equal((await marks(main)).filter((n) => n === '2').length, 2, 'the added passage has a marker too');
  const node = (await me.stored()).tree.nodes.n3;
  assert.equal(node.passages.length, 2);
  assert.ok(node.usage.addedChars > 100);
  me.sentNothingElse();
  await me.sends(geometry);
});

test('a selected answer from one side chat goes into another', async () => {
  await select(geometry, 'inscribed angle is half of it:').catch(() => select(geometry, 'Take square roots'));
  await geometry.locator('body').press('Alt+w');
  await ui(main, '.choice').first().waitFor();
  assert.ok(!(await ui(main, '.pick').innerText()).includes('Where does pi'), 'not into itself');
  await ui(main, '.choice:has-text("Why add that square?")').click();
  await toast(main, 'added to');
  algebra = await side(main, 'Here is another passage');
  assert.match(await boxText(algebra), /Here is another passage to consider:\n+Geometry > /);
});

test('linking brings passages, or the latest answer, of one side chat into another', async () => {
  await box(algebra).press('Alt+l');
  await ui(main, '.choice').first().waitFor();
  await settle();
  await shot(main, '09-link');
  await ui(main, '.choice:has-text("Geometry")').click();
  await toast(main, 'linked');
  assert.match(await boxText(algebra), /For context, the 2 passages behind my side chat "Geometry" \(Where does pi come from\?\):\n+Geometry\n> The area of a circle/);
  await box(algebra).press('Alt+l');
  await ui(main, 'input[value=answer]').check();
  await ui(main, '.choice:has-text("Completing the square")').click();
  await toast(main, 'linked');
  const text = await boxText(algebra);
  assert.match(text, /the latest answer in my side chat "Completing the square" \(Why half of b\?\):\n+> ### Half of b/);
  assert.ok(!text.includes('Claude responded'));
  me.sentNothingElse();
});

test('a takeaway goes back into the main chat, after the draft that is there', async () => {
  await box(main).click();
  await main.locator('body').pressSequentially('Next, quiz me.');
  await main.keyboard.press('Alt+1');
  await settle();
  await select(algebra, 'Add the square of half the middle coefficient to both sides.');
  await algebra.locator('body').press('Alt+b');
  await toast(main, 'Added to the main chat\u2019s message box below the text already there');
  await shot(main, '10-bring-back');
  assert.equal((await boxText(main)).replace(/\n+/g, '\n'), 'Next, quiz me.\nFrom my side chat "Algebra":\n> Add the square of half the middle coefficient to both sides.');
  me.sentNothingElse();
  await main.keyboard.press('Control+a');
  await main.keyboard.press('Delete');
});

test('only the side chats of the conversation on screen show; All shows every one, with search', async () => {
  await main.click('nav a:text-is("Trip plan")');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await settle();
  await seeMarks(main, []);
  await main.keyboard.press('Alt+m');
  await ui(main, '.rows .hint').waitFor();
  assert.deepEqual(await rows(main), []);
  await main.keyboard.press('Alt+m');
  await ui(main, '.panel').waitFor({ state: 'hidden' });

  await select(main, 'book the palace ahead.');
  const palace = await asks(main, main, 'How early?', { mode: 'passages' });
  await me.sends(palace);
  assert.deepEqual(await tabs(main), ['1 Day two *']);
  await main.keyboard.press('Alt+m');
  await ui(main, '.row').first().waitFor();
  await settle();
  assert.deepEqual(await rows(main), [['1', 'Day two', 1, 'Open']]);
  await shot(main, '11-list-this');
  const parts = await ui(main, '.row .line, .row .q, .row .acts').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  parts.slice(1).forEach(([top], i) => assert.ok(top >= parts[i][1] - 1, 'the lines of a row cover each other: ' + JSON.stringify(parts)));
  await ui(main, 'button:text-is("All conversations")').click();
  assert.deepEqual((await rows(main)).map((r) => r.slice(0, 3)), [['1', 'Day two', 1], ['1', 'Algebra', 1], ['1.1', 'Completing the square', 2], ['2', 'Geometry', 1]]);
  assert.deepEqual(await ui(main, '.group').allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim())), ['Trip plan on screen', 'Math study guide']);
  await shot(main, '12-list-all');
  assert.ok((await rect(ui(main, '.mark').first())).right < (await rect(ui(main, '.panel'))).left, 'the panel cuts the marker');
  await ui(main, '.search').fill('pi come');
  assert.deepEqual((await rows(main)).map((r) => r[1]), ['Geometry']);
});

test('opening one from another conversation goes to that conversation first', async () => {
  await ui(main, '.row').click();
  await ui(main, '.row').press('Enter');
  await main.waitForURL(GUIDE);
  await ui(main, '.tab[aria-current=true]:has-text("Geometry")').waitFor();
  geometry = await side(main);
  assert.match(geometry.url(), /bbbb0002/);
  assert.deepEqual(await tabs(main), ['1 Algebra', '1.1 Completing the square', '2 Geometry *']);
});

test('returning to a conversation finds its panel as it was, and a reload too', async () => {
  await main.click('nav a:text-is("Trip plan")');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await main.click('nav a:text-is("Math study guide")');
  await ui(main, '.tab[aria-current=true]:has-text("Geometry")').waitFor();
  await me.openPage(GUIDE, main);
  await ui(main, '.tab[aria-current=true]:has-text("Geometry")').waitFor();
  geometry = await side(main);
  assert.match(geometry.url(), /bbbb0002/);
  await main.waitForTimeout(1500);
  assert.ok(await box(main).evaluate((e) => document.activeElement === e), 'a reload leaves the focus in the main chat');
});

test('few frames stay alive, and an older tab loads its own chat again', async () => {
  for (const n of ['Alt+1', 'Alt+j', 'Alt+j']) {
    await main.keyboard.press(n);
    await side(main);
    await settle();
  }
  await scrollTo(main, 500);
  await select(main, 'Work from the outside in.');
  const chain = await asks(main, main, 'Show one example', { mode: 'passages' });
  await main.waitForTimeout(1500);
  assert.ok((await ui(main, 'iframe').count()) <= 3);
  await chain.locator('body').press('Alt+1');
  algebra = await side(main);
  assert.match(algebra.url(), /bbbb0001/);
  me.sentNothingElse();
});

test('an unsent question is stored with its edits, and does not leak into the next side chat', async () => {
  await main.keyboard.press('Alt+3');
  let chain = await side(main, 'Show one example');
  await main.waitForTimeout(1600);
  await box(chain).press('Control+Home');
  await chain.locator('body').pressSequentially('EDITED ');
  await main.waitForTimeout(1300);
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'The discriminant');
  const disc = await asks(main, main, 'What is it for?', { mode: 'passages' });
  await main.waitForTimeout(1500);
  const text = await boxText(disc);
  assert.match(text, /^Algebra: What is it for\?/);
  assert.ok(!text.includes('EDITED') && !text.includes('Show one example'), text);
  await disc.locator('body').press('Alt+3');
  chain = await side(main, 'Show one example');
  assert.match(await boxText(chain), /^EDITED Calculus: Show one example/);

  // A new chat of the person's own starts empty as well, and their own words stay.
  await main.evaluate(() => localStorage.setItem('draft:/new', 'My shopping list'));
  const other = await me.openPage('https://claude.ai/new');
  await other.waitForTimeout(1500);
  assert.equal(await boxText(other), 'My shopping list');
  await other.evaluate((t) => localStorage.setItem('draft:/new', 'My shopping list\n\n' + t), text);
  await me.openPage('https://claude.ai/new', other);
  await other.waitForTimeout(1500);
  assert.equal(await boxText(other), 'My shopping list');
  await other.close();
  me.sentNothingElse();
});

test("a person's own draft in a new chat is kept, and the question goes below it", async () => {
  await main.evaluate(() => localStorage.setItem('draft:/new', 'My own draft'));
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'A quadratic has the form');
  const form = await asks(main, main, 'Why not a = 0?', { mode: 'passages' });
  await toast(main, 'below the text already there');
  assert.match(await boxText(form), /^My own draft\n+Algebra: Why not a = 0\?/);
  // Put away before it was sent: the draft is still the person's.
  await press(main, 'done');
  await main.waitForTimeout(1600);
  const left = await main.evaluate(() => localStorage.getItem('draft:/new'));
  assert.ok(left.startsWith('My own draft') && !left.includes('Why not a = 0?'), left);
  await main.evaluate(() => localStorage.removeItem('draft:/new'));
});

test('understood puts a side chat away, and its marker shows a tick', async () => {
  await main.keyboard.press('Alt+m');
  const row = ui(main, '.row:has(b:text-is("Completing the square"))');
  await row.click();
  await row.press('d');
  await settle();
  assert.deepEqual((await rows(main)).find((r) => r[1] === 'Completing the square'), ['\u2713', 'Completing the square', 2, 'Done']);
  await main.keyboard.press('Alt+1');
  await settle();
  assert.ok(!(await tabs(main)).some((t) => t.includes('Completing')));
  algebra = await side(main);
  await press(main, 'only'); // its long draft leaves no room for the chat in half the height
  await settle();
  await scrollTo(algebra, 99999); // its passage is near the end of a long chat
  await algebra.getByText('The left side becomes a perfect square.').last().scrollIntoViewIfNeeded();
  await seeMarks(algebra, ['\u2713']);
});

test('the width follows the drag, is remembered, and the page keeps its place', async () => {
  const grip = await ui(main, '.grip').boundingBox();
  const was = await rect(ui(main, '.panel'));
  await main.mouse.move(grip.x + 6, 400);
  await main.mouse.down();
  await main.mouse.move(grip.x - 60, 400, { steps: 6 });
  await main.mouse.up();
  const now = await rect(ui(main, '.panel'));
  assert.ok(Math.abs(now.width - was.width - 66) < 3, was.width + ' -> ' + now.width);
  assert.ok((await rect(main.locator('fieldset'))).right < now.left);
  await ui(main, '.grip').press('ArrowRight');
  assert.ok((await rect(ui(main, '.panel'))).width < now.width);
  await me.openPage(GUIDE, main);
  await ui(main, '.panel').waitFor();
  assert.ok(Math.abs((await rect(ui(main, '.panel'))).width - now.width + 24) < 3);
});

test("claude.ai's own panel keeps its space: ours gets narrower, or covers it but not the chat", async () => {
  await main.click('#pane');
  await main.waitForTimeout(900);
  const field = await rect(main.locator('fieldset'));
  const panel = await rect(ui(main, '.panel'));
  assert.ok(field.right <= panel.left && field.width >= 340, JSON.stringify([field, panel]));
  assert.equal(await ui(main, '.scrim').isVisible(), false, 'the chat stays usable');
  await shot(main, '13-artifact');
  await main.click('#pane');
  await main.waitForTimeout(900);
  assert.ok((await rect(main.locator('fieldset'))).right < (await rect(ui(main, '.panel'))).left);
  assert.notEqual(await main.evaluate(() => getComputedStyle(document.body).marginRight), '0px');
});

test('in a narrow window the panel covers the chat, with a way out', async () => {
  await me.resize(700);
  const panel = await rect(ui(main, '.panel'));
  assert.ok(panel.left >= 40 && panel.right <= 700);
  await ui(main, '.scrim').waitFor();
  await shot(main, '14-narrow');
  await ui(main, '.scrim').click({ position: { x: 10, y: 200 } });
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  assert.equal(await ui(main, '.scrim').isVisible(), false);
  assert.equal(await main.evaluate(() => getComputedStyle(document.body).marginRight), '0px');
  await me.resize(1280);
});

test('a side chat pops out into its own window and comes back', async () => {
  await main.keyboard.press('Alt+2');
  await side(main);
  const opened = me.ctx.waitForEvent('page');
  await press(main, 'pop');
  const win = await opened;
  await win.waitForFunction(() => window.ready);
  assert.match(win.url(), /bbbb0002/);
  await ui(main, '.notice:has-text("in its own window")').waitFor();
  await shot(main, '15-popped-out');
  // Its takeaway still reaches the main chat.
  await win.waitForTimeout(800);
  await select(win, 'Take square roots').catch(() => select(win, 'The arc is'));
  await win.keyboard.press('Alt+b');
  await waitBox(main, 'From my side chat "Geometry"');
  await box(main).press('Control+a');
  await main.keyboard.press('Delete');
  const closed = win.waitForEvent('close');
  await ui(main, 'button:text-is("Show it here")').click();
  await closed;
  geometry = await side(main);
  assert.match(geometry.url(), /bbbb0002/);
  me.sentNothingElse();
});

test('a passage that changed is reported, not guessed', async () => {
  const msg = me.site.chats['aaaa1111-study-guide'].messages[1];
  const old = msg.html;
  msg.html = old.replace('The area of a circle is', 'A circle has area');
  await me.openPage(GUIDE, main);
  await side(main);
  await press(main, 'source');
  await toast(main, 'not found');
  msg.html = old;
});

test('hotkeys can be changed, also the numbered one, and clashes are refused', async () => {
  await me.openPage(GUIDE, main);
  await main.keyboard.press('Alt+m');
  await ui(main, 'button:text-is("Hotkeys")').click();
  await ui(main, '[data-key=map]').click();
  await main.keyboard.press('Alt+d');
  await ui(main, '.hint:has-text("used by Chrome")').waitFor();
  await main.keyboard.press('Alt+y');
  await ui(main, '.hint:has-text("Alt+Y set")').waitFor();
  await shot(main, '16-hotkeys');
  await main.keyboard.press('Escape');
  await main.keyboard.press('Alt+1');
  algebra = await side(main);
  await box(algebra).press('Alt+y'); // the new key, inside the frame
  await ui(main, '.rows').waitFor();
  await ui(main, 'button:text-is("Check this page")').click();
  await ui(main, '.checks').waitFor();
  assert.equal(await ui(main, '.checks b.no').count(), 0);
  await main.keyboard.press('Escape');
});

test('after a restart everything is there, and nothing opens by itself', async () => {
  await me.stop();
  main = await me.start();
  await main.waitForTimeout(800);
  assert.equal(await ui(main, '.panel').isVisible(), false);
  await scrollTo(main, 0);
  await settle();
  assert.ok((await marks(main)).includes('1'));
  await ui(main, '.mark[data-id=n2]').first().click();
  algebra = await side(main);
  assert.match(algebra.url(), /bbbb0001/);
});

test('in the whole run only the person sent anything, and only the mock was contacted', () => {
  assert.equal(me.pressed.length, 5);
  me.sentNothingElse();
  const odd = me.site.requests.filter((r) => !/^GET \/(mock\/|new$|chat\/|favicon)/.test(r) && r !== 'POST /mock/send');
  assert.deepEqual(odd, []);
  assert.equal(me.site.requests.filter((r) => r.startsWith('POST')).length, 5);
});
