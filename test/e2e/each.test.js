// A project of its own for each main chat: Rabbit Hole fills in the name, the person presses Create.
// The mock page for a new project is a guess: the real one was never seen.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { makePerson, GUIDE, TRIP, shot, ui, box, boxText, waitBox, select, scrollTo, side, pane } = require('./person.js');

let me;
let main;
before(async () => {
  me = await makePerson({ each: true });
  main = await me.start();
  await me.resize(1536, 860);
});
after(() => me.end());
beforeEach(() => { me.site.flags = {}; });
const stored = () => me.stored();
const top = async (part) => Object.values((await stored()).tree.nodes).find((n) => !n.parent && n.url.includes(part));
const opened = () => me.site.requests.filter((r) => /^GET \/(new|projects\/create|project\/[\w-]+)$/.test(r));
const tip = (page) => ui(page, '.pane.on .makes:not([hidden])');

// Asks, and gives the frame that shows the page for a new project.
async function ask(page, text, question, subject) {
  await page.evaluate(() => window.focus());
  await scrollTo(page, 0);
  await select(page, text);
  await page.locator('body').press('Alt+q');
  await ui(page, 'textarea').fill(question);
  await ui(page, 'input#s').fill(subject);
  await ui(page, 'textarea').press('Enter');
  await ui(page, '.card').waitFor({ state: 'hidden' });
}
async function maker(page) {
  const frame = await (await (await pane(page)).locator('iframe').elementHandle()).contentFrame();
  await frame.locator('#make').waitFor();
  return frame;
}

test('the first side chat opens a new project with the name filled in, and nothing is made without a press', async () => {
  await ask(main, 'A quadratic has the form', 'Why that form?', 'Form');
  const frame = await maker(main);
  await tip(main).getByText('then press Create').waitFor();
  assert.equal(await frame.locator('#pname').inputValue(), 'Math study guide');
  assert.equal(await frame.locator('#about').inputValue(), '', 'only the name');
  assert.deepEqual(me.site.made, []);
  await shot(main, '90-new-project');
  await frame.locator('#make').click();
  await waitBox(frame, 'Why that form?');
  await tip(main).waitFor({ state: 'detached' }).catch(() => {});
  assert.equal(await ui(main, '.makes:not([hidden])').count(), 0);
  assert.deepEqual(me.site.made, ['Math study guide']);
  assert.equal((await top('study-guide')).project.name, 'Math study guide');
  await shot(main, '91-in-the-new-project');
  await me.sends(frame);
  assert.equal(Object.values(me.site.inProject).length, 1);
  me.sentNothingElse();
});

test('the next side chat of that chat starts in it at once', async () => {
  me.site.requests.length = 0;
  await ask(main, 'The discriminant', 'What does it tell?', 'Discriminant');
  const frame = await side(main, 'What does it tell?');
  assert.equal(frame.url(), 'https://claude.ai/project/' + (await top('study-guide')).project.id);
  assert.ok(!opened().includes('GET /projects/create'), opened().join());
  await me.sends(frame);
  assert.equal(me.site.made.length, 1);
});

test('another main chat gets its own, also when the page loads anew and two side chats wait', async () => {
  me.site.flags = { go: 'load' };
  const trip = await me.openPage(TRIP);
  const words = await trip.evaluate(() => [...document.querySelectorAll('#rows [data-testid=assistant-message] p')].map((p) => p.textContent.trim()).filter((t) => t.length > 12).slice(0, 1)[0].slice(0, 12));
  await ask(trip, words, 'First?', 'One');
  await maker(trip);
  await tip(trip).getByText('then press Create').waitFor();
  await ask(trip, words, 'Second?', 'Two');
  const second = await maker(trip);
  await tip(trip).last().getByText('then press Create').waitFor();
  await trip.waitForTimeout(800);
  await second.locator('#make').click();
  await trip.waitForTimeout(500);
  await waitBox(await side(trip, 'Second?'), 'Second?');
  assert.deepEqual(me.site.made, ['Math study guide', 'Trip plan']);
  const { project } = await top('trip-plan');
  await trip.waitForFunction(() => true);
  for (let i = 0; i < 40 && trip.frames().filter((f) => f.url().endsWith('/project/' + project.id)).length < 2; i++) await trip.waitForTimeout(200);
  assert.equal(trip.frames().filter((f) => f.url().endsWith('/project/' + project.id)).length, 2, 'the one that waited went there as well');
  await trip.waitForTimeout(2500);
  assert.equal(await ui(trip, '.tab[aria-current=true] .name').innerText(), 'Two', 'the one they are with stays in use');
  await shot(trip, '94-two-waited');
  assert.notEqual(project.id, (await top('study-guide')).project.id);
  await trip.close();
});

test('a page we do not know: the person types the name, and the rest works', async () => {
  me.site.flags = { create: 'odd' };
  await ui(main, '.panel').waitFor();
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=project]').click();
  await ui(main, '.card').waitFor();
  await main.bringToFront();
  await main.waitForTimeout(600);
  await shot(main, '92-project-card');
  await ui(main, '.card [data-do=fresh]').click();
  await ask(main, 'A quadratic has the form', 'Odd?', 'Odd');
  const frame = await maker(main);
  await tip(main).getByText('Make a project below').waitFor();
  await shot(main, '93-name-by-hand');
  await frame.locator('#pname').click();
  await frame.locator('#pname').pressSequentially('Mine');
  await frame.locator('#make').click();
  await waitBox(frame, 'Odd?');
  assert.equal((await top('study-guide')).project.name, 'Mine');
  await me.sends(frame);
});

test('"Use normal chats": this one, and later ones of this chat, without asking again', async () => {
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=project]').click();
  await ui(main, '.card [data-do=fresh]').click();
  await ask(main, 'A quadratic has the form', 'Plain?', 'Plain');
  await maker(main);
  await tip(main).getByRole('button', { name: 'Use normal chats' }).click();
  assert.equal((await side(main, 'Plain?')).url(), 'https://claude.ai/new');
  me.site.requests.length = 0;
  await ask(main, 'The discriminant', 'Plain too?', 'Plain two');
  await side(main, 'Plain too?');
  assert.deepEqual(opened(), ['GET /new']);
  me.sentNothingElse();
});

test('sent on to the list of projects, and the new one has no message box we know: a normal chat, with one sentence', async () => {
  const trip = await me.openPage(TRIP);
  if (!(await ui(trip, '.list').isVisible())) await trip.keyboard.press('Alt+m');
  await ui(trip, '.list [data-do=project]').click();
  await ui(trip, '.card [data-do=fresh]').click();
  const made = me.site.made.length;
  me.site.flags = { create: 'odd', toList: true, go: 'load', next: { noBox: true } };
  await ask(trip, 'Take the train', 'Listed?', 'Listed');
  const frame = await maker(trip);
  await tip(trip).getByText('Make a project below').waitFor();
  assert.equal(new URL(frame.url()).pathname, '/projects');
  await frame.locator('#pname').click();
  await frame.locator('#pname').pressSequentially('Trips');
  await frame.locator('#make').click();
  await ui(trip, '.toast:has-text("could not be opened")').waitFor({ timeout: 30000 });
  assert.equal((await side(trip, 'Listed?')).url(), 'https://claude.ai/new');
  assert.equal(me.site.made.length, made + 1);
  assert.equal((await top('trip-plan')).project.name, 'Trips', 'kept: it is there, only not usable');
  await trip.close();
  me.sentNothingElse();
});

test('a project with a coordinator cannot hold side chats: the question is in a normal chat, and nothing went to the coordinator', async () => {
  if (!(await ui(main, '.list').isVisible())) await main.keyboard.press('Alt+m');
  await ui(main, '.list [data-do=project]').click();
  await ui(main, '.card [data-do=fresh]').click();
  const sent = me.site.sent.length;
  me.site.flags = { go: 'coordinator' };
  await ask(main, 'A quadratic has the form', 'Lost?', 'Lost');
  const frame = await maker(main);
  await tip(main).getByText('then press Create').waitFor();
  await frame.locator('#make').click();
  await ui(main, '.toast:has-text("your question is in a normal chat")').waitFor({ timeout: 20000 });
  assert.equal((await side(main, 'Lost?')).url(), 'https://claude.ai/new');
  assert.equal(await ui(main, '.makes:not([hidden])').count(), 0);
  assert.equal(me.site.sent.length, sent);
  await shot(main, '95-coordinator');
  me.sentNothingElse();
});
