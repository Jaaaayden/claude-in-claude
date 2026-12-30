// What a person does and sees, for the end-to-end tests. `sends` is the only thing here that sends.
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeSite } = require('../mock/site.js');
const { launch } = require('../mock/launch.js');

const OUT = path.join(__dirname, '../out');
const GUIDE = 'https://claude.ai/chat/aaaa1111-study-guide';
const TRIP = 'https://claude.ai/chat/cccc3333-trip-plan';

// each: every main chat gets a project of its own, as for a new user. Off for the tests that are not about it.
async function makePerson({ each, ...options } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rabbit-hole-'));
  const me = { site: makeSite(), pressed: [], ctx: null, main: null };

  me.start = async (url = GUIDE) => {
    me.ctx = await launch(profile, me.site, options);
    me.ctx.setDefaultTimeout(20000);
    const worker = me.ctx.serviceWorkers()[0] || (await me.ctx.waitForEvent('serviceworker'));
    if (!each) await worker.evaluate(() => chrome.storage.local.set({ projectEach: false }));
    me.main = await me.openPage(url, me.ctx.pages()[0]);
    return me.main;
  };
  me.stop = () => me.ctx.close();
  me.end = async () => {
    await me.ctx.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  };
  me.openPage = async (url, page) => {
    page = page || (await me.ctx.newPage());
    await page.goto(url);
    await page.waitForFunction(() => window.ready);
    await page.waitForTimeout(500);
    return page;
  };
  me.resize = async (width, height = 860) => {
    const worker = me.ctx.serviceWorkers()[0] || (await me.ctx.waitForEvent('serviceworker'));
    await worker.evaluate(async ([width, height]) => {
      const [win] = await chrome.windows.getAll({ windowTypes: ['normal'] });
      await chrome.windows.update(win.id, { left: 0, top: 0, width, height });
    }, [width, height]);
    await me.main.waitForTimeout(400);
  };
  me.stored = async () => {
    const worker = me.ctx.serviceWorkers()[0] || (await me.ctx.waitForEvent('serviceworker'));
    return worker.evaluate(() => chrome.storage.local.get(null));
  };

  // Everything sent came from a press by the person.
  me.sentNothingElse = () => assert.deepEqual(me.site.sent, me.pressed);
  me.sends = async (page) => {
    await page.waitForTimeout(1600); // our own checks on the box are over
    me.pressed.push(await boxText(page));
    await page.click('#send');
    await page.waitForFunction(() => location.pathname.includes('/chat/') && document.querySelector('[data-is-streaming=false]') && !document.querySelector('[data-is-streaming=true]'));
    await page.waitForTimeout(900);
  };
  return me;
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const ui = (page, css) => page.locator('rabbit-hole-panel ' + css);
const box = (page) => page.locator('[data-testid=chat-input]');
const boxText = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=chat-input] p')].map((p) => p.textContent).join('\n').trim());
const waitBox = (page, text) => page.waitForFunction((t) => [...document.querySelectorAll('[data-testid=chat-input] p')].map((p) => p.textContent).join('\n').includes(t), text);
const count = (text, part) => text.split(part).length - 1;

// Selects text that starts with `from` and ends with `to`, looking only at what is on the page.
async function select(page, from, to = from) {
  await page.evaluate(([from, to]) => {
    const walk = document.createTreeWalker(document.querySelector('#rows'), NodeFilter.SHOW_TEXT, (n) => (n.parentElement.closest('.lead, .katex-mathml') ? 2 : 1));
    let start = null;
    for (let n; (n = walk.nextNode()); ) {
      if (!start && n.nodeValue.includes(from)) start = [n, n.nodeValue.indexOf(from)];
      if (start && n.nodeValue.includes(to)) {
        window.focus();
        getSelection().setBaseAndExtent(...start, n, n.nodeValue.indexOf(to) + to.length);
        return;
      }
    }
    throw new Error('Not on the page: ' + from);
  }, [from, to]);
}
const scrollTo = async (page, top) => {
  await page.evaluate((t) => { document.querySelector('#list').scrollTop = t; }, top);
  await page.waitForTimeout(350);
};
const painted = (page, name) => page.evaluate((n) => [...(CSS.highlights.get(n) || [])].map((r) => r.toString()), name);

// The pane of the side chat in use, or of the one with this name.
async function pane(page, name) {
  const id = await ui(page, name ? `.tab:has-text("${name}")` : '.tab[aria-current=true]').first().getAttribute('data-id');
  return ui(page, `.pane[data-id=${id}]`);
}
// Presses a button of that pane, in its menu if it is not on the line itself.
async function press(page, what, name) {
  const at = await pane(page, name);
  if (['source', 'hide'].includes(what)) return at.locator(`[data-do=${what}]`).click();
  await at.locator('[data-do=more]').click();
  await ui(page, `.menu:last-child [data-do=${what}]`).click();
}
// The side chats on show, in order.
const panes = (page) => ui(page, '.pane.on').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { name: e.querySelector('.path b').textContent, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), at: e.classList.contains('at') }; }));
// The side chat in use, as a frame.
async function side(page, has) {
  const el = await (await pane(page)).locator('iframe').elementHandle();
  const frame = await el.contentFrame();
  await frame.waitForFunction(() => window.ready);
  await box(frame).waitFor();
  if (has) await waitBox(frame, has);
  return frame;
}
// Opens a side chat about what is selected on `where` (the page or a frame).
async function asks(page, where, question, { subject, mode } = {}) {
  await where.locator('body').press('Alt+q');
  await ui(page, 'textarea').waitFor();
  if (mode) await ui(page, `input[value=${mode}]`).check();
  await ui(page, 'textarea').fill(question);
  if (subject) await ui(page, 'input#s').fill(subject);
  await ui(page, 'textarea').press('Enter');
  await ui(page, '.card').waitFor({ state: 'hidden' });
  return side(page, question);
}
const tabs = (page) => ui(page, '.tab').evaluateAll((els) => els.map((e) => e.querySelector('.num').textContent + ' ' + e.querySelector('.name').textContent + (e.getAttribute('aria-current') === 'true' ? ' *' : '')));
const rows = (page) => ui(page, '.row').evaluateAll((els) => els.map((e) => [e.querySelector('.num').textContent, e.querySelector('b').textContent, +e.getAttribute('aria-level'), e.querySelector('.state').textContent]));
const marks = (page) => ui(page, '.mark').evaluateAll((els) => els.filter((e) => e.style.display !== 'none').map((e) => e.textContent));
// Waits until exactly these markers show.
async function seeMarks(page, want) {
  let now;
  for (let i = 0; i < 30; i++) {
    now = (await marks(page)).sort();
    if (JSON.stringify(now) === JSON.stringify(want)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.deepEqual(now, want);
}
const toast = (page, text) => ui(page, `.toast:has-text("${text}")`).waitFor({ timeout: 30000 });
const rect = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; });

module.exports = { makePerson, GUIDE, TRIP, OUT, shot, ui, box, boxText, waitBox, count, select, scrollTo, painted, side, pane, panes, press, asks, tabs, rows, marks, seeMarks, toast, rect };
