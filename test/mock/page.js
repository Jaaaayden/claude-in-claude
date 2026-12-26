// The mock chat page. It copies the traits of claude.ai that matter here: a ProseMirror message box
// where Enter sends, answers written piece by piece with their nodes replaced, only nearby messages
// kept on the page, its own popup on selection, and moving between chats without a page load.
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Schema } from 'prosemirror-model';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';

const flags = window.MOCK; // { noBox, dark, wipeBox, draft }
const $ = (s) => document.querySelector(s);
const list = $('#list');
const inner = $('#rows');
let chat = null;
let editor = null;

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'text*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    text: {},
  },
});
const typed = () => editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n');

function makeBox() {
  if (flags.noBox) return;
  if (editor) editor.destroy();
  $('#box').replaceChildren();
  editor = new EditorView($('#box'), {
    state: EditorState.create({ schema, doc: flags.draft && schema.node('doc', null, [schema.node('paragraph', null, [schema.text(flags.draft)])]), plugins: [keymap({ Enter: () => (send(), true) }), keymap(baseKeymap)] }),
    attributes: { 'data-testid': 'chat-input', role: 'textbox', 'aria-label': 'Write your prompt to Claude', class: 'tiptap ProseMirror' },
  });
}

async function send() {
  const text = typed().trim();
  if (!text) return;
  const id = location.pathname.startsWith('/chat/') ? location.pathname.slice(6) : null;
  const got = await (await fetch('/mock/send', { method: 'POST', body: JSON.stringify({ id, text }) })).json();
  editor.dispatch(editor.state.tr.delete(0, editor.state.doc.content.size));
  if (!id) history.pushState({}, '', '/chat/' + got.id);
  await open(got.id, true);
}

// --- transcript: only rows near the view are on the page ---
let tops = [];
function row(i) {
  const m = chat.messages[i];
  const el = document.createElement('div');
  el.dataset.testid = 'transcript-row';
  el.dataset.index = i;
  el.className = 'row ' + m.role;
  el.innerHTML = m.role === 'user'
    ? '<div class="bubble" data-testid="user-message"></div>'
    : '<div data-testid="assistant-message" class="font-claude-response"><h2 class="sr-only">Claude responded</h2><div class="md"></div></div><div class="tools"><button>Copy</button><button>Retry</button></div>';
  el.querySelector('.bubble, .md').innerHTML = m.html;
  return el;
}
function measure() {
  tops = [0];
  chat.messages.forEach((_, i) => {
    const el = row(i);
    inner.append(el);
    tops.push(tops[i] + el.offsetHeight);
    el.remove();
  });
  inner.style.height = tops.at(-1) + 'px';
}
function draw() {
  if (!chat) return inner.replaceChildren();
  const from = list.scrollTop - 300;
  const to = list.scrollTop + list.clientHeight + 300;
  for (const el of [...inner.children]) if (tops[+el.dataset.index + 1] < from || tops[+el.dataset.index] > to) el.remove();
  chat.messages.forEach((_, i) => {
    if (tops[i + 1] < from || tops[i] > to || inner.querySelector(`[data-index="${i}"]`)) return;
    const el = row(i);
    el.style.transform = `translateY(${tops[i]}px)`;
    inner.append(el);
  });
}
list.addEventListener('scroll', draw);
addEventListener('resize', () => chat && (measure(), inner.replaceChildren(), draw()));

async function open(id, stream) {
  $('#hello').hidden = !!id;
  chat = id ? await (await fetch('/mock/chat/' + id)).json() : null;
  if (chat && chat.error) chat = null;
  document.title = (chat ? chat.title : 'New chat') + ' - Claude';
  $('#title').textContent = chat ? chat.title : '';
  document.body.classList.toggle('empty', !chat);
  inner.replaceChildren();
  if (!chat) return;
  const last = chat.messages.at(-1);
  const full = last.html;
  if (stream) {
    for (let n = 1; n <= 6; n++) {
      const cut = full.lastIndexOf('</p>', (full.length * n) / 6);
      last.html = n === 6 ? full : cut > 0 ? full.slice(0, cut + 4) : '<p>...</p>';
      inner.replaceChildren();
      measure();
      draw();
      list.scrollTop = tops.at(-2) - 80; // the new answer near the top of the view
      await new Promise((r) => setTimeout(r, 90));
    }
  } else {
    measure();
    draw();
    if (!flags.top) list.scrollTop = list.scrollHeight;
  }
  draw();
}

// The page's own selection popup.
addEventListener('mouseup', () => setTimeout(() => {
  const s = getSelection();
  const show = !s.isCollapsed && list.contains(s.anchorNode);
  $('#reply').hidden = !show;
  if (show) {
    const r = s.getRangeAt(0).getBoundingClientRect();
    $('#reply').style.cssText = `left:${r.left}px;top:${r.top - 38}px`;
  }
}));
document.addEventListener('selectionchange', () => getSelection().isCollapsed && ($('#reply').hidden = true));

// The real page has its own shortcuts, and typing anywhere moves to the message box.
window.leaked = [];
addEventListener('keydown', (e) => {
  window.leaked.push(e.key);
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && editor && !editor.hasFocus()) editor.focus();
});

$('#send') && $('#send').addEventListener('click', send);
document.querySelectorAll('nav a').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  history.pushState({}, '', a.getAttribute('href'));
  route();
}));
addEventListener('popstate', () => route());
const route = () => open(location.pathname.startsWith('/chat/') ? location.pathname.slice(6) : null);

// The box appears a little after the page, as on the real site.
setTimeout(makeBox, 200);
if (flags.wipeBox) setTimeout(makeBox, 900);
await route();
window.ready = true;
