// Reads claude.ai's page, and fills its message box. Nothing here presses Send, and no key event is
// ever sent to the page: the person presses Send.
(function () {
  const RH = globalThis.RH;
  const S = RH.SELECTORS;
  const HOST = 'rabbit-hole-panel';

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

  const messageBox = () => matches('messageBox').filter(shown).pop() || null;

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

  const chatTitle = () => document.title.replace(RH.TITLE_SUFFIX, '').trim() || 'Chat';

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

  function textOf(range) {
    const at = range.commonAncestorContainer;
    const el = at.nodeType === 1 ? at : at.parentElement;
    const pre = el.closest('pre');
    if (pre) {
      const lang = ((pre.querySelector('code') || pre).className.match(/language-([\w+#-]+)/) || [])[1];
      return RH.fenceCode(range.toString(), lang);
    }
    return RH.toText(range.cloneContents());
  }

  // Everything kept about a passage: how to find it again, its text, and the text around it.
  function describe(msg, flat, span) {
    const anchor = RH.makeAnchor(flat.text, span.from, span.to);
    if (!anchor) return null;
    const sec = RH.sectionAt(flat, flat.text.indexOf(anchor.quote, span.from));
    const section = sec.to > sec.from ? textOf(rangeOf(flat, sec.from, sec.to)) : '';
    return {
      anchor,
      role: msg.role,
      text: textOf(rangeOf(flat, span.from, span.to)),
      path: sec.path,
      section,
      answer: msg.role === 'page' ? section : RH.toText(msg.el),
      scroll: scrollShare(msg.el),
    };
  }

  // The selected passage, or { error }.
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
      const flat = RH.flatten(msg.el);
      const span = spanOf(flat, range);
      const passage = span && describe(msg, flat, span);
      if (passage) return { passage, cut: touched.length > 1 };
    }
    return { error: 'No readable text in that selection' };
  }

  // Finds passages in what the page shows now. Returns one result per passage, in order.
  function locate(passages) {
    const all = messages();
    const cache = new Map();
    const flatOf = (m) => cache.get(m.el) || cache.set(m.el, RH.flatten(m.el)).get(m.el);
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

  const letters = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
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
    box.focus();
    if (box.localName === 'textarea') {
      box.setSelectionRange(box.value.length, box.value.length);
    } else {
      getSelection().selectAllChildren(box);
      getSelection().collapseToEnd();
    }
    // One call for the whole text: it stays editable text, where a paste may become an attachment.
    document.execCommand('insertText', false, text);
  }

  // A long text leaves the box scrolled to its end. Show the question instead.
  function toTop(box) {
    for (let el = box, i = 0; el && i < 4; el = el.parentElement, i++) el.scrollTop = 0;
  }

  // Puts the text in the box after any draft. Returns 'filled', 'after-draft', 'no-box' or 'refused'.
  async function fill(seed) {
    const done = new AbortController();
    try {
      return await tryFill(seed, done);
    } finally {
      done.abort();
    }
  }

  async function tryFill(seed, done) {
    const start = location.href;
    const mark = letters(seed).slice(0, 60);
    const has = () => {
      const box = messageBox();
      return box && letters(boxText(box)).includes(mark);
    };
    const box = await waitFor(messageBox, 15000);
    if (!box) return 'no-box';
    await sleep(300); // let the page finish starting up
    let draft = false;
    // Once the person has typed, clicked or sent, the box is theirs: never fill it again.
    let theirs = false;
    const hand = (e) => e.isTrusted && (theirs = true);
    addEventListener('keydown', hand, { capture: true, signal: done.signal });
    addEventListener('pointerdown', hand, { capture: true, signal: done.signal });
    for (let i = 0; i < 3; i++) {
      if (i && (theirs || location.href !== start || matches('userMessage').length)) return 'filled';
      if (!has()) {
        const b = messageBox();
        if (b) {
          draft = !!boxText(b).trim();
          put(b, (draft ? '\n\n' : '') + seed);
        }
      }
      // The page may redraw the box while loading and lose the text. Watch it for a moment.
      await sleep(700);
      if (has()) {
        await sleep(500);
        if (has() || location.href !== start) {
          if (!theirs && !draft) toTop(messageBox());
          return draft ? 'after-draft' : 'filled';
        }
      }
    }
    return 'refused';
  }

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
      return { name, what: item.what, options, used: options.findIndex((o) => o.count > 0) };
    });

  Object.assign(RH, {
    HOST,
    page: {
      messageBox, boxArea, isDark, chatTitle, messages, selected, locate, refreshed, paint, goTo, fill, copy, check, waitFor, sleep,
    },
  });
})();
