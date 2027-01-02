// Makes a claude.ai page fit a small box of our panel: no second top bar, and on a new chat no greeting,
// no recent artifacts and no decoration, with the message box at the bottom as in any other chat.
// It only hides what it recognises. A notice, such as a limit or an error, always stays.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'side') return;
  const { page, TRIM } = RH;
  const KEEP = TRIM.keep.join(', ');
  const LOW = 10; // px under the message box, or its own margin if that is larger

  const hidden = new Set();
  let lifted = []; // the block with the message box, and what stands with it, e.g. a notice: moved down
  const box = (el) => el.getBoundingClientRect();
  const keeps = (el) => el.matches(KEEP) || !!el.querySelector(KEEP);
  const textOf = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
  // What a page says itself, without its links and buttons: "Error analysis" may be the name of an artifact.
  const said = (el) => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('a, button, [role="button"], [role="link"]').forEach((x) => x.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  const notice = (el) => {
    const t = said(el) || textOf(el);
    return !!t && t.length < 400 && TRIM.notice.test(t);
  };
  const isDecor = (el) => el.localName === 'canvas' || el.getAttribute('aria-hidden') === 'true' || getComputedStyle(el).pointerEvents === 'none';

  // The bar a known button of the page's top is in: the largest thing around it that is still a bar.
  function barOf(button) {
    let bar = null;
    for (let el = button; el && el !== document.body && !keeps(el); el = el.parentElement) {
      const r = box(el);
      if (r.height > 72 || r.top > 64) break;
      bar = el;
    }
    return bar && !notice(bar) ? bar : null;
  }

  function isFurniture(el) {
    if (!page.shown(el) || keeps(el) || notice(el)) return false;
    if (isDecor(el)) return true;
    const text = textOf(el);
    // A corner with icon buttons. An icon may be a character.
    if (!said(el) && !el.querySelector('input') && [...el.querySelectorAll('a, button')].every((b) => textOf(b).length < 3)) return true;
    if (el.querySelectorAll('a[href], img, iframe').length > 1 || el.querySelectorAll('button').length > 2) return true;
    const big = [el, ...el.querySelectorAll('*')].find((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) && parseFloat(getComputedStyle(x).fontSize) >= 22);
    return text.length < 160 && (!!big || !!el.querySelector('h1, h2') || el.matches('h1, h2'));
  }

  function wanted(fresh, own) {
    const out = new Set();
    for (const css of TRIM.bar) for (const b of document.querySelectorAll(css)) if (page.shown(b) || hiddenAround(b)) out.add(hiddenAround(b) || barOf(b));
    for (const c of document.querySelectorAll('canvas')) if (!c.closest('[data-testid="assistant-message"]')) out.add(c);
    if (fresh && own) {
      for (let el = own; el && el !== document.documentElement; el = el.parentElement) {
        for (const x of el.parentElement ? el.parentElement.children : []) {
          if (x !== el && x.localName !== RH.HOST && (hidden.has(x) || isFurniture(x))) out.add(x);
        }
      }
    }
    out.delete(null);
    return out;
  }
  const hiddenAround = (el) => [...hidden].find((h) => h.contains(el)) || null;

  function drop() {
    for (const el of lifted) {
      el.style.removeProperty('position');
      el.style.removeProperty('top');
    }
    lifted = [];
    sizes.disconnect();
  }
  // The largest block around the message box that is no taller than what is in it.
  function blockOf(own) {
    let block = own;
    for (let el = own; el && el !== document.body && box(el).height < innerHeight * 0.8 && el.localName !== 'main'; el = el.parentElement) block = el;
    return block;
  }
  function lift(own) {
    const block = blockOf(own);
    const flows = (el) => /static|relative/.test(getComputedStyle(el).position);
    const set = flows(block) ? [...block.parentElement.children].filter((el) => el === block || (page.shown(el) && flows(el) && box(el).height < innerHeight * 0.4)) : [];
    if (set.length !== lifted.length || set.some((el, i) => el !== lifted[i])) {
      drop();
      lifted = set;
      set.forEach((el) => sizes.observe(el));
    }
    if (!set.length) return;
    // What is hidden now may have left the page scrolled a little.
    for (let el = block.parentElement; el; el = el.parentElement) if (el.scrollTop && el.scrollHeight - el.clientHeight < 40) el.scrollTop = 0;
    const now = parseFloat(block.style.top) || 0;
    const bottom = Math.max(...set.map((el) => box(el).bottom)) - now;
    const by = innerHeight - Math.max(LOW, parseFloat(getComputedStyle(block).marginBottom) || 0) - bottom;
    if (Math.abs(by - now) < 1) return;
    for (const el of set) {
      el.style.setProperty('position', 'relative', 'important');
      el.style.setProperty('top', Math.round(by) + 'px', 'important');
    }
  }
  const sizes = new ResizeObserver(() => lifted.length && run());
  addEventListener('resize', () => RH.trim()); // it may have been out of sight, where nothing can be measured

  // While a new chat is being made, a card that says only "Loading…" may stand above the message box, and is gone
  // again in a moment. It stays away until it has something to say.
  const muted = new Set();
  const loads = (el) => el.textContent.length < 60 && RH.TRIM.loading.test(said(el));
  function mute() {
    const own = RH.chatKey(location.href, RH.CHAT_PATH) ? null : page.composer();
    for (const el of muted) {
      if (own && el.isConnected && loads(el)) continue;
      el.style.removeProperty('display');
      muted.delete(el);
    }
    for (let el = own; el && el !== document.body && el.parentElement; el = el.parentElement) {
      for (const x of el.parentElement.children) {
        if (x === el || muted.has(x) || !page.shown(x) || !loads(x)) continue;
        x.style.setProperty('display', 'none', 'important');
        muted.add(x);
      }
    }
  }

  function run() {
    mute();
    const own = page.composer();
    const fresh = !!own && !RH.chatKey(location.href, RH.CHAT_PATH) && !page.messages().length;
    const next = wanted(fresh, own);
    for (const el of hidden) {
      if (next.has(el) && !keeps(el) && !notice(el)) continue;
      el.style.removeProperty('display');
      hidden.delete(el);
    }
    for (const el of next) {
      if (hidden.has(el) || keeps(el)) continue;
      el.style.setProperty('display', 'none', 'important');
      hidden.add(el);
    }
    if (fresh) lift(own);
    else drop();
  }

  const safely = (work) => () => {
    try {
      work();
    } catch (e) {
      console.warn('Rabbit Hole: could not tidy this page', e); // the page then simply looks as claude.ai made it
    }
  };
  RH.trim = safely(run);
  RH.mute = safely(mute); // by itself: right when the page changes, so that nothing flashes up
})();
