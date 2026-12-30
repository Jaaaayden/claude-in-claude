// Serves the mock chat for https://claude.ai/* through Playwright routing, so nothing reaches the
// real site and the manifest's real address match is used. Every message sent is recorded in `sent`.
const fs = require('fs');
const path = require('path');
const { chats, answer } = require('./guide.js');

const modules = path.join(__dirname, '../../node_modules');
const imports = {};
for (const m of ['state', 'view', 'model', 'transform', 'keymap', 'commands'].map((x) => 'prosemirror-' + x).concat('orderedmap', 'w3c-keyname')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(modules, m, 'package.json')));
  imports[m] = '/mock/lib/' + m + '/' + (pkg.module || pkg.main).replace(/^\.\//, '');
}
// A strict policy, as large sites have: our panel must not depend on the page allowing its styles.
const csp = "default-src 'self'; script-src 'self' 'nonce-m'; style-src-elem 'self' 'nonce-m'; style-src-attr 'unsafe-inline'; frame-ancestors 'self'";
const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

// A guess: nobody of us has seen the real one. It has text fields that are not the message box.
const project = (p) => p.gone ? '<div id="project"><h1>Page not found</h1></div>' : `<div id="project"><h1>${p.name}</h1><p>All side questions</p>
<label>Instructions <textarea id="instructions"></textarea></label><div class="files" contenteditable="true">Add text to the files</div>
<ul><li><a href="/chat/aaaa1111-study-guide">Math study guide</a></li><li><a href="/chat/cccc3333-trip-plan">Trip plan</a></li></ul></div>`;

// create: 'form' its field has a name we know, 'odd' it has not. go: 'load' or 'push', how the new project opens.
const maker = (create) => `<div id="project"><h1>Create a project</h1>
<label>What are you working on? ${create === 'odd' ? '<span id="pname" contenteditable="true" class="odd"></span>' : '<input id="pname" name="name" type="text">'}</label>
<label>What do you want to achieve? <textarea id="about"></textarea></label><button id="make">Create project</button></div>`;

const html = (flags) => `<!doctype html><html lang="en"${flags.dark ? ' data-mode="dark"' : ''}><head><meta charset="utf-8"><title>Claude</title>
<link rel="stylesheet" href="/mock/lib/katex/dist/katex.min.css">
<script nonce="m">window.MOCK = ${JSON.stringify(flags)}</script>
<script nonce="m" type="importmap">${JSON.stringify({ imports })}</script>
<style nonce="m">
:root { --bg:#faf9f5; --ink:#1f1e1d; --line:#e3dfd3; --side:#f3f1ea; --field:#fff; }
[data-mode=dark] { --bg:#262624; --ink:#ece9e0; --line:#44423c; --side:#1f1e1c; --field:#30302e; }
* { box-sizing:border-box } [hidden] { display:none !important }
body { margin:0; height:100vh; display:flex; font:16px/1.6 Georgia,serif; background:var(--bg); color:var(--ink); overflow:hidden }
aside { width:230px; background:var(--side); border-right:1px solid var(--line); overflow:hidden; flex:none }
nav { width:230px; padding:14px; font:14px system-ui; display:flex; flex-direction:column; gap:10px }
nav a { color:inherit; text-decoration:none }
#opener { display:none; border:0; background:none; color:inherit; font-size:16px }
@media (max-width:800px) { aside { width:0; border:0 } #opener { display:block } }
#artifact { flex:1; min-width:0; border-left:1px solid var(--line); padding:20px; background:var(--side); font:14px system-ui }
#model { font:13px system-ui; background:none; border:0; color:inherit; opacity:.8; padding:8px } #menu { position:absolute; bottom:70px; right:40px; background:var(--field); border:1px solid var(--line); border-radius:10px; padding:6px; font:13px system-ui; display:grid }
#menu button { border:0; background:none; color:inherit; text-align:left; padding:6px 12px }
.lead { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
main { flex:1; display:flex; flex-direction:column; min-width:0; position:relative }
header { height:48px; display:flex; align-items:center; justify-content:space-between; padding:0 16px; font:600 14px system-ui; flex:none }
#list { flex:1; overflow-y:auto; position:relative } .empty #list { flex:0 }
#rows { position:relative; max-width:720px; margin:0 auto }
.row { position:absolute; left:0; right:0; padding:10px 20px }
.bubble { background:var(--side); border-radius:12px; padding:8px 14px; width:fit-content; max-width:85%; margin-left:auto; white-space:pre-wrap; overflow-wrap:anywhere } .bubble p { margin:0 }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%) }
.tools button { font:12px system-ui; background:none; border:0; color:inherit; opacity:.6 }
table { border-collapse:collapse } td,th { border:1px solid var(--line); padding:4px 12px }
pre { background:var(--side); padding:12px; border-radius:8px; font-size:13px; overflow:auto }
.odd { display:inline-block; min-width:160px; min-height:24px; border:1px solid var(--line) }
#hello { text-align:center; margin:22vh 0 20px } #hello h1 { font-size:28px; font-weight:400; margin:0 }
#corner { position:absolute; top:8px; right:12px } #corner button { width:32px; height:32px; border:0; background:none; color:inherit; font-size:18px }
#snow { position:fixed; inset:0; width:100%; height:100%; pointer-events:none }
#recent { width:calc(100% - 32px); max-width:640px; margin:0 auto 20px; font:14px system-ui } #recent div { display:flex; justify-content:space-between } #recent a { color:inherit } #recent div + div a { width:48%; height:130px; border:1px solid var(--line); border-radius:12px; padding:90px 12px 0; background:var(--side) }
#limit { width:calc(100% - 32px); max-width:720px; margin:0 auto 8px; padding:8px 12px; border:1px solid var(--line); border-radius:10px; font:13px system-ui } .empty main { overflow-y:auto } .empty main > * { flex-shrink:0 }
fieldset { border:1px solid var(--line); background:var(--field); border-radius:16px; width:calc(100% - 32px); max-width:720px; margin:0 auto 16px; padding:12px; min-width:0 }
.ProseMirror { outline:none; min-height:44px; max-height:260px; overflow-y:auto; white-space:pre-wrap; overflow-wrap:anywhere } .ProseMirror p { margin:0; min-height:1.6em }
#tools { display:flex; justify-content:flex-end; align-items:center; gap:8px; min-height:34px }
#send { border:0; border-radius:8px; background:#c6613f; color:#fff; width:34px; height:34px; font-size:18px }
#reply { position:fixed; font:13px system-ui; background:var(--ink); color:var(--bg); border:0; border-radius:8px; padding:6px 12px }
${flags.fixed ? 'body { display:block } #app { position:fixed; inset:0; width:100vw; display:flex } #app > main { flex:1 }' : ''}
</style></head><body class="empty">${flags.fixed ? '<div id="app">' : ''}
<aside><nav aria-label="Sidebar"><b>Claude (mock)</b><a href="/new">New chat</a><a href="/chat/aaaa1111-study-guide">Math study guide</a><a href="/chat/cccc3333-trip-plan">Trip plan</a></nav></aside>
<main><header><button id="opener" data-testid="sidebar-compact-trigger" aria-label="Open sidebar">&#9776;</button><span id="title" data-testid="chat-title-menu"></span><button data-testid="side-panel-toggle" id="pane">Panel</button></header>
<div id="corner" class="home" hidden><button aria-label="Snow">&#10052;</button><button aria-label="Incognito">&#9786;</button></div>
${flags.create ? maker(flags.create) : flags.project && !flags.project.chat ? project(flags.project) : '<div id="hello" class="home" hidden><h1>Hey there, person</h1></div>'}<canvas id="snow" class="home" hidden></canvas>
<div id="list"><div id="rows"></div></div>
<div id="recent" class="home" hidden><div><span>Recent artifacts</span><a href="/new">View all</a></div><div><a href="/new">Japan trip guide</a><a href="/new">Error analysis review</a></div></div>
${flags.notice ? '<div id="limit">You are close to your limit. It resets at 3 pm.</div>' : ''}
${flags.noBox ? '' : `<fieldset${flags.create ? ' hidden' : ''}>` + '<div id="box"></div><div id="tools"><button id="model" data-testid="model-selector-dropdown" aria-haspopup="menu"></button><button id="send" hidden data-testid="chat-input-send" aria-label="Send message">&#8593;</button></div></fieldset><div id="menu" role="menu" hidden></div>'}
<button id="reply" hidden>Reply</button></main><section id="artifact" hidden>An artifact opens here, in claude.ai's own panel.</section>${flags.fixed ? '</div>' : ''}
<script type="module" src="/mock/page.js"></script></body></html>`;

function makeSite() {
  // projects: id -> { name, noBox, gone, inside }. inside: its chats keep the project in their address.
  const site = { sent: [], models: [], requests: [], flags: {}, projects: {}, inProject: {}, chats: structuredClone(chats), made: [] };
  let n = 0;
  const json = (route, body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });

  site.handle = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    site.requests.push(req.method() + ' ' + url.pathname);
    if (url.hostname !== 'claude.ai') return route.abort();
    if (url.pathname === '/mock/send') {
      const { id, text, model, project } = JSON.parse(req.postData());
      site.sent.push(text);
      site.models.push(model);
      const key = id || 'bbbb000' + ++n + '-side-question';
      if (!id && project) site.inProject[key] = project;
      const chat = (site.chats[key] = site.chats[key] || { title: text.slice(0, 40).split('\n')[0], messages: [] });
      const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      chat.messages.push({ role: 'user', html: '<p>' + safe + '</p>' }, { role: 'assistant', html: answer(text) });
      return json(route, { id: key });
    }
    if (url.pathname === '/mock/project') {
      const id = '0190aaaa-bbbb-7ccc-8ddd-00000000000' + (site.made.length + 1);
      site.made.push(JSON.parse(req.postData()).name);
      site.projects[id] = { name: site.made.at(-1), ...site.flags.next };
      return json(route, { id });
    }
    if (url.pathname.startsWith('/mock/chat/')) return json(route, site.chats[url.pathname.slice(11)] || { error: true });
    if (url.pathname === '/mock/page.js') return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'page.js')) });
    if (url.pathname.startsWith('/mock/lib/')) {
      const file = path.join(modules, url.pathname.slice(10));
      return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
    }
    const at = /^\/project\/([\w-]+)/.exec(url.pathname);
    const own = at && { id: at[1], chat: url.pathname.includes('/chat/'), ...(site.projects[at[1]] || { gone: true }) };
    const flags = own ? { ...site.flags, create: null, project: own, noBox: site.flags.noBox || !!own.noBox || !!own.gone } : url.pathname === '/projects/create' ? { ...site.flags, create: site.flags.create || 'form' } : { ...site.flags, create: null };
    if (req.resourceType() !== 'document') return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': site.flags.deny ? csp.replace("ancestors 'self'", "ancestors 'none'") : csp }, body: html(flags) });
  };
  return site;
}

module.exports = { makeSite };
