// Numbered markers beside source passages, and the highlights under them. One set per page: the main
// chat has one, and so has each chat in the panel, for the side chats opened from it.
(function () {
  const RH = globalThis.RH;
  if (!RH.ROLE) return;
  const SIZE = 22;

  RH.MARKS_STYLE = `
.marks {
  --mark: #f0b414; --mark-ink: #2a2205; --m-bg: #fffefb; --m-ink: #23211d; --m-soft: #6b675e; --m-line: #ddd8cc;
  position: fixed; inset: 0; pointer-events: none; z-index: 2147482000;
  font: 12px/1.4 ui-sans-serif, system-ui, "Segoe UI", sans-serif;
}
.marks.dark { --m-bg: #2b2a27; --m-ink: #f1eee6; --m-soft: #b0aa9d; --m-line: #47443d; }
.mark {
  all: unset; box-sizing: border-box; position: absolute; left: 0; top: 0; min-width: ${SIZE}px; height: ${SIZE}px; padding: 0 5px;
  border-radius: 11px; background: var(--m-bg); color: var(--m-ink); box-shadow: 0 0 0 1.5px var(--mark), 0 1px 3px rgba(60, 50, 20, .18);
  font: 650 11.5px/${SIZE}px ui-sans-serif, system-ui, "Segoe UI", sans-serif; text-align: center; cursor: pointer; pointer-events: auto;
}
.mark::after { content: ""; position: absolute; inset: -4px; }
.mark i { font-style: normal; display: inline-block; }
.mark:hover, .mark.on { background: var(--mark); color: var(--mark-ink); }
.mark.done { box-shadow: 0 0 0 1px var(--m-line); color: var(--m-soft); }
.mark:focus-visible { outline: 2px solid #9a6700; outline-offset: 3px; }
.tip {
  position: absolute; left: 0; top: 0; width: max-content; max-width: 250px; background: var(--m-bg); color: var(--m-ink);
  border: 1px solid var(--m-line); border-radius: 10px; padding: 7px 10px; box-shadow: 0 6px 20px rgba(0, 0, 0, .16); overflow-wrap: anywhere;
}
.tip b { display: block; font-size: 12.5px; }
.tip span { color: var(--m-soft); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.mark.new::before, .mark.busy::before { content: ""; position: absolute; right: -4px; top: -4px; width: 9px; height: 9px; border-radius: 50%; background: #1f9d68; box-shadow: 0 0 0 2px var(--m-bg); }
.mark.busy::before { background: var(--m-soft); }
.frames { position: absolute; inset: 0; }
.frames div { position: absolute; left: 0; top: 0; border-radius: 10px; border: 1.5px solid var(--mark); background: rgba(240, 180, 20, .07); }
.ring { position: absolute; left: 0; top: 0; border-radius: 8px; box-shadow: 0 0 0 3px var(--mark); opacity: 0; }
`;

  // shadow: where to draw. onOpen(id, rect): a marker was clicked. rect is in this page's coordinates.
  // onText({ picked, sources, rect }): highlighted text was clicked. picked: that passage, or null. sources: of the
  // side chats about it. rect: the line that was clicked, at the pointer. onScroll(): the page scrolls.
  RH.makeMarks = function (shadow, onOpen, onText, onScroll) {
    const page = RH.page;
    const layer = document.createElement('div');
    layer.className = 'marks';
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    const frames = document.createElement('div'); // around what goes along with a question
    frames.className = 'frames';
    layer.append(frames, tip);
    shadow.append(layer);
    if (RH.motion.on()) {
      const css = new CSSStyleSheet();
      css.replaceSync('.mark.busy::before { animation: mark-busy .8s ease-in-out infinite alternate; } @keyframes mark-busy { from { opacity: .3; } }');
      shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, css];
    }

    let tray = []; // picked passages in this page
    let sources = []; // [{ id, n, name, question, done, passage }]
    let active = []; // the side chats on show
    let states = new Map(); // id -> 'busy' | 'new'
    let spots = []; // [{ source, el, range, msg }]
    const pool = new Map(); // key -> button, so a hovered or focused marker survives a redraw

    function set(next) {
      ({ tray, sources, active, states } = { tray, sources, active, states, ...next });
      refresh();
      return lost();
    }
    let hits = [];
    const lost = () => tray.map((_, i) => !hits[i] || hits[i].status !== 'found');

    // Finds every passage again. Called when the page changed.
    function refresh() {
      hits = tray.length || sources.length ? page.locate([...tray, ...sources.map((s) => s.passage)]) : [];
      const ranges = (list) => list.filter((x) => x.range).map((x) => x.range);
      const under = hits.slice(tray.length);
      page.paint('rh-tray', ranges(hits.slice(0, tray.length)));
      page.paint('rh-source', ranges(under.filter((_, i) => !sources[i].done)));
      spots = under.map((h, i) => h.range && { source: sources[i], range: h.range, msg: h.msg.el, el: button(sources[i], i) }).filter(Boolean);
      const live = new Set(spots.map((s) => s.el));
      for (const [key, el] of pool) {
        if (live.has(el)) continue;
        el.remove();
        pool.delete(key);
      }
      if (spots.length) layer.classList.toggle('dark', page.isDark());
      place();
    }

    function button(s, i) {
      const key = s.id + ':' + i;
      let el = pool.get(key);
      if (!el) {
        el = document.createElement('button');
        el.append(document.createElement('i'));
        el.addEventListener('click', () => onOpen(el.source.id, el.getBoundingClientRect()));
        for (const type of ['pointerenter', 'focus']) el.addEventListener(type, () => hint(el));
        for (const type of ['pointerleave', 'blur']) el.addEventListener(type, () => (tip.hidden = true));
        pool.set(key, el);
        layer.append(el);
        RH.motion.play(el.firstChild, [{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], 280);
      }
      el.source = s;
      const state = states.get(s.id) || '';
      if (state === 'new' && !el.classList.contains('new')) RH.motion.play(el.firstChild, [{ transform: 'none' }, { transform: 'scale(1.35)' }, { transform: 'none' }], 900, { easing: 'ease-in-out' });
      el.className = 'mark ' + state + (active.includes(s.id) ? ' on' : '') + (s.done ? ' done' : '');
      el.dataset.id = s.id;
      el.firstChild.textContent = s.done ? '\u2713' : s.n;
      el.setAttribute('aria-label', 'Side chat ' + s.n + ', ' + s.name + ': ' + (s.question || 'Please explain this.') + (s.done ? ' (done)' : '') + ({ busy: ', answering', new: ', answer ready' }[state] || ''));
      return el;
    }

    // A click on highlighted text. Not when it starts or clears a selection, is on a link, or is the first of
    // a double click, which selects a word: so it waits a moment for that.
    let start = null;
    let later = 0;
    const plain = () => getSelection().isCollapsed;
    addEventListener('pointerdown', (e) => {
      clearTimeout(later);
      start = (tray.length || sources.length) && e.isTrusted && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && plain() ? e : null;
    }, true);
    addEventListener('click', (e) => {
      const from = start;
      start = null;
      if (!from || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 4 || !plain()) return;
      if (!e.target.closest || e.target.localName === RH.HOST || e.target.closest('a, button, input, textarea, select, summary, label, [role=button], [contenteditable="true"]')) return;
      refresh(); // the page may have drawn its text anew since
      const lineAt = (h) => h.range && page.textRects(h.range).find((r) => e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4);
      const lines = hits.map(lineAt);
      const line = lines.find(Boolean);
      if (!line) return;
      const picked = tray.find((_, i) => lines[i]) || null;
      const about = sources.filter((s, i) => lines[tray.length + i] && !s.done);
      const rect = { left: e.clientX, right: e.clientX, top: line.top, bottom: line.bottom, width: 0, height: line.height };
      if (picked || about.length) later = setTimeout(() => plain() && onText({ picked, sources: about, rect }), 220);
    }, true);

    function hint(el) {
      const title = document.createElement('b');
      title.textContent = el.source.name;
      const text = document.createElement('span');
      text.textContent = el.source.question || 'Please explain this.';
      tip.replaceChildren(title, text);
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w));
      const top = r.bottom + 8 + h < innerHeight ? r.bottom + 8 : r.top - h - 8;
      tip.style.transform = `translate(${left}px, ${top}px)`;
      RH.motion.play(tip, [{ opacity: 0 }, { opacity: 1 }], 160);
    }

    // Outlines what goes along with the picked passages of this page. mode: see seed.js, null: nothing.
    let mode = null;
    let parts = [];
    function outline(next) {
      const was = !!mode;
      mode = tray.length ? next : null;
      if (mode) parts = page.regions(tray, mode);
      frameUp(was);
      if (!was && mode) RH.motion.play(frames, [{ opacity: 0 }, { opacity: 1 }], 200);
    }
    // One frame for each part, or one for all of a chat, cut off at the edges of the page's own view.
    function frameUp(glide) {
      if (!mode || !parts.length) return frames.replaceChildren();
      const area = page.viewArea();
      let rects = parts.map((p) => p.getBoundingClientRect()).filter((r) => r.width);
      if (mode === 'chat' && rects.length) rects = [{ left: Math.min(...rects.map((r) => r.left)), right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }];
      rects = rects.map((r) => ({ left: Math.max(2, r.left - 8), right: Math.min(area.right - 2, r.right + 8), top: Math.max(area.top + 2, r.top - 6), bottom: Math.min(area.bottom - 2, r.bottom + 6) })).filter((r) => r.bottom > r.top);
      while (frames.children.length < rects.length) frames.append(document.createElement('div'));
      while (frames.children.length > rects.length) frames.lastChild.remove();
      rects.forEach((r, i) => {
        const el = frames.children[i];
        const old = glide && el.style.width && el.getBoundingClientRect();
        Object.assign(el.style, { transform: `translate(${r.left}px, ${r.top}px)`, width: r.right - r.left + 'px', height: r.bottom - r.top + 'px' });
        if (old) RH.motion.play(el, [{ transform: `translate(${old.left}px, ${old.top}px)`, width: old.width + 'px', height: old.height + 'px' }, { transform: el.style.transform, width: el.style.width, height: el.style.height }], 300);
      });
    }

    // Puts each marker beside its passage. Cheap: runs on every scroll.
    function place() {
      if (mode) frameUp();
      if (!spots.length) return;
      const area = page.viewArea();
      const list = spots.map((s) => ({ ...s, r: s.range.getBoundingClientRect(), m: s.msg.getBoundingClientRect() }));
      const tops = RH.stackMarkers(list.map((s) => s.r.top), SIZE + 4);
      list.forEach((s, i) => {
        const seen = s.range.startContainer.isConnected && s.r.height > 0 && tops[i] > area.top - 4 && tops[i] + SIZE < area.bottom + 4;
        s.el.hidden = !seen;
        s.el.style.display = seen ? '' : 'none';
        if (!seen) return;
        const left = Math.min(s.m.right + 4, area.right - s.el.offsetWidth - 10);
        s.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(tops[i])}px)`;
      });
    }

    let due = 0;
    let until = 0;
    function tick() {
      due = 0;
      place();
      if (performance.now() < until) due = requestAnimationFrame(tick);
    }
    // Follows the page for `ms`, e.g. while the chat column slides.
    function follow(ms = 0) {
      until = Math.max(until, performance.now() + ms);
      if (!due) due = requestAnimationFrame(tick);
    }
    addEventListener('scroll', () => ((tip.hidden = true), follow(), onScroll()), { capture: true, passive: true });
    addEventListener('resize', () => follow(100));

    // Where the marker of a side chat is now, or null when it is out of sight.
    function rectOf(id) {
      const s = spots.find((x) => x.source.id === id && x.el.style.display !== 'none');
      return s ? s.el.getBoundingClientRect() : null;
    }

    // Lights up a passage for a moment, with a ring that settles around it.
    let turn = 0;
    async function flash(passage) {
      const mine = ++turn;
      const [hit] = page.locate([passage]);
      if (!hit.range) return;
      page.paint('rh-flash', [hit.range]);
      const r = hit.range.getBoundingClientRect();
      const ring = document.createElement('div');
      ring.className = 'ring';
      ring.style.cssText = `left:${r.left - 6}px;top:${r.top - 4}px;width:${r.width + 12}px;height:${r.height + 8}px`;
      layer.append(ring);
      const run = RH.motion.play(ring, [{ transform: 'scale(1.08)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.35 }, { opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 0 }], 1100, { easing: 'ease-out' });
      if (run) run.finished.catch(() => {}).then(() => ring.remove());
      else ring.remove();
      // Look again half way, in case the page redrew the passage.
      for (let i = 0; i < 4 && mine === turn; i++) {
        await page.sleep(500);
        const [now] = page.locate([passage]);
        if (mine === turn) page.paint('rh-flash', now.range ? [now.range] : []);
      }
      if (mine === turn) page.paint('rh-flash', []);
    }

    return { set, refresh, lost, outline, place, follow, rectOf, flash };
  };
})();
