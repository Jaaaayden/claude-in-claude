// The promise: this extension never sends a message and never talks to claude.ai's servers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../..');
const files = ['src', 'src/lib'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.js')).map((f) => path.join(root, d, f)));

test('no code that could send, fetch, or read cookies', () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /\.cookie/, /chrome\.cookies/, /\.click\s*\(/, /\.submit\s*\(/, /requestSubmit/, /dispatchEvent/, /KeyboardEvent/, /insertParagraph/, /setInterval/, /localStorage/, /sessionStorage/, /indexedDB/i, /declarativeNetRequest/, /webRequest/, /postMessage/];
  for (const f of files) {
    const code = fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const b of banned) assert.ok(!b.test(code), path.basename(f) + ' contains ' + b);
  }
});

test('the manifest asks for storage only, on claude.ai only', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
  assert.deepEqual(m.permissions, ['storage']);
  assert.equal(m.host_permissions, undefined);
  assert.equal(m.optional_permissions, undefined);
  assert.equal(m.web_accessible_resources, undefined);
  assert.deepEqual(m.content_scripts.map((c) => c.matches), [['https://claude.ai/*']]);
  for (const f of [...m.content_scripts[0].js, ...m.content_scripts[0].css, m.background.service_worker]) assert.ok(fs.existsSync(path.join(root, f)), f);
});
