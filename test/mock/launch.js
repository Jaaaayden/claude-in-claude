// Starts full Chromium with the unpacked extension and the mock site.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');

const EXT = path.join(__dirname, '../..');

// CHROMIUM=<path to chrome> overrides. Branded Chrome does not accept --load-extension.
function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const base = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : path.join(os.homedir(), '.cache/ms-playwright');
  const dirs = fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => b.slice(9) - a.slice(9));
  for (const d of dirs) {
    for (const f of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
      if (fs.existsSync(path.join(base, d, f))) return path.join(base, d, f);
    }
  }
  throw new Error('No Chromium found: set CHROMIUM to its path');
}

async function launch(profile, site, { headless = true, ext = EXT, reducedMotion, fresh = false } = {}) {
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: findChromium(),
    headless,
    viewport: null,
    ...(reducedMotion ? { reducedMotion } : {}),
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--screen-info={1920x1040}',
      // No name resolves, so this browser cannot reach the real claude.ai or anything else. Routed
      // requests never get that far. Needed: a window opened by the extension starts loading before
      // Playwright's routing is attached to it.
      '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  await context.route('**/*', site.handle);
  // Such a window fails its first load. Load it again, now through the mock.
  context.on('page', async (page) => {
    await page.waitForLoadState().catch(() => {});
    if (page.url().startsWith('chrome-error:')) await page.reload().catch(() => {});
  });
  // Size the first window here: Chromium's --window-size would also apply to the ones we open.
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await worker.evaluate(async () => {
    const [win] = await chrome.windows.getAll();
    await chrome.windows.update(win.id, { left: 0, top: 0, width: 1280, height: 860 });
  });
  // The tests know every button. fresh: as a new user has it, with few of them.
  if (!fresh) await worker.evaluate(() => chrome.storage.local.set({ buttons: 'all' }));
  return context;
}

module.exports = { launch };
