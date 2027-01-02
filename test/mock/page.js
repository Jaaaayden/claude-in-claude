// The mock chat page. It copies the traits of claude.ai that matter here: a ProseMirror message box
// where Enter sends, answers written piece by piece with their nodes replaced, only nearby messages
// kept on the page, its own popup on selection, moving between chats without a page load, unsent text
// that comes back later, a model picker, a panel of its own for artifacts, and a hidden first line in
// every answer. It can be framed by its own site only.
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Schema } from 'prosemirror-model';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';

const flags = window.MOCK; // { wait, card, floats, noBox, dark, wipeBox, draft, slow, deny, project }
const idNow = () => (location.pathname.match(/\/chat\/([\w-]+)/) || [])[1] || null; // also /project/<id>/chat/<id>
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

// Unsent text is stored a moment after typing, per chat, and shared by every tab and frame.
const draftKey = () => 'draft:' + location.pathname;
let keep = 0;
function edited() {
  $('#send').hidden = !typed().trim();
  clearTimeout(keep);
  const key = draftKey();
  keep = setTimeout(() => (typed().trim() ? localStorage.setItem(key, typed()) : localStorage.removeItem(key)), 300);
}

const models = ['Opus 5.6 High', 'Haiku 4.5'];
function pickModel(name) {
  $('#model').textContent = name.replace(' High', '');
  $('#model').setAttribute('aria-label', 'Model: ' + name);
  $('#menu').hidden = true;
}
if ($('#model')) {
  for (const m of models) {
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitemradio');
    b.textContent = m;
    b.addEventListener('click', () => pickModel(m));
    $('#menu').append(b);
  }
  $('#model').addEventListener('click', () => ($('#menu').hidden = !$('#menu').hidden));
  pickModel(models[0]);
}
$('#pane').addEventListener('click', () => ($('#artifact').hidden = !$('#artifact').hidden));

function makeBox() {
  if (flags.noBox) return;
  if (editor) editor.destroy();
  $('#box').replaceChildren();
  const text = flags.draft || localStorage.getItem(draftKey());
  editor = new EditorView($('#box'), {
    state: EditorState.create({ schema, doc: text ? schema.node('doc', null, text.split('\n').map((l) => schema.node('paragraph', null, l ? [schema.text(l)] : []))) : undefined, plugins: [keymap({ Enter: () => (send(), true) }), keymap(baseKeymap)] }),
    dispatchTransaction(tr) {
      editor.updateState(editor.state.apply(tr));
      if (tr.docChanged) edited();
    },
    attributes: { 'data-testid': 'chat-input', role: 'textbox', 'aria-label': 'Write your prompt to Claude', class: 'tiptap ProseMirror' },
  });
  $('#send').hidden = !typed().trim();
  editor.focus(); // the real page takes the focus too
}

async function send() {
  const text = typed().trim();
  if (!text) return;
  const id = idNow();
  // A new chat takes a while to be made. The text stays in the box, and now and then a card stands above it.
  if (!id && flags.wait) {
    $('#send').setAttribute('aria-busy', 'true');
    const card = document.createElement('div');
    if (flags.card) {
      card.id = 'card';
      card.innerHTML = '<span>Loading\u2026</span><button aria-label="Working">\u25cc</button>';
      document.querySelector('fieldset').before(card);
      if (flags.card !== true) setTimeout(() => (card.firstChild.textContent = flags.card), flags.wait / 2);
    }
    await new Promise((r) => setTimeout(r, flags.wait));
    card.remove();
    if (flags.fails) return $('#send').removeAttribute('aria-busy');
  }
  const got = await (await fetch('/mock/send', { method: 'POST', body: JSON.stringify({ id, text, project: flags.project && flags.project.id, model: $('#model').getAttribute('aria-label').slice(7) }) })).json();
  editor.dispatch(editor.state.tr.delete(0, editor.state.doc.content.size));
  clearTimeout(keep);
  localStorage.removeItem(draftKey());
  if (!id) history.pushState({}, '', (flags.project && flags.project.inside ? location.pathname : '') + '/chat/' + got.id);
  if ($('#project')) $('#project').hidden = true;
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
    : '<div data-testid="assistant-message" class="font-claude-response"><h2 class="lead"></h2><div class="md"></div></div><div class="tools"><button>Copy</button><button>Retry</button></div>';
  el.querySelector('.bubble, .md').innerHTML = m.html;
  if (m.foot) el.firstElementChild.insertAdjacentHTML('beforeend', m.foot);
  if (m.role !== 'user') {
    el.querySelector('.lead').textContent = 'Claude responded: ' + el.querySelector('.md').textContent.slice(0, 60);
    el.firstElementChild.dataset.isStreaming = String(!!m.writing);
  }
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
  document.querySelectorAll('.home').forEach((el) => (el.hidden = !!id));
  $('header').hidden = !id;
  chat = id ? await (await fetch('/mock/chat/' + id)).json() : null;
  if (chat && chat.error) chat = null;
  document.title = (chat ? chat.title : flags.project ? flags.project.name : 'New chat') + ' - Claude';
  $('#title').textContent = chat ? chat.title : '';
  document.body.classList.toggle('empty', !chat);
  inner.replaceChildren();
  if (!chat) return;
  const last = chat.messages.at(-1);
  const full = last.html;
  if (stream) {
    for (let n = 1; n <= 6; n++) {
      last.writing = n < 6;
      const cut = full.lastIndexOf('</p>', (full.length * n) / 6);
      last.html = n === 6 ? full : cut > 0 ? full.slice(0, cut + 4) : '<p>...</p>';
      inner.replaceChildren();
      measure();
      draw();
      list.scrollTop = tops.at(-2) - 80; // the new answer near the top of the view
      await new Promise((r) => setTimeout(r, flags.slow || 90));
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
  const show = !flags.noBar && !s.isCollapsed && list.contains(s.anchorNode);
  $('#reply').hidden = !show;
  if (flags.floats) $('#reply').innerHTML = '<span>Reply</span> &nbsp; | &nbsp; <span>Read aloud</span>';
  if (show) {
    const r = s.getRangeAt(0).getBoundingClientRect();
    $('#reply').style.cssText = `left:${r.left}px;top:${r.top - 38}px`;
  }
}));
// The arrow that scrolls to the end, over the text.
if (flags.floats) list.addEventListener('scroll', () => ($('#down').hidden = list.scrollTop > list.scrollHeight - list.clientHeight - 40));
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
const route = () => (editor && makeBox(), open(idNow()));

// The box appears a little after the page, as on the real site.
setTimeout(makeBox, (flags.project && flags.project.late) || 200);
// A deleted project: the page moves on to the list of projects.
if (flags.project && flags.project.gone) setTimeout(() => history.replaceState({}, '', '/projects'), 300);
if (flags.wipeBox) setTimeout(makeBox, 900);
await route();
const pen = $('#snow').getContext('2d');
pen.fillStyle = '#999';
for (let i = 0; i < 40; i++) pen.fillRect((i * 37) % 300, (i * 53) % 150, 1, 1);
window.ready = true;
