// A claude.ai page inside our panel. It hides what the page around it already shows, passes our
// hotkeys up, draws markers for side chats opened from here, and tells main.js when something changed.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'side') return;
  const page = RH.page;
  const el = frameElement;
  const hub = () => {
    try {
      return top.RH && top.RH.hub; // gone if the extension was reloaded around us
    } catch {
      return null;
    }
  };

  const keep = RH.HIDE_IN_PANEL.keep.join(', ');
  // In a low box a long question scrolls inside the message box, so that Send stays in sight.
  const low = `@media (max-height: 560px) { ${RH.SELECTORS.messageBox.css[0]} { max-height: max(64px, calc(100vh - 150px)) !important; overflow-y: auto !important; } }`;
  function tidy() {
    page.style(RH.HIDE_IN_PANEL.css.map((css) => `:is(${css}):not(:has(${keep}), ${keep}) { display: none !important; }`).join('\n') + low);
    RH.trim();
  }

  const host = document.createElement(RH.HOST);
  const shadow = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet();
  css.replaceSync(':host { all: initial; }' + RH.MARKS_STYLE + RH.PILL_STYLE);
  shadow.adoptedStyleSheets = [css];
  const marks = RH.makeMarks(shadow, (id, r) => {
    const at = el.getBoundingClientRect();
    const h = hub();
    if (h) h.openFrom(id, { left: at.left + r.left, top: at.top + r.top, width: r.width, height: r.height });
  }, (on) => hub() && hub().textMenu(el, on), () => hub() && hub().closeText(el));

  RH.makePill(shadow, () => hub() && { keys: hub().keys(), more: hub().more(el), few: hub().few(), use: true }, (what) => hub() && hub().pill(el, what));
  page.onRename((name, el) => hub() && hub().listName(name, el));
  const meter = RH.makeMeter(async (m) => hub() && hub().measure(m));

  RH.side = {
    page,
    marks,
    meter,
    tidy,
    url: () => location.href,
    // Ready to type, or to scroll if there is no message box yet.
    focus() {
      window.focus();
      const box = page.messageBox();
      if (box) box.focus({ preventScroll: true });
    },
  };

  // claude.ai puts the focus in its message box when it starts, and `inert` does not stop a script from
  // doing that. A frame nobody opened hands it back, or what is typed in the main chat would be lost.
  // Later, so our own work on the box is done first.
  addEventListener('focusin', () => {
    const h = hub();
    if (h && !el.inert) page.mine() || h.focusIn(el); // not when we write in the box
    else setTimeout(() => el.inert && document.hasFocus() && hub() && hub().giveBack());
  }, true);

  // On window, at document_start, so this runs before the page's own shortcuts.
  let warm = false;
  addEventListener('keydown', (e) => {
    if (!e.isTrusted) return;
    if (!e.repeat) warm = true;
    // Enter still held down from the question card must not send what was just put in the box.
    if (e.key === 'Enter' && e.repeat && !warm) {
      e.preventDefault();
      return e.stopImmediatePropagation();
    }
    const h = hub();
    if (!h || !(h.press(RH.keyName(e), el, e.repeat) || h.textKey(e.key))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  addEventListener('pointerdown', () => {
    warm = true;
    const h = hub();
    if (h && !el.inert) h.focusIn(el);
  }, true);
  // The pointer rests here for a while: the person is looking at it.
  let came = 0;
  document.addEventListener('pointerenter', () => (came = Date.now()));
  addEventListener('pointermove', () => {
    if (!came || Date.now() - came < 700) return;
    came = 0;
    const h = hub();
    if (h) h.lookedAt(el);
  }, { capture: true, passive: true });

  let due = 0;
  function changed() {
    if (due) return;
    due = setTimeout(() => {
      due = 0;
      const h = hub();
      if (!h) return watcher.disconnect();
      tidy();
      h.stir(el);
      meter.stir();
      marks.refresh();
      page.note();
    }, 250);
  }
  const isNew = () => !RH.chatKey(location.href, RH.CHAT_PATH);
  const watcher = new MutationObserver(() => {
    if (isNew()) RH.mute();
    changed();
  });

  // The person pressed Send in a new chat. Until claude.ai has made it, nothing else on the page tells.
  function sending(e) {
    if (!e.isTrusted || !isNew() || !page.unsent()) return;
    const h = hub();
    if (h) h.sending(el);
  }
  addEventListener('click', (e) => page.isSend(e.target) && sending(e), true);
  addEventListener('keydown', (e) => e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.repeat && page.messageBox()?.contains(e.target) && sending(e), true);

  function start() {
    tidy();
    document.documentElement.append(host);
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-is-streaming', 'aria-label'] });
    if (globalThis.navigation) navigation.addEventListener('currententrychange', changed);
    const h = hub();
    if (h) h.ready(el, RH.side);
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
