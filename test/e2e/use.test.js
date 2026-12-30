// "Use in main chat": the three ways from a side chat into the main chat's message box, each into an
// empty box and below a draft. Nothing is ever sent by us.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, shot, ui, box, boxText, waitBox, select, scrollTo, side, pane, press, asks, toast, rect } = require('./person.js');

let me;
let main;
let chat;
before(async () => {
  me = await makePerson();
  main = await me.start();
  await me.resize(1536, 860);
  await scrollTo(main, 0);
  await select(main, 'Otherwise complete', 'to both sides.');
  chat = await asks(main, main, 'Why add that square?', { subject: 'Algebra' });
  await me.sends(chat);
});
after(() => me.end());
const settle = (ms = 500) => main.waitForTimeout(ms);
const flat = (s) => s.replace(/\n+/g, '\n');
const DRAFT = 'Next, quiz me.';
const setDraft = async (text) => {
  await box(main).click();
  await main.keyboard.press('Control+a');
  await main.keyboard.press('Delete');
  if (text) await main.keyboard.insertText(text);
  await settle(200);
};
const use = async () => (await pane(main, 'Algebra')).locator('[data-do=use]').click();
const HEAD = 'From my side chat "Algebra":\n';
const ways = [['an empty box', ''], ['a draft', DRAFT]];
const arrived = async (draft, body) => {
  await waitBox(main, body.split('\n').pop()); // the message of the test before may still show
  await toast(main, 'Added to the main chat\u2019s message box' + (draft ? ' below the text already there' : ''));
  assert.equal(flat(await boxText(main)), (draft ? draft + '\n' : '') + HEAD + body);
  me.sentNothingElse();
};
const ANSWER = ['### Where the formula comes from', '', 'Start from $ax^2 + bx + c = 0$ and divide by $a$.', '', '### Completing the square', '',
  'Add the square of half the middle coefficient to both sides. The left side becomes a perfect square.', '', '$$\\left(x + \\frac{b}{2a}\\right)^2 = \\frac{b^2 - 4ac}{4a^2}$$', '', 'Take square roots, and solve for $x$.'].map((l) => ('> ' + l).trim()).join('\n');

test('one visible button per side chat, whole, also in a narrow box', async () => {
  for (const width of [1536, 1000]) {
    await me.resize(width);
    await settle();
    const at = await pane(main, 'Algebra');
    const b = at.locator('[data-do=use]');
    assert.equal(await b.count(), 1);
    assert.equal(await b.innerText(), 'Use in main chat');
    const parts = await at.locator('.head2 > *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, cut: e.localName === 'button' && e.scrollWidth > e.clientWidth + 1, width: r.width, name: e.className }; }));
    parts.forEach((p, i) => assert.ok(!p.cut && (!i || p.left >= parts[i - 1].right - 0.5), JSON.stringify(parts)));
    assert.ok(parts.find((p) => p.name === 'path').width > 50, 'the name stays readable: ' + JSON.stringify(parts));
    assert.ok(parts.at(-1).right <= (await rect(at)).right);
    await shot(main, '70-button-' + width);
  }
  await me.resize(1536);
});

for (const [name, draft] of ways) {
  test('selected text goes over as it is, into ' + name, async () => {
    await setDraft(draft);
    await select(chat, 'Start from', 'and divide by');
    await use();
    await arrived(draft, '> Start from $ax^2 + bx + c = 0$ and divide by');
    await shot(main, '71-selection' + (draft ? '-draft' : ''));
    assert.ok(await box(main).evaluate((e) => document.hasFocus() && document.activeElement === e), 'ready to type on');
    await chat.evaluate(() => getSelection().removeAllRanges());
  });
}

for (const [name, draft] of ways) {
  test('nothing selected: the last answer, into ' + name, async () => {
    await setDraft(draft);
    await scrollTo(chat, 0);
    await use();
    await ui(main, '.menu').waitFor();
    await settle(300);
    if (draft) await shot(main, '72-choice');
    assert.deepEqual(await ui(main, '.menu:last-child [role=menuitem] span').evaluateAll((els) => els.map((e) => e.firstChild.nodeValue)), ['Last answer', 'Short summary']);
    assert.equal(flat(await boxText(main)), draft, 'nothing before a choice');
    await ui(main, '.menu:last-child [data-do=answer]').click();
    await arrived(draft, ANSWER.replace(/\n>(?=\n)/g, '\n>'));
  });
}

for (const [name, draft] of ways) {
  test('nothing selected: a short summary, asked for in the side chat and sent by the person, into ' + name, async () => {
    await setDraft(draft);
    const sent = me.site.sent.length;
    await use();
    await ui(main, '.menu:last-child [data-do=summary]').click();
    await toast(main, 'Press Send in \u201cAlgebra\u201d');
    assert.match(await boxText(chat), /^Sum up what this side chat found in about 3 lines/);
    assert.equal(me.site.sent.length, sent, 'it waits for the person');
    await settle();
    if (draft) await shot(main, '73-summary-asked');
    assert.equal(flat(await boxText(main)), draft);
    await me.sends(chat);
    await toast(main, 'The summary of \u201cAlgebra\u201d is ready');
    assert.equal(await (await pane(main, 'Algebra')).locator('[data-do=use]').innerText(), 'Use the summary');
    await settle();
    if (draft) await shot(main, '74-summary-ready');
    // By the message, or by the button of the side chat.
    if (draft) await use();
    else await ui(main, '.toast button:has-text("Use in main chat")').click();
    await arrived(draft, '> Half of b squared is what turns the left side into a perfect square.\n>\n> It gives $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$.\n>\n> It works for every quadratic.');
    assert.equal(await (await pane(main, 'Algebra')).locator('[data-do=use]').innerText(), 'Use in main chat');
  });
}

test('another question after the summary: the button offers the choice again', async () => {
  await setDraft('');
  await use();
  await ui(main, '.menu:last-child [data-do=summary]').click();
  await toast(main, 'Press Send in');
  await me.sends(chat);
  await toast(main, 'is ready');
  await box(chat).click();
  await main.keyboard.insertText('And for cubics?');
  await me.sends(chat);
  assert.equal(await (await pane(main, 'Algebra')).locator('[data-do=use]').innerText(), 'Use in main chat');
  await use();
  await ui(main, '.menu:last-child [data-do=answer]').click();
  await arrived('', ANSWER);
});

test('Alt+B with nothing selected offers the same choice; Esc leaves everything as it was', async () => {
  await setDraft(DRAFT);
  await box(chat).press('Alt+b');
  await ui(main, '.menu').waitFor();
  await main.keyboard.press('Escape');
  await settle(300);
  assert.equal(await ui(main, '.menu').count(), 0);
  assert.equal(flat(await boxText(main)), DRAFT);
});

test('a side chat without an answer says so', async () => {
  await setDraft('');
  await main.evaluate(() => window.focus());
  await scrollTo(main, 0);
  await select(main, 'The discriminant');
  await asks(main, main, 'What is it for?', { subject: 'New' });
  for (const what of ['answer', 'summary']) {
    await (await pane(main, 'New')).locator('[data-do=use]').click();
    await ui(main, `.menu:last-child [data-do=${what}]`).click();
    await toast(main, 'There is no answer in \u201cNew\u201d yet');
  }
  assert.equal(await boxText(main), '');
  me.sentNothingElse();
});

test('where the side chats cover the page, they make way so the text is seen', async () => {
  await me.resize(700);
  await settle();
  await ui(main, '.tab:has-text("Algebra")').click();
  chat = await side(main);
  await select(chat, 'Start from', 'and divide by');
  await use();
  await toast(main, 'Added to the main chat\u2019s message box');
  await ui(main, '.panel').waitFor({ state: 'hidden' });
  await settle();
  await shot(main, '75-narrow');
  await ui(main, '.toast button:has-text("Back to side chat")').click();
  await ui(main, '.panel').waitFor();
  await me.resize(1536);
});

test('in the dark', async () => {
  me.site.flags = { dark: true };
  await me.openPage(GUIDE, main);
  chat = await side(main);
  await use();
  await ui(main, '.menu').waitFor();
  await settle(300);
  await shot(main, '76-dark-choice');
  me.sentNothingElse();
});
