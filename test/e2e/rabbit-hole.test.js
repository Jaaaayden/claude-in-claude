// The real extension in full Chromium, on the mock chat served as https://claude.ai.
// The only thing that ever sends is `personSends`, which stands for the person pressing Send.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeSite } = require('../mock/site.js');
const { launch } = require('../mock/launch.js');

const GUIDE = 'https://claude.ai/chat/aaaa1111-study-guide';
const OUT = path.join(__dirname, '../out');
const site = makeSite();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rabbit-hole-'));
const pressed = []; // what the person sent
let ctx;
const start = async () => {
  ctx = await launch(profile, site);
  ctx.setDefaultTimeout(10000);
};
let main;

const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const ui = (page, css) => page.locator('rabbit-hole-panel ' + css);
const box = (page) => page.locator('[data-testid=chat-input]');
const sentNothingElse = () => assert.deepEqual(site.sent, pressed);

async function openPage(url, page) {
  page = page || (await ctx.newPage());
  await page.goto(url);
  await page.waitForFunction('window.ready');
  return page;
}

// Selects text that starts with `from` and ends with `to`, looking only at what is on the page.
async function select(page, from, to = from) {
  await page.evaluate(([from, to]) => {
    const walk = document.createTreeWalker(document.querySelector('#rows'), NodeFilter.SHOW_TEXT);
    let start = null;
    for (let n; (n = walk.nextNode()); ) {
      if (!start && n.nodeValue.includes(from)) start = [n, n.nodeValue.indexOf(from)];
      if (start && n.nodeValue.includes(to)) {
        getSelection().setBaseAndExtent(...start, n, n.nodeValue.indexOf(to) + to.length);
        return;
      }
    }
    throw new Error('Not on the page: ' + from);
  }, [from, to]);
}
const scrollTo = (page, top) => page.evaluate((t) => { document.querySelector('#list').scrollTop = t; }, top);
const painted = (page, name) => page.evaluate((n) => [...(CSS.highlights.get(n) || [])].map((r) => r.toString()), name);

async function ask(page, question, { subject, mode } = {}) {
  await page.keyboard.press('Alt+q');
  await ui(page, 'textarea').waitFor();
  if (mode) await ui(page, `input[value=${mode}]`).check();
  await ui(page, 'textarea').fill(question);
  if (subject) await ui(page, 'input[type=text]').fill(subject);
  const opened = ctx.waitForEvent('page');
  await ui(page, 'textarea').press('Enter');
  const child = await opened;
  await child.waitForFunction('window.ready');
  await child.waitForFunction((q) => document.querySelector('[data-testid=chat-input]')?.innerText.includes(q), question);
  return child;
}
async function personSends(page) {
  await page.waitForTimeout(1500); // our own checks on the box are over
  pressed.push((await page.evaluate(() => [...document.querySelectorAll('[data-testid=chat-input] p')].map((p) => p.textContent).join('\n'))).trim());
  await page.click('#send');
  await page.waitForURL('**/chat/**');
  await page.locator('[data-testid=assistant-message] h3').first().waitFor();
  await page.waitForTimeout(1200);
}
const rows = (page) =>
  ui(page, '.row').evaluateAll((els) => els.map((e) => [e.querySelector('.name').textContent, +e.getAttribute('aria-level'), e.querySelector('.state').textContent]));
async function openMap(page) {
  if (!(await ui(page, '.tree').isVisible())) await page.keyboard.press('Alt+m');
  await ui(page, '.row').first().waitFor();
}
const row = (page, name) => ui(page, `.row:has(.name:text-is("${name}"))`);

before(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await start();
});
after(async () => {
  await ctx.close();
  fs.rmSync(profile, { recursive: true, force: true });
});

test('passages from two sections are picked and stay highlighted', async () => {
  main = await openPage(GUIDE, ctx.pages()[0]);
  await main.keyboard.press('Alt+a');
  await ui(main, '.toast:has-text("Select some text first")').waitFor();

  await scrollTo(main, 0);
  await main.waitForTimeout(400);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.keyboard.press('Alt+a');
  await select(main, 'So every angle', 'a right angle.');
  await main.keyboard.press('Alt+a');
  await main.waitForTimeout(300);
  await shot(main, '1-two-passages');
  assert.match(await ui(main, '.chip').innerText(), /^2 passages/);
  const lit = await painted(main, 'rh-tray');
  assert.equal(lit.length, 2);
  assert.match(lit[1], /^So every angle.*right angle\.$/);

  // Off screen the message leaves the page. The highlight returns with it, also after a reload.
  await scrollTo(main, 99999);
  await main.waitForTimeout(500);
  assert.equal((await painted(main, 'rh-tray')).length, 0);
  await openPage(GUIDE, main);
  await scrollTo(main, 0);
  await main.waitForTimeout(600);
  assert.equal((await painted(main, 'rh-tray')).length, 2);
});

let algebra;
let geometry;
let nested;

test('one question on both passages opens a filled window, and nothing is sent', async () => {
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').waitFor();
  assert.equal(await ui(main, 'input[type=text]').inputValue(), 'Algebra');
  await main.waitForTimeout(200);
  await shot(main, '2-ask');
  const panel = await ui(main, '.card').boundingBox();
  const field = await main.locator('fieldset').first().boundingBox();
  assert.ok(panel.y + panel.height <= field.y || panel.x >= field.x + field.width, 'the panel covers the message box');
  await main.keyboard.press('Escape');

  algebra = await ask(main, 'Why add that square?', { mode: 'sections' });
  await ui(algebra, '.toast:has-text("press Send")').waitFor();
  await algebra.waitForTimeout(200);
  // Beside the main window, small, and on the screen.
  const at = await algebra.evaluate(() => [screenX, screenY, outerWidth, outerHeight]);
  assert.deepEqual(at, [1280, 0, 560, 800]);
  await shot(algebra, '3-window-filled');
  const text = await box(algebra).innerText();
  assert.match(text, /^Algebra: Why add that square\?/);
  assert.ok(text.includes('add $\\left(\\frac{b}{2a}\\right)^2$ to both sides.'), 'TeX, once');
  assert.ok(text.includes('[2] Geometry') && text.includes('## Geometry') && !text.includes('## Calculus'));
  assert.deepEqual(site.sent, []);
  assert.equal(await ui(main, '.chip').isVisible(), false);
  assert.deepEqual(await main.evaluate('window.leaked.filter((k) => k.length === 1)'), [], 'typing in the panel reached the page');
  await personSends(algebra);
  sentNothingElse();
});

test('a second window, from a drag with the mouse that cuts through a formula', async () => {
  await scrollTo(main, 500);
  await main.waitForTimeout(400);
  const f = await main.locator('li:has-text("The area of a circle") .katex-html').boundingBox();
  const li = await main.locator('li:has-text("The area of a circle")').boundingBox();
  await main.mouse.move(li.x + 2, li.y + li.height / 2);
  await main.mouse.down();
  await main.mouse.move(f.x + 6, f.y + f.height / 2, { steps: 5 });
  await main.mouse.up();
  await main.locator('#reply').waitFor(); // the page's own popup is in the way, and that is fine
  geometry = await ask(main, 'Where does pi come from?', { mode: 'passages' });
  const text = await box(geometry).innerText();
  assert.match(text, /> The area of a circle is \$\\pi r\^2\$/);
  assert.ok(!text.includes('for context'));
  await personSends(geometry);
  sentNothingElse();
});

test('a window can open another: a hole in a hole', async () => {
  await select(algebra, 'The left side becomes a perfect square.');
  nested = await ask(algebra, 'Why half of b?', { mode: 'answer' });
  const text = await box(nested).innerText();
  assert.match(text, /^Completing the square: Why half of b\?/);
  assert.ok(text.includes('### Where the formula comes from'));
  await personSends(nested);
  sentNothingElse();
  await openMap(main);
  await main.waitForTimeout(200);
  assert.deepEqual(await rows(main), [
    ['Math study guide', 1, 'Open'], ['Algebra', 2, 'Open'], ['Completing the square', 3, 'Open'], ['Geometry', 2, 'Open'],
  ]);
  await shot(main, '4-map');
});

test('jump back finds the passage, though its message is no longer on the page', async () => {
  await scrollTo(main, 99999);
  await main.waitForTimeout(500);
  assert.equal(await main.locator('h2:text-is("Geometry")').count(), 0);
  await openMap(geometry);
  await row(geometry, 'Geometry').press('j');
  await ui(main, '.toast:has-text("Source passage")').waitFor({ timeout: 20000 });
  await main.waitForFunction(() => CSS.highlights.has('rh-flash'));
  assert.deepEqual((await painted(main, 'rh-flash')).map((s) => s.slice(0, 21)), ['The area of a circle ']);
  await shot(main, '5-jump-back');
  const seen = await main.locator('li:has-text("The area of a circle")').boundingBox();
  assert.ok(seen.y > 0 && seen.y < 600);

  // Several passages: Next goes to the second.
  await openMap(main);
  await row(main, 'Algebra').click();
  await row(main, 'Algebra').press('j');
  await ui(main, '.toast:has-text("Passage 1 of 2")').waitFor({ timeout: 20000 });
  await ui(main, '.toast button:text-is("Next")').click();
  await ui(main, '.toast:has-text("Passage 2 of 2")').waitFor({ timeout: 20000 });
});

test('understood closes the window and stays on the map', async () => {
  const gone = nested.waitForEvent('close');
  await openMap(nested);
  await row(nested, 'Completing the square').press('u').catch(() => {}); // the page closes under the key press
  await gone;
  await openMap(main);
  await main.waitForTimeout(500);
  assert.equal((await rows(main))[2][2], 'Understood');
});

test('after a restart the map is intact, and a closed window opens at its own chat', async () => {
  await ctx.close();
  await start();
  main = await openPage(GUIDE, ctx.pages()[0]);
  await openMap(main);
  await main.waitForTimeout(300);
  assert.deepEqual(await rows(main), [
    ['Math study guide', 1, 'Open'], ['Algebra', 2, 'Closed'], ['Completing the square', 3, 'Understood'], ['Geometry', 2, 'Closed'],
  ]);
  await shot(main, '6-after-restart');
  const opened = ctx.waitForEvent('page');
  await row(main, 'Algebra').click();
  await row(main, 'Algebra').press('Enter');
  algebra = await opened;
  await algebra.waitForFunction('window.ready');
  assert.match(algebra.url(), /\/chat\/bbbb0001-side-question$/);
  await main.waitForTimeout(400);
  assert.equal((await rows(main))[1][2], 'Open');
  // Again: the same window comes forward, no second one.
  const before = ctx.pages().length;
  await row(main, 'Algebra').press('Enter');
  await main.waitForTimeout(700);
  assert.equal(ctx.pages().length, before);
  sentNothingElse();
});

test('jumping to a closed parent opens it first', async () => {
  // The nested question's parent, Algebra, is closed. Its source must open and flash there.
  await algebra.close();
  await main.waitForTimeout(400);
  const opened = ctx.waitForEvent('page');
  await row(main, 'Completing the square').click();
  await row(main, 'Completing the square').press('j');
  algebra = await opened;
  await ui(algebra, '.toast:has-text("Source passage")').waitFor({ timeout: 20000 });
  await algebra.waitForFunction(() => CSS.highlights.has('rh-flash'));
});

test('a passage that changed is reported, not guessed', async () => {
  const msg = site.chats['aaaa1111-study-guide'].messages[1];
  const old = msg.html;
  msg.html = old.replace('The area of a circle is', 'A circle has area');
  await openPage(GUIDE, main);
  await openMap(main);
  await row(main, 'Geometry').click();
  await row(main, 'Geometry').press('j');
  await ui(main, '.toast:has-text("was not found")').waitFor({ timeout: 40000 });
  await shot(main, '7-not-found');
  msg.html = old;
});

test('a box redrawn while loading is filled again, once', async () => {
  await openPage(GUIDE, main);
  await scrollTo(main, 0);
  await main.waitForTimeout(400);
  site.flags = { wipeBox: true };
  await select(main, 'Work from the outside in.');
  const child = await ask(main, 'Show one example', { mode: 'passages' });
  await child.waitForTimeout(3000);
  const text = await box(child).innerText();
  assert.equal(text.split('Show one example').length, 2, 'once, not twice or never');
  await child.close();
  sentNothingElse();
});

test('a draft already in the box is kept, and adding to it does not send', async () => {
  site.flags = { draft: 'My own draft' };
  await select(main, 'Work from the outside in.');
  const child = await ask(main, 'Show another', { mode: 'passages' });
  await ui(child, '.toast:has-text("Added below the text")').waitFor();
  assert.match(await box(child).innerText(), /^My own draft\s+Calculus: Show another/);
  // Reloaded before sending: filled again.
  site.flags = {};
  await openPage('https://claude.ai/new', child);
  await child.waitForFunction(() => document.querySelector('[data-testid=chat-input]')?.innerText.startsWith('Calculus: Show another'));
  await child.waitForTimeout(1500);
  await child.close();
  sentNothingElse();
});

test('without a message box the text goes to the clipboard, and the panel says so', async () => {
  await select(main, 'Work from the outside in.');
  site.flags = { noBox: true };
  await main.keyboard.press('Alt+q');
  await ui(main, 'textarea').fill('What is outside?');
  const opened = ctx.waitForEvent('page');
  await ui(main, 'textarea').press('Enter');
  const child = await opened;
  await ui(child, '.toast:has-text("Message box not found")').waitFor({ timeout: 25000 });
  await shot(child, '8-no-box');
  const said = await ui(child, '.toast').innerText();
  assert.match(said, /The text is copied/);
  site.flags = {};
  await child.close();
  await box(main).click();
  await main.keyboard.press('Control+v');
  assert.match(await box(main).innerText(), /^Calculus: What is outside\?/);
  await main.keyboard.press('Control+a');
  await main.keyboard.press('Delete');
});

test('a chat that does not hold the question is left off the map', async () => {
  await select(main, 'Work from the outside in.');
  const child = await ask(main, 'Unused question', { mode: 'passages' });
  await child.waitForTimeout(1500);
  await child.evaluate(() => { history.pushState({}, '', '/chat/aaaa1111-study-guide-2'); });
  site.chats['aaaa1111-study-guide-2'] = { title: 'Trip', messages: [{ role: 'user', html: '<p>Plan a trip</p>' }, { role: 'assistant', html: '<p>Sure.</p>' }] };
  await child.evaluate(() => dispatchEvent(new PopStateEvent('popstate')));
  await ui(child, '.toast:has-text("not on the map")').waitFor({ timeout: 15000 });
  await child.close();
});

test('hotkeys can be changed, and clashes are refused', async () => {
  await openMap(main);
  await ui(main, 'button:text-is("Hotkeys")').click();
  await ui(main, '[data-key=map]').click();
  await main.keyboard.press('Alt+d');
  await ui(main, '.hint:has-text("used by Chrome")').waitFor();
  await main.keyboard.press('Alt+w');
  await ui(main, '.hint:has-text("Alt+W set")').waitFor();
  await shot(main, '9-hotkeys');
  await main.keyboard.press('Escape');
  await main.keyboard.press('Alt+w');
  await ui(main, '.tree').waitFor();
});

test('"Check this page" shows which selectors match, and the panel follows dark mode', async () => {
  site.flags = { dark: true };
  await openPage(GUIDE, main);
  await box(main).waitFor();
  await main.keyboard.press('Alt+w');
  await ui(main, '.tree').waitFor();
  await shot(main, '10-map-dark');
  await ui(main, 'button:text-is("Check this page")').click();
  await ui(main, '.checks').waitFor();
  assert.equal(await ui(main, '.checks b.no').count(), 0);
  await shot(main, '11-check-dark');
  assert.ok(await ui(main, '.dock').evaluate((d) => d.classList.contains('dark')));
  site.flags = {};
});

test('in the whole run only the person sent anything, and only the mock was contacted', () => {
  assert.equal(pressed.length, 3);
  sentNothingElse();
  const odd = site.requests.filter((r) => !/^GET \/(mock\/|new$|chat\/|favicon)/.test(r) && r !== 'POST /mock/send');
  assert.deepEqual(odd, []);
  assert.equal(site.requests.filter((r) => r.startsWith('POST')).length, 3);
});
