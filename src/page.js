// Reads claude.ai's page, and fills its message box. Nothing here presses Send, and no key event is
// ever sent to the page: the person presses Send.
// Runs in the claude.ai page itself and in each claude.ai page inside our panel.
(function () {
  const RH = globalThis.RH;
  if (!RH.ROLE) return;
  const S = RH.SELECTORS;
  const HOST = RH.HOST;

  const ours = (el) => el.localName === HOST;
  const shown = (el) => el.getClientRects().length > 0;

  function tryAll(css) {
    try {
      return [...document.querySelectorAll(css)].filter((el) => !ours(el));
    } catch {
      return []; // a typo in selectors.js must not take the rest down
    }
  }
  function matches(name) {
    for (const css of S[name].css) {
      const hits = tryAll(css);
      if (hits.length) return hits;
    }
    return [];
  }

  const onProjectPage = () => RH.onProject(location.href, RH.projectId(location.href));
  // The list of projects and the page for a new one have text fields, but no message box.
  const amongProjects = () => /^\/projects(\/|$)/.test(location.pathname);
  const messageBox = () => (amongProjects() ? null : matches(onProjectPage() ? 'projectBox' : 'messageBox').filter(shown).pop() || null);

  // The message box with everything around it that belongs to it: model picker, Send.
  function composer() {
    const box = messageBox();
    if (!box) return null;
    const frame = box.closest(S.composer.css.join(','));
    if (frame) return frame;
    const picker = matches('modelPicker').find(shown);
    let el = box;
    while (picker && !el.contains(picker) && el.parentElement && el.parentElement !== document.body) el = el.parentElement;
    return el;
  }

  // The message box with its frame and Send button, as one rectangle: our panel stays off it.
  function boxArea() {
    const box = messageBox();
    if (!box) return null;
    const parts = [box, box.closest(S.composer.css.join(',')), ...matches('sendButton').filter(shown)].filter(Boolean);
    const r = parts.map((el) => el.getBoundingClientRect());
    return {
      top: Math.min(...r.map((x) => x.top)),
      bottom: Math.max(...r.map((x) => x.bottom)),
      left: Math.min(...r.map((x) => x.left)),
      right: Math.max(...r.map((x) => x.right)),
    };
  }

  // Dark when the page behind the text is dark, whatever the page calls its themes.
  function isDark() {
    for (const el of [document.body, document.documentElement]) {
      const c = el && getComputedStyle(el).backgroundColor.match(/^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?/);
      if (c && c[4] !== '0') return 0.299 * c[1] + 0.587 * c[2] + 0.114 * c[3] < 128;
    }
    return matches('darkMode').length > 0 || matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // 'Opus 5.6 High', model and effort as the picker names them, or null.
  function modelName() {
    const el = matches('modelPicker').find(shown);
    const label = el && /^Model:\s*(.+)/i.exec(el.getAttribute('aria-label') || '');
    const name = el && (label ? label[1] : el.innerText || '').replace(/\s+/g, ' ').trim();
    return name && name.length <= 60 ? name : null;
  }
  const answering = () => matches('answering').length > 0;
  const textIn = (el, role) => RH.toText(el, hiddenLead(el), role === 'user');
  const lastAnswer = () => {
    const last = messages().filter((m) => m.role === 'assistant').pop();
    return last ? textIn(last.el) : '';
  };

  const lastAsked = () => {
    const last = messages().filter((m) => m.role === 'user').pop();
    return last ? textIn(last.el, 'user') : '';
  };

  const column = () => matches('column')[0] || null;

  // Our rules for the page itself: a stylesheet object, so no element is added and none is marked.
  let sheet = null;
  function style(css) {
    if (!sheet) sheet = new CSSStyleSheet();
    if (style.css !== css) sheet.replaceSync((style.css = css));
    if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
  style.css = null;

  // Frees `px` on the right of the page for our panel; 0 gives it back. A margin does it for most
  // layouts. What is sized by the window itself and still reaches under the panel is held back by name.
  let held = [];
  function giveRoom(px) {
    for (const el of held) el.style.removeProperty('max-width');
    held = [];
    style(px ? `body { margin-right: ${px}px !important; width: auto !important; min-width: 0 !important; max-width: calc(100vw - ${px}px) !important; }
body > * { max-width: 100% !important; }` : '');
    const inside = px && (messageBox() || column());
    if (!inside) return;
    const chain = [];
    for (let el = inside.parentElement; el && el !== document.body; el = el.parentElement) chain.unshift(el);
    for (const el of chain) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.right <= innerWidth - px + 1) continue;
      el.style.setProperty('max-width', Math.max(0, innerWidth - px - r.left) + 'px', 'important');
      held.push(el);
    }
  }

  const rawTitle = () => document.title;
  const chatTitle = () => document.title.replace(RH.TITLE_SUFFIX, '').trim() || 'Chat';

  // --- the page's own list of chats -------------------------------------------------------------
  // A side chat gets a line there that says whose it is, small and faint: "↳ Math study guide". Display only:
  // an attribute and a style, so the name and the page's own nodes stay as they are. Where a second line has
  // no room, just the arrow stands before the name.
  const TAG = 'data-rh-of';
  const TAGS = `[${TAG}] { line-height: 1.25 !important; }
[${TAG}]::after { content: "\\21b3\\00a0" attr(${TAG}); display: block; font-size: 10px; line-height: 12px; font-weight: 400; opacity: .5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
[${TAG}][data-rh-way="in"]::after { content: none; }
[${TAG}][data-rh-way="in"]::before { content: "\\21b3\\00a0"; opacity: .5; }`;
  let tags = null;
  const tagged = new Set();
  // The element that holds the name in that link, or beside it when the link itself is empty.
  function nameIn(link) {
    for (let el = link, i = 0; el && i < 3; el = el.parentElement, i++) {
      if (i && el.querySelectorAll(S.listLink.css[0]).length > 1) return null;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.nodeValue.trim().length > 1 && !(i && n.parentElement.closest('button')) ? 1 : 3));
      const text = walk.nextNode();
      if (text) return text.parentElement;
    }
    return null;
  }
  // lineFor(id of a chat): its line, or null.
  function tagList(lineFor) {
    const want = new Map();
    const inText = matches('assistantMessage').concat(matches('userMessage'));
    for (const link of matches('listLink')) {
      const line = lineFor(RH.chatId(RH.chatKey(link.href, RH.CHAT_PATH)));
      if (!line || inText.some((m) => m.contains(link))) continue;
      const el = nameIn(link);
      if (el && !/^\s*Subchat of /.test(el.textContent)) want.set(el, { line, link });
    }
    for (const el of tagged) {
      if (want.has(el) && el.isConnected) continue;
      el.removeAttribute(TAG);
      el.removeAttribute('data-rh-way');
      tagged.delete(el);
    }
    if (!want.size) return;
    if (!tags) (tags = new CSSStyleSheet()).replaceSync(TAGS);
    if (!document.adoptedStyleSheets.includes(tags)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, tags];
    for (const [el, { line, link }] of want) {
      if (el.getAttribute(TAG) === line) continue;
      el.setAttribute(TAG, line);
      tagged.add(el);
      if (!shown(el)) continue;
      const row = (link.contains(el) ? link : el.parentElement).getBoundingClientRect();
      const cut = /flex|grid/.test(getComputedStyle(el).display) || el.scrollHeight > el.clientHeight + 1 || el.getBoundingClientRect().bottom > row.bottom + 1;
      if (cut) el.setAttribute('data-rh-way', 'in');
    }
  }

  // --- messages and passages --------------------------------------------------------------------

  // [{ el, role }] in page order. role 'page' is the fallback, and covers text outside messages.
  function messages() {
    const list = [];
    for (const [name, role] of [['assistantMessage', 'assistant'], ['userMessage', 'user']]) {
      const hits = matches(name);
      hits.filter((el) => !hits.some((o) => o !== el && o.contains(el))).forEach((el) => list.push({ el, role }));
    }
    return list.sort((a, b) => (a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1));
  }
  // The "Claude responded: ..." line that only screen readers get, or null. An answer that really
  // starts with those words is drawn at full size, and stays.
  function hiddenLead(el) {
    if (!RH.HIDDEN_LEAD.test(el.textContent)) return null;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, (n) => (n.nodeValue.trim() ? 1 : 3));
    for (let e = walk.nextNode()?.parentElement; e && e !== el; e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2 || getComputedStyle(e).display === 'none') return e;
    }
    return null;
  }
  const wholePage = () => ({ el: document.querySelector('main') || document.body, role: 'page' });

  function rangeOf(flat, from, to) {
    const first = flat.segs.find((s) => s.to > from);
    const last = [...flat.segs].reverse().find((s) => s.from < to);
    const range = document.createRange();
    if (first.atomic) range.setStartBefore(first.node);
    else range.setStart(first.node, first.offs[Math.max(0, from - first.from)]);
    if (last.atomic) range.setEndAfter(last.node);
    else range.setEnd(last.node, last.offs[Math.min(last.offs.length, to - last.from) - 1] + 1);
    return range;
  }

  // The part of flat.text that a page range covers. A formula counts whole if any of it is selected.
  function spanOf(flat, range) {
    let from = -1;
    let to = -1;
    for (const s of flat.segs) {
      if (!range.intersectsNode(s.node)) continue;
      let a = s.from;
      let b = s.to;
      if (!s.atomic) {
        const lo = s.node === range.startContainer ? range.startOffset : 0;
        const hi = s.node === range.endContainer ? range.endOffset : Infinity;
        const i = s.offs.findIndex((o) => o >= lo);
        const j = s.offs.findLastIndex((o) => o < hi);
        if (i === -1 || j < i) continue;
        a = s.from + i;
        b = s.from + j + 1;
      }
      if (from === -1) from = a;
      to = b;
    }
    return from === -1 ? null : { from, to };
  }

  function textOf(range, role) {
    const at = range.commonAncestorContainer;
    const el = at.nodeType === 1 ? at : at.parentElement;
    const pre = el.closest('pre');
    if (pre) {
      const lang = ((pre.querySelector('code') || pre).className.match(/language-([\w+#-]+)/) || [])[1];
      return RH.fenceCode(range.toString(), lang);
    }
    return RH.toText(range.cloneContents(), null, role === 'user') || range.toString().trim(); // only a source, say
  }

  // Everything kept about a passage: how to find it again, its text, and the text around it.
  function describe(msg, flat, span) {
    const anchor = RH.makeAnchor(flat.text, span.from, span.to);
    if (!anchor) return null;
    const sec = RH.sectionAt(flat, flat.text.indexOf(anchor.quote, span.from));
    const section = sec.to > sec.from ? textOf(rangeOf(flat, sec.from, sec.to), msg.role) : '';
    return {
      anchor,
      role: msg.role,
      text: textOf(rangeOf(flat, span.from, span.to), msg.role),
      path: sec.path,
      section,
      answer: msg.role === 'page' ? section : textIn(msg.el, msg.role),
      scroll: scrollShare(msg.el),
    };
  }

  function partOf(msg, range) {
    const flat = RH.flatten(msg.el, hiddenLead(msg.el));
    const span = spanOf(flat, range);
    return span ? textOf(rangeOf(flat, span.from, span.to), msg.role) : '';
  }
  // The selected passage, or { error }. all: the whole selection, also when it runs over several messages.
  function selected() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return { error: 'Select some text first, e.g. one line of a proof' };
    const range = sel.getRangeAt(0);
    const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (start.closest('[contenteditable="true"], textarea')) return { error: 'Select text in a message, not in the message box' };
    // Use the first message the selection touches. Dragging from the margin can start outside it.
    const all = messages();
    const touched = all.filter((m) => range.intersectsNode(m.el));
    for (const msg of touched.length ? touched : [wholePage()]) {
      const flat = RH.flatten(msg.el, hiddenLead(msg.el));
      const span = spanOf(flat, range);
      const passage = span && describe(msg, flat, span);
      if (passage) return { passage, cut: touched.length > 1, all: touched.length > 1 ? touched.map((m) => partOf(m, range)).filter(Boolean).join('\n\n') : passage.text };
    }
    return { error: 'No readable text in that selection' };
  }

  // Finds passages in what the page shows now. Returns one result per passage, in order.
  function locate(passages) {
    const all = messages();
    const cache = new Map();
    const flatOf = (m) => cache.get(m.el) || cache.set(m.el, RH.flatten(m.el, hiddenLead(m.el))).get(m.el);
    return passages.map((p) => {
      let pool = all.filter((m) => m.role === p.role);
      if (!pool.length) pool = p.role === 'page' || !all.length ? [wholePage()] : [];
      const flats = pool.map(flatOf);
      const hit = RH.findAnchor(flats.map((f) => f.text), p.anchor);
      if (hit.status !== 'found') return hit;
      const flat = flats[hit.index];
      return { ...hit, msg: pool[hit.index], flat, range: rangeOf(flat, hit.from, hit.to) };
    });
  }

  // Section and answer again, in case the answer was still being written when the passage was added.
  function refreshed(p) {
    const [hit] = locate([p]);
    return hit.status === 'found' ? describe(hit.msg, hit.flat, hit) || p : p;
  }

  // What goes along with a passage, on the page: things that have a rectangle. mode: see seed.js.
  function regions(passages, mode) {
    if (mode === 'chat') return messages().map((m) => m.el);
    const out = new Set();
    for (const hit of locate(passages)) {
      if (hit.status !== 'found') continue;
      if (mode === 'answer' && hit.msg.role !== 'page') out.add(hit.msg.el);
      else if (mode === 'passages') out.add(hit.range);
      else {
        const sec = RH.sectionAt(hit.flat, hit.from);
        if (sec.to > sec.from) out.add(rangeOf(hit.flat, sec.from, sec.to));
      }
    }
    return [...out];
  }

  // --- the whole chat ---------------------------------------------------------------------------
  // Long chats keep only nearby messages on the page, so what was seen of this chat is put together here.
  // known: [{ role, text, id }] in order. top, end: is its first, its last message in there? Only at that
  // end of the page can one tell: a short first message is quickly gone.
  let known = { key: null, list: [], top: false, end: false };
  let size = 0; // characters of the whole chat, guessed from its height when not all of it was seen
  const texts = new WeakMap(); // message -> [length of its raw text, its text]
  function note() {
    const key = RH.chatKey(location.href, RH.CHAT_PATH);
    if (known.key && key !== known.key) known = { key, list: [], top: false, end: false };
    known.key = key;
    const now = messages();
    if (!now.length) return known;
    const s = scrollerOf(now[0].el);
    const view = s === document.scrollingElement ? 0 : s.getBoundingClientRect().top;
    const draws = !document.hidden; // else it may have scrolled without drawing what is there
    const top = draws && now[0].el.getBoundingClientRect().top - view + s.scrollTop < 260 && s.scrollTop < 2;
    const end = draws && s.scrollHeight - (now[now.length - 1].el.getBoundingClientRect().bottom - view + s.scrollTop) < s.clientHeight && s.scrollTop + s.clientHeight > s.scrollHeight - 2;
    const list = now.map(({ el, role }) => {
      const n = el.textContent.length;
      const old = texts.get(el);
      const text = old && old[0] === n ? old[1] : textIn(el, role);
      texts.set(el, [n, text]);
      return { role, text, id: role + text.slice(0, 80) };
    }).filter((m) => m.text);
    if (!list.length) return known;
    const high = now[now.length - 1].el.getBoundingClientRect().bottom - now[0].el.getBoundingClientRect().top;
    size = (list.reduce((n, m) => n + m.text.length, 0) / Math.max(1, high)) * s.scrollHeight;
    // Lay it over what is known where most messages agree.
    let best = { n: 0, at: 0 };
    for (let at = 1 - list.length; at < known.list.length; at++) {
      const n = list.filter((m, i) => known.list[at + i]?.id === m.id).length;
      if (n > best.n) best = { n, at };
    }
    if (!best.n) known = { key, list, top, end };
    else {
      // What stood before the first message or after the last one was edited away.
      const { at } = best;
      const before = top ? [] : known.list.slice(0, Math.max(0, at));
      const after = end ? [] : known.list.slice(at + list.length);
      known = { key, list: [...before, ...list, ...after], top: top || (at >= 0 && known.top), end: end || (at + list.length <= known.list.length && known.end) };
    }
    return known;
  }
  // size: how many characters it has in all, as a guess unless `all`.
  function chatSoFar() {
    note();
    const seen = known.list.reduce((n, m) => n + m.text.length, 0);
    const all = known.top && known.end;
    return { list: known.list, all, size: all ? seen : Math.max(seen, Math.round(size)) };
  }

  // Scrolls through the chat once to read all of it, and back. The person's own scrolling stops it.
  async function readChat() {
    const mine = ++search;
    const first = messages()[0];
    if (!first || chatSoFar().all) return chatSoFar();
    const s = scrollerOf(first.el);
    const home = s.scrollTop;
    const step = Math.max(150, s.clientHeight * 0.7);
    for (let top = 0, n = 0; n < 500 && mine === search; top += step, n++) {
      s.scrollTop = top;
      await sleep(70);
      if (chatSoFar().all || top >= s.scrollHeight - s.clientHeight) break;
    }
    if (mine === search) s.scrollTop = home;
    return chatSoFar();
  }

  // Resolves with true once the page has drawn itself again. A window that is minimized or covered does not
  // draw: then false, after a second.
  const drawn = () => new Promise((done) => {
    const id = setTimeout(done, 1000, false);
    requestAnimationFrame(() => requestAnimationFrame(() => (clearTimeout(id), done(true))));
  });

  // The newest answer, and what was asked for it. In a long chat that is scrolled up they are not on the page:
  // then it goes to the end for a moment, and back. unseen: the page could not draw them, so the newest one
  // is not known.
  async function latest() {
    const first = messages()[0];
    if (!first) return { answer: '', asked: '' };
    search++; // no jump at the same time
    const s = scrollerOf(first.el);
    const home = s.scrollTop;
    const low = () => s.scrollHeight - s.clientHeight;
    const away = low() - home > 2;
    let unseen = false;
    for (let i = 0; away && !unseen && i < 15 && (i < 2 || low() - s.scrollTop > 2); i++) {
      s.scrollTop = low();
      await sleep(80);
      unseen = !(await drawn());
    }
    const list = messages();
    const last = list[list.length - 1];
    if (!away && document.hidden) {
      const top = s === document.scrollingElement ? 0 : s.getBoundingClientRect().top;
      unseen = s.scrollHeight - (last.el.getBoundingClientRect().bottom - top + s.scrollTop) > 240;
    }
    const out = unseen ? { answer: '', asked: '', unseen } : { answer: lastAnswer(), asked: lastAsked() };
    if (away) s.scrollTop = home;
    return out;
  }

  // Where the letters of a range are. The range itself also counts whole cells and blocks, which reach further
  // than their text. area: only what is in view there.
  function textRects(range, area = { top: 0, bottom: innerHeight }) {
    const top = range.commonAncestorContainer;
    const out = [];
    const add = (node, from, to) => {
      if (to <= from || !node.nodeValue.slice(from, to).trim()) return;
      const part = document.createRange();
      part.setStart(node, from);
      part.setEnd(node, to);
      for (const r of part.getClientRects()) if (r.width > 1 && r.height > 1 && r.bottom > area.top && r.top < area.bottom) out.push(r);
    };
    const each = (n) => add(n, n === range.startContainer ? range.startOffset : 0, n === range.endContainer ? range.endOffset : n.nodeValue.length);
    if (top.nodeType === 3) each(top);
    else {
      const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT, (n) => (range.intersectsNode(n) ? 1 : 2));
      while (walk.nextNode()) each(walk.currentNode);
    }
    return out;
  }

  function paint(name, ranges) {
    if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }

  // --- jumping ----------------------------------------------------------------------------------

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function scrollerOf(el) {
    for (let e = el && el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll|overlay/.test(getComputedStyle(e).overflowY)) return e;
    }
    return document.scrollingElement;
  }
  function scrollShare(el) {
    const s = scrollerOf(el);
    return s.scrollHeight > s.clientHeight ? s.scrollTop / (s.scrollHeight - s.clientHeight) : 0;
  }

  async function reveal(range) {
    const el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const s = scrollerOf(el);
    const box = s === document.scrollingElement ? { top: 0 } : s.getBoundingClientRect();
    const away = range.getBoundingClientRect().top - box.top - s.clientHeight * 0.3;
    // A short way glides, so the eye can follow. A long way jumps.
    if (RH.motion.on() && Math.abs(away) > 4 && Math.abs(away) < s.clientHeight * 2) {
      s.scrollTo({ top: s.scrollTop + away, behavior: 'smooth' });
      for (let i = 0, was = -1; i < 14 && was !== s.scrollTop; i++) {
        was = s.scrollTop;
        await sleep(60);
      }
    }
    for (let i = 0; i < 3; i++) {
      const r = range.getBoundingClientRect();
      const top = s === document.scrollingElement ? 0 : s.getBoundingClientRect().top;
      const off = r.top - top - s.clientHeight * 0.3;
      if (Math.abs(off) < 4) break;
      s.scrollTop += off;
      await sleep(60); // long chats correct their row heights after a scroll
      if (!range.startContainer.isConnected) break;
    }
  }

  // The part of the page where messages show: below its header, above the message box.
  function viewArea() {
    const first = messages()[0];
    const s = scrollerOf(first ? first.el : column() || document.body);
    const r = s === document.scrollingElement ? { top: 0, bottom: innerHeight, left: 0, right: column()?.getBoundingClientRect().right || innerWidth } : s.getBoundingClientRect();
    const box = boxArea();
    const low = box && box.top > r.top + 80 ? Math.min(r.bottom, box.top) : r.bottom;
    return { top: Math.max(0, r.top), bottom: Math.min(innerHeight, low), left: r.left, right: Math.min(innerWidth, r.right) };
  }

  let search = 0;
  addEventListener('wheel', () => search++, { capture: true, passive: true });

  // Scrolls to a passage. Long chats keep only nearby messages on the page, so when it is not there,
  // look through the chat from where it was picked. Returns 'found', 'ambiguous', 'missing' or 'stopped'.
  async function goTo(passage) {
    const mine = ++search;
    const now = () => locate([passage])[0];
    const land = async (hit) => {
      await reveal(hit.range);
      const again = now(); // scrolling may have redrawn the message
      if (again.status === 'found') await reveal(again.range);
      return again.status;
    };
    let hit = now();
    if (hit.status === 'found' && hit.score >= 0.9) return land(hit);

    const first = messages()[0];
    const s = scrollerOf(first ? first.el : document.querySelector('main') || document.body);
    const home = s.scrollTop;
    let best = hit.status === 'found' ? { score: hit.score, top: home } : null;
    let ambiguous = hit.status === 'ambiguous';
    const look = async (top) => {
      s.scrollTop = top;
      await sleep(90);
      const h = now();
      if (h.status === 'ambiguous') ambiguous = true;
      if (h.status === 'found' && (!best || h.score > best.score)) best = { score: h.score, top: s.scrollTop };
      return best && best.score >= 0.9;
    };
    const range = () => s.scrollHeight - s.clientHeight;
    const step = Math.max(200, s.clientHeight * 0.8);
    let done = await look((passage.scroll || 0) * range());
    // Top to bottom. Older messages may load on reaching the top, so the height is read each time.
    for (let top = 0, n = 0; !done && n < 400; top += step, n++) {
      if (mine !== search) return 'stopped';
      done = await look(top);
      if (top >= range()) break;
    }
    if (best) {
      s.scrollTop = best.top;
      await sleep(120);
      hit = now();
      if (hit.status === 'found') return land(hit);
    }
    s.scrollTop = home;
    return ambiguous ? 'ambiguous' : 'missing';
  }

  // --- filling the message box ------------------------------------------------------------------

  const { letters } = RH;
  const boxText = (box) => (box.localName === 'textarea' ? box.value : box.innerText) || '';

  async function waitFor(get, ms) {
    for (const end = Date.now() + ms; ; await sleep(150)) {
      const hit = get();
      if (hit || Date.now() > end) return hit;
    }
  }

  function put(box, text) {
    // The editor treats a change made only of line breaks as the Enter key, which would send.
    if (!/\S/.test(text)) return;
    byUs(() => box.focus());
    if (box.localName === 'textarea') {
      box.setSelectionRange(box.value.length, box.value.length);
    } else {
      getSelection().selectAllChildren(box);
      getSelection().collapseToEnd();
    }
    // One call for the whole text: it stays editable text, where a paste may become an attachment.
    byUs(() => document.execCommand('insertText', false, text));
  }

  // When the person last changed something in the message box: by keys, paste, drop or dictation.
  let typedAt = 0;
  let mine_ = false; // the change is one of ours
  function byUs(change) {
    mine_ = true;
    try {
      change();
    } finally {
      mine_ = false;
    }
  }
  addEventListener('beforeinput', (e) => {
    if (e.isTrusted && !mine_ && messageBox()?.contains(e.target)) typedAt = Date.now();
  }, true);

  // The person has opened a field that holds the name of a chat, as Rename does: nameFor(name, field) may give a
  // better one. It takes the old one's place, for the person to keep, change or undo. How the page builds that
  // field does not matter. Each field once.
  function onRename(nameFor) {
    const seen = new WeakSet();
    addEventListener('focusin', (e) => {
      const el = e.composedPath()[0];
      const plain = el.matches?.('input:not([type]), input[type="text"], textarea');
      if (ours(el) || seen.has(el) || (!plain && !el.isContentEditable) || el.closest('[role="search"], [role="combobox"], [role="searchbox"]') || messageBox()?.contains(el)) return;
      setTimeout(() => { // its text may come a moment after the focus
        if (document.activeElement !== el || !el.isConnected || seen.has(el)) return;
        const name = nameFor((plain ? el.value : el.textContent).trim(), el);
        if (!name) return;
        seen.add(el);
        byUs(() => {
          if (plain) el.select();
          else getSelection().selectAllChildren(el);
          document.execCommand('insertText', false, name);
        });
      }, 60);
    }, true);
  }

  // A long text leaves the box scrolled to its end. Show the question instead.
  function toTop(box) {
    for (let el = box, i = 0; el && i < 4; el = el.parentElement, i++) el.scrollTop = 0;
  }

  const isSend = (el) => matches('sendButton').some((b) => b.contains(el));
  // In a short side chat the Send button can be below the edge.
  function showSend() {
    const el = matches('sendButton').filter(shown).pop() || messageBox();
    if (el && el.getBoundingClientRect().bottom > innerHeight - 4) el.scrollIntoView({ block: 'end' });
  }

  // Takes our own earlier texts out of the box, and nothing else. Returns true if there were any.
  function takeOut(texts) {
    let took = false;
    for (const text of texts) {
      const box = messageBox();
      if (!box || box.localName === 'textarea') return took;
      const nodes = [];
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode()); ) nodes.push(n);
      const hit = RH.findStray(nodes.map((n) => n.nodeValue), text);
      if (!hit) continue;
      byUs(() => box.focus());
      if (hit.whole) getSelection().selectAllChildren(box);
      else getSelection().setBaseAndExtent(nodes[hit.from[0]], hit.from[1], nodes[hit.to[0]], hit.to[1]);
      byUs(() => document.execCommand('delete'));
      took = true;
    }
    return took;
  }

  // Puts the text in the box after any draft. once: skip it if it is there already, e.g. after a reload.
  // meant(): is this still the chat the text is for? Asked again right before anything is written.
  // after(): runs right after it was written, before another key can arrive: writing takes the focus.
  // since: when the person asked for it. If they have typed in the box after that, nothing is written: it
  // would land in the middle of their sentence. single: not if the box holds this text already.
  // Returns 'filled', 'after-draft', 'there', 'typing', 'moved', 'no-box' or 'refused'.
  let line = Promise.resolve(); // one at a time
  function fill(text, { once = false, stale = [], meant = () => true, since = Date.now(), single = false, after = () => {} } = {}) {
    const run = line.then(async () => {
      const done = new AbortController();
      try {
        return await tryFill(text, { once, stale, meant, since, single, after }, done);
      } finally {
        done.abort();
      }
    });
    line = run.catch(() => {});
    return run;
  }

  async function tryFill(text, { once, stale, meant, since, single, after }, done) {
    const start = location.href;
    const all = letters(text);
    const box = await waitFor(() => !meant() || messageBox(), 15000);
    if (!meant()) return 'moved';
    if (!box) return 'no-box';
    if (once) {
      await sleep(300); // let the page finish starting up
      // A question is meant for this new chat, so it waits for a pause.
      await waitFor(() => !meant() || Date.now() - typedAt > 1200, 60000);
      if (!meant()) return 'moved';
    }
    if (stale.length && takeOut(stale)) after();
    const mine = () => matches('userMessage').length;
    const sentBefore = mine();
    const at = letters(boxText(messageBox() || box)).length;
    if (single && letters(boxText(messageBox() || box)).includes(all)) return 'there';
    const has = () => {
      const now = messageBox();
      if (!now) return false;
      const got = letters(boxText(now));
      // The page may draw parts of a text its own way, so an added text counts by its length.
      return once ? got.includes(all.slice(0, 60)) : got.length >= at + all.length * 0.6;
    };
    let draft = false;
    // Once the person has typed, clicked or sent, the box is theirs: never fill it again.
    let theirs = false;
    const hand = (e) => e.isTrusted && (theirs = true);
    addEventListener('keydown', hand, { capture: true, signal: done.signal });
    addEventListener('pointerdown', hand, { capture: true, signal: done.signal });
    for (let i = 0; i < 3; i++) {
      if (i && (theirs || location.href !== start || mine() > sentBefore)) return 'filled';
      if (!has()) {
        const b = messageBox();
        if (!meant()) return 'moved';
        if (!once && typedAt > since) return 'typing';
        if (b) {
          draft = !!boxText(b).trim();
          put(b, (draft ? '\n\n' : '') + text);
          after();
        }
      }
      // The page may redraw the box while loading and lose the text. Watch it for a moment.
      await sleep(once ? 700 : 150);
      if (has()) {
        await sleep(once ? 500 : 0);
        if (has() || location.href !== start) {
          if (once && !theirs && !draft) toTop(messageBox());
          return draft ? 'after-draft' : 'filled';
        }
      }
    }
    return 'refused';
  }

  // The text in the box, one line per paragraph.
  function unsent() {
    const box = messageBox();
    if (!box) return '';
    const lines = [...box.children];
    return (lines.length && lines.every((p) => p.localName === 'p') ? lines.map((p) => p.textContent).join('\n') : boxText(box)).trim();
  }
  const sameText = (a, b) => letters(a) === letters(b);

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false; // the panel then offers a Copy button
    }
  }

  // --- "Check this page" ------------------------------------------------------------------------

  const check = () =>
    Object.entries(S).map(([name, item]) => {
      const options = item.css.map((css) => ({ css, count: tryAll(css).length }));
      return { name, what: item.what, absent: !!item.absent, options, used: options.findIndex((o) => o.count > 0) };
    });

  RH.page = {
    messageBox, composer, boxArea, regions, note, chatSoFar, readChat, shown, viewArea, isDark, chatTitle, rawTitle, modelName, answering, lastAnswer, lastAsked, latest, textIn, unsent, typedAt: () => typedAt, mine: () => mine_, sameText, takeOut, onRename, tagList, column, style, giveRoom,
    messages, selected, selectionRect: () => (getSelection().isCollapsed ? null : getSelection().getRangeAt(0).getBoundingClientRect()), clearSelection: () => getSelection().removeAllRanges(), locate, refreshed, textRects, paint, goTo, fill, isSend, showSend, copy, check, waitFor, sleep,
  };
})();
