// More of what a person does, for the tests of what may go wrong between chats.
const { makePerson, GUIDE, ui, box, scrollTo, select, pane, press, asks } = require('./person.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HEAD = 'From my side chat';

// slow(path, request): ms to wait before an answer. dead(path, request): it fails.
async function makeTester(options) {
  const me = await makePerson(options);
  me.slow = () => 0;
  me.dead = () => false;
  const { handle } = me.site;
  me.site.handle = async (route) => {
    const path = new URL(route.request().url()).pathname;
    const ms = me.slow(path, route.request());
    if (ms) await sleep(ms);
    return me.dead(path, route.request()) ? route.abort().catch(() => {}) : handle(route).catch(() => {});
  };
  // Every message shown on a page, as it appears.
  me.message = (page) => ui(page, '.toast').evaluate((e) => (e.hidden || e.inert ? '' : e.innerText.replace(/\s+/g, ' ')));
  me.clear = async (page, where = page) => {
    await box(where).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await sleep(300);
  };
  me.node = async (name) => Object.values((await me.stored()).tree.nodes).find((n) => n.subject === name);
  me.useButton = async (name = 'Algebra', page = me.main) => (await pane(page, name)).locator('[data-do=use]');
  me.use = async (what, name, page = me.main) => {
    await (await me.useButton(name, page)).click();
    if (what) await ui(page, `.menu:last-child [data-do=${what}]`).click();
  };
  me.frame = async (name = 'Algebra') => {
    const el = await (await pane(me.main, name)).locator('iframe').elementHandle();
    const frame = await el.contentFrame();
    await frame.waitForFunction(() => window.ready);
    await box(frame).waitFor();
    return frame;
  };
  me.label = async (name) => (await me.useButton(name)).innerText();
  me.askAbout = async (text, question, subject) => {
    await me.main.bringToFront();
    await me.main.evaluate(() => window.focus());
    await scrollTo(me.main, 0);
    await select(me.main, text);
    return asks(me.main, me.main, question, { subject });
  };
  me.pop = async (name) => {
    const wait = me.ctx.waitForEvent('page');
    await press(me.main, 'pop', name);
    const win = await wait;
    await win.waitForFunction(() => window.ready, null, { timeout: 25000 });
    await sleep(1000);
    return win;
  };
  // The guide again, with this side chat in its box.
  me.fresh = async (name = 'Algebra') => {
    const { main } = me;
    await main.bringToFront();
    await me.openPage(GUIDE, main);
    await sleep(900);
    if (!(await ui(main, '.panel').isVisible())) await main.locator('body').press('Alt+x');
    await sleep(500);
    if (!(await ui(main, `.pane.on:has(.path b:text-is("${name}"))`).count())) await ui(main, `.tab:has-text("${name}")`).first().click();
    await sleep(700);
    const back = (await pane(main, name)).locator('button:has-text("Show it here")');
    if (await back.isVisible()) await back.click(), await sleep(1500);
  };
  me.set = async (items) => {
    const worker = me.ctx.serviceWorkers()[0] || (await me.ctx.waitForEvent('serviceworker'));
    await worker.evaluate((items) => chrome.storage.local.set(items), items);
  };
  // Chrome stops the service worker when it has been idle; here at once.
  me.stopWorker = async () => {
    const worker = me.ctx.serviceWorkers()[0];
    const page = await me.ctx.newPage();
    await page.goto('chrome-extension://' + new URL(worker.url()).host + '/src/popup.html');
    const cdp = await me.ctx.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await sleep(500);
    await page.close();
    return worker;
  };
  return me;
}

module.exports = { makeTester, sleep, HEAD };
