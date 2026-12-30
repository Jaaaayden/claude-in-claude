// The person asks for a side chat's answer in the main chat, and goes on in another side chat while it loads.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { GUIDE, shot, ui, box, boxText, waitBox, count } = require('./person.js');
const { makeTester, HEAD } = require('./person-more.js');

let me;
let main;
before(async () => {
  me = await makeTester();
  main = await me.start();
  await me.resize(1536, 860);
  await me.set({ projectTip: true, groupTip: true });
  await me.sends(await me.askAbout('Otherwise complete', 'Why add that square?', 'Algebra'));
  await me.sends(await me.askAbout('The discriminant', 'What does it tell?', 'Disc'));
});
after(() => me.end());

test('typing in another side chat meanwhile: the keys stay there, and the main chat gets only the text', async () => {
  me.slow = (p) => (p.startsWith('/mock/chat/bbbb0001') ? 3000 : 0);
  for (const [width, mine] of [[1536, 'Could you show me a second example with other numbers, and then a third one?'], [1536, ''], [700, 'Could you show me a second example with other numbers, and then a third one?']]) {
    await me.clear(main); // before the panel may cover it
    await me.resize(width);
    await me.openPage(GUIDE, main);
    await ui(main, '.tab:has-text("Algebra")').first().waitFor();
    if (!(await ui(main, '.pane.on:has(.path b:text-is("Algebra"))').count())) await ui(main, '.tab:has-text("Algebra")').first().click();
    await me.use('answer');
    if (!(await ui(main, '.pane.on:has(.path b:text-is("Disc"))').count())) await ui(main, '.tab:has-text("Disc")').first().click();
    const there = await me.frame('Disc');
    await box(there).click();
    await main.keyboard.type(mine, { delay: 90 });
    await waitBox(main, 'Take square roots');
    await main.waitForTimeout(500);
    await main.keyboard.type(' Thanks', { delay: 60 });
    const at = width + ' "' + mine + '"';
    assert.equal(await boxText(there), (mine + ' Thanks').trim(), at);
    const text = await boxText(main);
    assert.ok(text.startsWith(HEAD) && !text.includes('Thanks') && count(text, HEAD) === 1, at + ': ' + text);
    await shot(main, '82-other-side-' + width);
    await main.keyboard.press('Control+a');
    await main.keyboard.press('Delete');
    await main.waitForTimeout(300);
  }
  me.slow = () => 0;
  me.sentNothingElse();
});
