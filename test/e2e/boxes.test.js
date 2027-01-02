// The round of 2026-12-28: removing, the question card, small boxes, the bell, markers that toggle,
// what goes along, and movement. Layout is measured, not only behaviour.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, TRIP, shot, ui, box, boxText, select, scrollTo, side, pane, panes, press, asks, tabs, rows, seeMarks, rect } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson();
  main = await me.start();
  await me.resize(1536, 860);
});
after(() => me.end());
const settle = (page = main) => page.waitForTimeout(600);
const current = () => ui(main, '.tab[aria-current=true] .name').innerText();
const names = async () => (await panes(main)).map((p) => p.name + (p.at ? ' *' : ''));
const focusMain = () => main.evaluate(() => window.focus());
const preset = async (text, subject, question = 'Why?') => {
  await focusMain();
  await scrollTo(main, 0);
  await select(main, text);
  return asks(main, main, question, { subject });
};
const state = (name) => ui(main, `.tab:has-text("${name}")`).evaluate((e) => (e.className.match(/\b(busy|new)\b/) || [''])[0]);
const waitState = async (name, want) => {
  for (let i = 0; i < 80; i++) {
    if ((await state(name)) === want) return;
    await main.waitForTimeout(150);
  }
  assert.equal(await state(name), want, name);
};
// Every one of these is whole: on one line, not cut off, not over another.
async function wholeAndApart(loc, what) {
  const all = await loc.evaluateAll((els) => els.filter((e) => e.offsetWidth).map((e) => {
    const r = e.getBoundingClientRect();
    return { text: e.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, cut: e.scrollWidth > e.clientWidth + 1, lines: Math.round((e.clientHeight - parseFloat(getComputedStyle(e).paddingTop) * 2) / parseFloat(getComputedStyle(e).lineHeight)) };
  }));
  assert.ok(all.length, what);
  for (const a of all) {
    assert.ok(!a.cut && a.lines <= 1, what + ' wraps or is cut: ' + JSON.stringify(a));
    for (const b of all) if (a !== b) assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, what + ' overlap: ' + JSON.stringify([a, b]));
  }
  return all;
}

test('the question card says what each field is, and offers only amounts that differ', async () => {
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').waitFor();
  await settle();
  await shot(main, '30-ask');
  const labels = await ui(main, '.card').evaluate((c) => [...c.querySelectorAll('label[for], legend')].filter((e) => e.checkVisibility()).map((e) => e.firstChild.nodeValue));
  assert.deepEqual(labels, ['Your question', 'Name of the side chat', 'Claude also reads']);
  for (const [label, field] of [['Your question', 'q'], ['Name of the side chat', 's']]) {
    const l = await rect(ui(main, `label[for=${field}]:has-text("${label}")`));
    const f = await rect(ui(main, '#' + field));
    assert.ok(l.bottom <= f.top + 1 && f.top - l.bottom < 10, label + ' stands right above its field');
  }
  const modes = await ui(main, '.modes label').evaluateAll((els) => els.map((e) => [e.childNodes[1].nodeValue, parseInt(e.querySelector('.n').textContent.replace(/\D/g, ''), 10), e.querySelector('input').checked, e.offsetHeight]));
  assert.deepEqual(modes.map((m) => m[0]), ['Just what I selected', 'The part it\u2019s in', 'This whole reply', 'The whole chat so far']);
  assert.ok(modes.every((m, i) => !i || m[1] > modes[i - 1][1] * 1.1), JSON.stringify(modes));
  assert.ok(modes.every((m) => m[3] < 32), 'one line each: ' + JSON.stringify(modes));
  assert.deepEqual(modes.filter((m) => m[2]).map((m) => m[0]), ['The part it\u2019s in']);
  const card = await rect(ui(main, '.card'));
  assert.ok(card.top >= 0 && card.bottom <= 860 && card.right <= 1536);
});

test('what goes along is outlined on the page', async () => {
  const frame = () => rect(ui(main, '.frames > div').first());
  const section = await frame();
  const reply = await rect(main.locator('[data-testid=assistant-message]').first());
  assert.ok(section.bottom < reply.bottom && section.top > reply.top - 8, JSON.stringify([section, reply]));
  await ui(main, '.modes label:has-text("Just what I selected")').hover();
  await settle();
  const passage = await frame();
  assert.ok(passage.bottom - passage.top < section.bottom - section.top - 20, JSON.stringify([passage, section]));
  await ui(main, '.modes label:has-text("This whole reply")').hover();
  await settle();
  const whole = await frame();
  assert.ok(Math.abs(whole.top - Math.max(reply.top - 6, whole.top)) < 2 && whole.left <= reply.left && whole.right >= reply.right, JSON.stringify([whole, reply]));
  await shot(main, '31-outline-reply');
  await ui(main, 'textarea').hover();
  await settle();
  assert.deepEqual(await frame(), section, 'back to the one that is picked');
  await main.keyboard.press('Escape');
  await settle();
  assert.equal(await ui(main, '.frames > div').count(), 0);
});

test('a reply without headings has no separate part to offer', async () => {
  me.site.chats['dddd4444-plain'] = { title: 'Plain', messages: [{ role: 'user', html: '<p>Tell me about rivers.</p>' }, { role: 'assistant', html: ('<p>' + 'A river carries water and silt to the sea, and shapes the land on its way. '.repeat(6) + '</p>').repeat(4) }] };
  await me.openPage('https://claude.ai/chat/dddd4444-plain', main);
  await select(main, 'A river carries', 'to the sea');
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').waitFor();
  assert.deepEqual(await ui(main, '.modes label').evaluateAll((els) => els.map((e) => e.childNodes[1].nodeValue)), ['Just what I selected', 'This whole reply']);
  await main.keyboard.press('Escape');
  await me.openPage(GUIDE, main);
});

test('the whole chat goes along, also what claude.ai has taken off the page', async () => {
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.locator('body').press('Alt+q');
  const told = parseInt((await ui(main, '.modes label:has-text("whole chat") .n').innerText()).replace(/\D/g, ''), 10);
  await main.keyboard.press('Escape');
  await settle();
  await select(main, 'Otherwise complete', 'to both sides.'); // cancelling picks nothing
  const chat = await asks(main, main, 'Where do I use this?', { subject: 'Whole', mode: 'chat' });
  const text = await boxText(chat);
  const words = text.split(/\s+/).length;
  assert.ok(told > words / 2 && told < words * 2, `said about ${told}, was ${words}`);
  assert.match(text, /That whole chat so far, for context:/);
  for (const part of ['Make me a math study guide', 'Practice: factoring', 'Practice: circles', 'Practice: proofs']) assert.ok(text.includes(part), part);
  assert.equal(text.split('Give me practice on').length - 1, 8, 'each message once');
  assert.ok((await main.evaluate(() => document.querySelector('#list').scrollTop)) < 5, 'and the page is back where it was');
  await press(main, 'remove', 'Whole');
  await settle();
});

test('a new side chat has no greeting, no artifacts, no decoration, and its box at the bottom', async () => {
  me.site.flags = { notice: true };
  const fresh = await preset('Otherwise complete', 'Algebra');
  await settle();
  await shot(main, '32-new-box');
  if (await ui(main, '.undo').isVisible()) assert.ok((await rect(ui(main, '.undo'))).top >= (await rect(ui(main, '.pane.on .head2'))).bottom, 'the pill of the last removal moves out of the way');
  const seen = await fresh.evaluate(() => ({ text: document.body.innerText, canvas: document.querySelector('#snow').checkVisibility(), corner: document.querySelector('#corner').checkVisibility(), high: innerHeight, field: document.querySelector('fieldset').getBoundingClientRect().toJSON(), notice: document.querySelector('#limit').getBoundingClientRect().top, limit: document.querySelector('#limit').checkVisibility(), model: document.querySelector('#model').checkVisibility(), send: document.querySelector('#send').getBoundingClientRect().toJSON() }));
  assert.doesNotMatch(seen.text, /Hey there|Recent artifacts|Japan trip/);
  assert.ok(!seen.canvas && !seen.corner);
  assert.ok(seen.field.top - seen.notice < 60, 'and stands with the message box: ' + JSON.stringify(seen));
  assert.ok(seen.limit && /close to your limit/.test(seen.text), 'a notice stays');
  assert.ok(seen.model && seen.send.bottom <= seen.high, 'model picker and Send stay');
  assert.ok(seen.high - seen.field.bottom >= 4 && seen.high - seen.field.bottom < 30, JSON.stringify(seen));
  me.site.flags = {};
  // Sent: an ordinary chat, with nothing moved out of place.
  await me.sends(fresh);
  await settle();
  const after = await fresh.evaluate(() => ({ header: document.querySelector('header').checkVisibility(), high: innerHeight, field: document.querySelector('fieldset').getBoundingClientRect().toJSON(), lifted: [...document.querySelectorAll('*')].filter((e) => e.style && e.style.position === 'relative').length }));
  assert.ok(!after.header && !after.lifted && after.high - after.field.bottom < 24, JSON.stringify(after));
  await shot(main, '33-sent-box');
});

test('the main page of a new chat is left alone', async () => {
  const other = await me.openPage('https://claude.ai/new');
  assert.ok(await other.locator('#hello').isVisible() && await other.locator('#recent').isVisible() && await other.locator('#snow').isVisible());
  await other.close();
});

test('the main text moves to the left, and the side chats get the space', async () => {
  await me.resize(1860, 1000);
  await settle();
  const text = await rect(main.locator('fieldset'));
  const aside = await rect(main.locator('aside'));
  const panel = await rect(ui(main, '.panel'));
  assert.ok(text.left - aside.right < 60, 'at the left edge: ' + JSON.stringify([aside, text]));
  assert.ok(text.width > 640, 'still a comfortable width: ' + text.width);
  assert.ok(panel.left >= text.right && panel.width > 600, JSON.stringify([text, panel]));
  await shot(main, '34-text-left');
  // The width chosen by hand holds, and a double-click gives it back.
  const grip = await ui(main, '.grip').boundingBox();
  await main.mouse.move(grip.x + grip.width / 2, 500);
  await main.mouse.down();
  await main.mouse.move(grip.x + 180, 500, { steps: 6 });
  await main.mouse.up();
  await settle();
  const less = await rect(ui(main, '.panel'));
  assert.ok(Math.abs(panel.width - less.width - 180) < 12, panel.width + ' -> ' + less.width);
  assert.ok((await rect(main.locator('fieldset'))).left - aside.right < 60, 'the text stays at the left');
  await ui(main, '.grip').dblclick();
  await settle();
  assert.ok(Math.abs((await rect(ui(main, '.panel'))).width - panel.width) < 3);
});

test('four boxes: apart, large enough, and their sizes are remembered', async () => {
  for (const [text, name] of [['The discriminant', 'Discriminant'], ['An angle inscribed', 'Circle'], ['The derivative is', 'Slope']]) await me.sends(await preset(text, name));
  await settle();
  const list = await panes(main);
  assert.equal(list.length, 4);
  for (const a of list) {
    assert.ok(a.width >= 340 && a.height >= 330, JSON.stringify(a));
    for (const b of list) if (a !== b) assert.ok(a.left + a.width < b.left || b.left + b.width < a.left || a.top + a.height < b.top || b.top + b.height < a.top, 'apart: ' + JSON.stringify([a, b]));
  }
  assert.equal(new Set(list.map((p) => p.left)).size, 2);
  await wholeAndApart(ui(main, '.tab'), 'names on top');
  await main.waitForTimeout(6000);
  await shot(main, '35-four-boxes');
  const line = await ui(main, '.divider.h').first().boundingBox();
  await main.mouse.move(line.x + 100, line.y + line.height / 2);
  await main.mouse.down();
  await main.mouse.move(line.x + 100, line.y - 100, { steps: 6 });
  await main.mouse.up();
  await settle();
  const sizesNow = async () => (await panes(main)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.width, p.height]);
  const sizes = await sizesNow();
  assert.ok(sizes.some((s) => s[1] !== sizes[0][1]), JSON.stringify(sizes));
  await me.openPage(GUIDE, main);
  await side(main);
  await settle();
  const again = await sizesNow();
  assert.ok(again.every((s, i) => Math.abs(s[0] - sizes[i][0]) < 3 && Math.abs(s[1] - sizes[i][1]) < 3), JSON.stringify([sizes, again]));
});

test('a marker opens and closes its side chat', async () => {
  await scrollTo(main, 0);
  await seeMarks(main, ['1', '2', '3']);
  const mark = ui(main, '.mark:has-text("2")').first();
  await mark.click();
  await settle();
  assert.ok(!(await names()).some((n) => n.startsWith('Discriminant')), (await names()).join());
  await shot(main, '36-closed-by-marker');
  await mark.click();
  await settle();
  assert.ok((await names()).includes('Discriminant *'));
  // Turned around half way: it ends where the last press says.
  await mark.click();
  await main.waitForTimeout(60);
  await mark.click();
  await settle();
  assert.ok((await names()).includes('Discriminant *'));
  assert.equal(await ui(main, '.pane.leaving').count(), 0);
  // From the row on top: first in use, then closed, then open again.
  const tab = ui(main, '.tab:has-text("Slope")');
  await tab.click();
  assert.ok((await names()).includes('Slope *'));
  await tab.click();
  await settle();
  assert.equal((await names()).length, 3);
  await tab.click();
  await settle();
  assert.ok((await names()).includes('Slope *'));
});

test('Undo covers no button of a box', async () => {
  await press(main, 'remove', 'Slope');
  await settle();
  const pill = await rect(ui(main, '.undo'));
  const buttons = await ui(main, '.pane.on .head2 button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(buttons.length >= 6 && buttons.every((b) => b.right <= pill.left || b.left >= pill.right || b.bottom <= pill.top || b.top >= pill.bottom), JSON.stringify([pill, buttons]));
  await shot(main, '36b-undo-over-boxes');
  await main.locator('body').click({ position: { x: 300, y: 300 } });
  await ui(main, '.undo button').click();
  await settle();
  assert.ok((await names()).some((n) => n.startsWith('Slope')));
});

test('a bell shows an answer that came in while something else was in use', async () => {
  await press(main, 'only', 'Slope');
  await ui(main, '.tab:has-text("Circle")').click();
  me.site.flags = { slow: 500 };
  await me.openPage(GUIDE, main);
  await side(main);
  await settle();
  me.site.flags = {};
  const slope = await side(main);
  const name = await current();
  const other = name === 'Slope' ? 'Circle' : 'Slope';
  const ask = async (frame) => {
    await box(frame).click();
    await frame.locator('body').pressSequentially('And then?');
    await main.waitForTimeout(400);
    me.pressed.push('And then?');
    await frame.click('#send');
  };
  await ask(slope);
  await waitState(name, 'busy');
  await main.mouse.move(300, 300);
  await box(main).click();
  const head = (await pane(main, name)).locator('.head2');
  assert.equal(await head.locator('.works').count(), 1, 'three dots while it answers');
  await shot(main, '37-answering');
  await waitState(name, 'new');
  assert.equal(await head.locator('.bell').count(), 1);
  await scrollTo(main, 0);
  await settle();
  assert.equal(await ui(main, '.mark.new').count(), 1);
  await shot(main, '38-bell');
  // Looking at it clears it.
  await box(slope).click();
  await waitState(name, '');
  assert.equal(await ui(main, '.mark.new').count(), 0);
  // Closed while it answers: it goes on, and says so when it is done.
  await ask(slope);
  await waitState(name, 'busy');
  await press(main, 'hide', name);
  await settle();
  assert.deepEqual([await names(), await current()], [[other], other]);
  await waitState(name, 'new');
  await main.keyboard.press('Alt+x');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await ui(main, `.ready:has-text("Answer ready: ${name}")`).waitFor();
  await settle();
  await shot(main, '39-ready-panel-closed');
  await ui(main, '.ready').click();
  await settle();
  assert.ok((await names()).includes(name + ' *'));
  assert.equal(await state(name), '');
  assert.equal(await ui(main, '.ready').isVisible(), false);
  me.sentNothingElse();
});

test('Remove takes it out of every list and tab at once, and Undo brings all of it back', async () => {
  const parent = await side(main);
  const name = await current();
  await select(parent, 'Add the square of half');
  await me.sends(await asks(main, parent, 'Why half?', { subject: 'Half' }));
  await scrollTo(main, 0);
  const tab2 = await me.openPage(GUIDE);
  await tab2.waitForTimeout(800);
  await main.bringToFront();
  const was = { panes: await panes(main), tabs: await tabs(main), stored: (await me.stored()).tree };
  await ui(main, '.panel [data-do=list]').click();
  await settle();
  const rowsBefore = await rows(main);
  await ui(main, `.row:has(b:text-is("${name}"))`).click();
  await main.waitForTimeout(250);
  await wholeAndApart(ui(main, '.row .acts button'), 'buttons of a row');
  const acts = await ui(main, '.row .acts button').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  assert.equal(acts, 1, 'the buttons share one line');
  await shot(main, '40-list');
  await ui(main, '.row button:has-text("Remove")').click();
  // Held half way, to look at it: the row shrinks in its place while the others are on their way up.
  const mid = await main.evaluate(async () => {
    const root = document.querySelector('rabbit-hole-panel').shadowRoot;
    for (let i = 0; i < 200 && !root.querySelector('.rows .ghost'); i++) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => setTimeout(r, 60));
    const all = [...root.querySelectorAll('.rows > *')].flatMap((e) => e.getAnimations());
    all.forEach((a) => a.pause());
    return { ghosts: root.querySelectorAll('.rows .ghost').length, moving: all.length };
  });
  await shot(main, '41-removing');
  assert.ok(mid.ghosts >= 1 && mid.moving > mid.ghosts, JSON.stringify(mid));
  await ui(main, '.rows > *').evaluateAll((els) => els.forEach((e) => e.getAnimations().forEach((a) => a.play())));
  await settle();
  assert.equal(await ui(main, '.ghost').count(), 0);
  await shot(main, '42-removed');
  const gone = (list) => list.every((r) => r[1] !== name && r[1] !== 'Half');
  assert.ok(gone(await rows(main)) && (await rows(main)).length === rowsBefore.length - 2);
  const pill = await rect(ui(main, '.undo'));
  const panel = await rect(ui(main, '.panel'));
  assert.ok(pill.right <= panel.left && pill.bottom <= (await rect(main.locator('fieldset'))).top, 'with the other messages, under the main text: ' + JSON.stringify([pill, panel]));
  await ui(main, 'button:text-is("All conversations")').click();
  await settle();
  assert.ok(gone(await rows(main)), 'and from All conversations');
  assert.ok(!(await tabs(tab2)).some((t) => t.includes(name) || t.includes('Half')), 'and from another tab');
  const now = (await me.stored()).tree;
  assert.ok(!Object.values(now.nodes).some((n) => [name, 'Half'].includes(n.subject)));
  await ui(main, '.undo button').click();
  await settle();
  assert.deepEqual((await me.stored()).tree.nodes, was.stored.nodes);
  await ui(main, 'button:text-is("This conversation")').click();
  await settle();
  assert.deepEqual((await rows(main)).map((r) => r.slice(0, 3)), rowsBefore.map((r) => r.slice(0, 3)));
  await main.keyboard.press('Escape');
  await settle();
  assert.deepEqual((await panes(main)).map((p) => p.name).sort(), was.panes.map((p) => p.name).sort());
  assert.deepEqual((await tabs(main)).map((t) => t.replace(' *', '')), was.tabs.map((t) => t.replace(' *', '')));
  await tab2.close();
});

test('the last side chat of a conversation takes the conversation with it, and back', async () => {
  await me.openPage(TRIP, main);
  await select(main, 'Start in Alfama');
  await me.sends(await asks(main, main, 'Why early?', { subject: 'Alfama' }));
  await press(main, 'remove', 'Alfama');
  await settle();
  await seeMarks(main, []);
  assert.equal(await ui(main, '.pane.on').count(), 0);
  await shot(main, '43-last-removed');
  assert.ok(!Object.values((await me.stored()).tree.nodes).some((n) => /cccc3333/.test(n.url || '')), 'no empty conversation is left');
  await ui(main, '.undo button').click();
  await settle();
  await seeMarks(main, ['1']);
  assert.deepEqual(await names(), ['Alfama']);
  // Left alone, the offer goes away by itself.
  await press(main, 'remove', 'Alfama');
  await main.mouse.move(200, 300);
  await main.waitForTimeout(7400);
  assert.equal(await ui(main, '.undo').isVisible(), false);
});

test('every screen in the dark, and nothing moves for those who asked for that', async () => {
  me.site.flags = { dark: true };
  await main.emulateMedia({ reducedMotion: 'reduce' });
  await me.openPage(GUIDE, main);
  await scrollTo(main, 0);
  await ui(main, '.mark').first().click();
  await side(main);
  await ui(main, '.mark:has-text("2")').first().click();
  await side(main);
  await settle();
  await shot(main, '44-dark-boxes');
  await ui(main, '.mark').first().click();
  assert.equal(await ui(main, '.pane').evaluateAll((els) => els.flatMap((e) => e.getAnimations()).length), 0);
  await ui(main, '.panel [data-do=list]').click();
  await ui(main, '.row').first().click();
  await settle();
  await shot(main, '45-dark-list');
  await ui(main, '.row button:has-text("Remove")').click();
  await ui(main, '.undo').waitFor();
  assert.equal(await ui(main, '.ghost').count(), 0);
  await shot(main, '46-dark-undo');
  await ui(main, '.undo button').click();
  await main.keyboard.press('Escape');
  await focusMain();
  await select(main, 'Otherwise complete', 'to both sides.');
  await main.locator('body').press('Alt+q');
  await ui(main, 'textarea').waitFor();
  await settle();
  await shot(main, '47-dark-ask');
  await ui(main, 'textarea').fill('Why?');
  await ui(main, 'input#s').fill('Dark');
  await ui(main, 'textarea').press('Enter');
  await side(main, 'Why?');
  await settle();
  await shot(main, '48-dark-new-box');
  me.sentNothingElse();
});
