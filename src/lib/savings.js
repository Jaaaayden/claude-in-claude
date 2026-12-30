// What side chats saved, against asking the same questions in the main chat. An estimate at API
// prices: a Claude plan is not billed this way. `meter` holds sizes only, never any text:
//
//   meter = {
//     v: 1,
//     main: { [chat id]: { model, turns: { [key]: [chars, at, live, model] } } },
//     side: [{ id, root, k, at, model, main, q, quoted, a, before, added, ctx }],
//   }
//   A turn is a question and its answer; its key is a hash of the question, so an answer measured
//   again, or written again, replaces the earlier one. live: seen being answered.
//   q, a: characters of question and answer. quoted: the part of q that the main chat already holds.
//   before: characters earlier in the side chat. ctx: characters in the main chat then.
//
// Every choice leans towards a smaller saving:
//   text already in a chat is charged at the cached price, in both cases;
//   no more than 200,000 tokens of the main chat count, as a longer one is summarised;
//   files, web results and hidden thinking are not seen, so not counted.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  // Dollars per million tokens: [new text (5 minute cache write), cached text, answer].
  // From https://platform.claude.com/docs/en/about-claude/pricing. Update PRICES_FROM with them.
  const PRICES_FROM = '27 Dec 2026';
  const PRICES = {
    'fable 5.2': [10, 0.2, 40], 'mythos 5.2': [10, 0.2, 40],
    'fable 5.1': [12.5, 0.25, 50], 'mythos 5.1': [12.5, 0.25, 50],
    'fable 5': [12.5, 1, 50], 'mythos 5': [12.5, 1, 50],
    'opus 5.6': [5, 0.2, 20], 'opus 5.5': [5, 0.2, 20],
    'opus 5': [6.25, 0.5, 25], 'opus 4.8': [6.25, 0.5, 25], 'opus 4.7': [6.25, 0.5, 25],
    'opus 4.6': [6.25, 0.5, 25], 'opus 4.5': [6.25, 0.5, 25],
    'sonnet 5.6': [2.5, 0.1, 10], 'sonnet 5.5': [2.5, 0.1, 10], 'sonnet 5': [2.5, 0.2, 10],
    'sonnet 4.6': [3.75, 0.3, 15],
    'haiku 5.5': [0.125, 0.01, 0.5], 'haiku 4.5': [1.25, 0.1, 5],
  };
  const HAIKU_LONG = [0.625, 0.05, 2.5]; // Haiku 5.5, for a request over 100,000 tokens
  const MOST = 200000;

  // 'Opus 5.6 High' -> 'opus 5.6'. Null for a model without a known price.
  function modelKey(name) {
    const m = /\b(fable|mythos|opus|sonnet|haiku)\s+(\d+(?:\.\d+)?)/i.exec(name || '');
    const key = m && (m[1] + ' ' + m[2]).toLowerCase();
    return key && PRICES[key] ? key : null;
  }
  // The docs give 3.5 characters per token up to 4.6, and about 30% more tokens from 4.7 on.
  const tokens = (chars, key) => chars / (parseFloat(key.split(' ')[1]) >= 4.7 ? 3.5 / 1.3 : 3.5);

  function cost(key, { fresh, old, out }) {
    const [a, b, c] = key === 'haiku 5.5' && fresh + old > 100000 ? HAIKU_LONG : PRICES[key];
    return (fresh * a + old * b + out * c) / 1e6;
  }

  const emptyMeter = () => ({ v: 1, main: {}, side: [] });

  // Adds what a page measured to the meter. node: its place on the map. root: the main chat's node.
  //   seen: { model, turns: [{ k, q, a, live }] } in page order
  function record(meter, { node, root, seen, at = Date.now() }) {
    const m = { ...meter, main: { ...meter.main }, side: meter.side };
    const chars = (id) => Object.values(m.main[id]?.turns || {}).reduce((n, t) => n + t[0], 0);
    if (node.id === root.id) {
      const was = m.main[node.id] || { model: null, turns: {} };
      const turns = { ...was.turns };
      for (const t of seen.turns) {
        const old = turns[t.k];
        turns[t.k] = old ? [t.q + t.a, ...old.slice(1)] : [t.q + t.a, at, t.live ? 1 : 0, seen.model];
      }
      m.main[node.id] = { model: seen.model || was.model, turns };
      return m;
    }
    for (const t of seen.turns) {
      if (m.side.some((r) => r.id === node.id && r.k === t.k)) {
        m.side = m.side.map((r) => (r.id === node.id && r.k === t.k ? { ...r, a: t.a } : r));
        continue;
      }
      const own = m.side.filter((r) => r.id === node.id);
      const usage = node.usage || {};
      const added = usage.addedChars || 0;
      const quoted = own.length ? added - own[own.length - 1].added : t.q - (node.question || '').length;
      m.side = [...m.side, {
        id: node.id, root: root.id, k: t.k, at,
        model: seen.model || usage.model || null,
        main: m.main[root.id]?.model || usage.mainModel || null,
        q: t.q, a: t.a, added,
        quoted: Math.max(0, Math.min(t.q, quoted)),
        before: own.reduce((n, r) => n + r.q + r.a, 0),
        ctx: chars(root.id),
      }];
    }
    return m;
  }

  // { questions, unpriced, dollars, tokens, model, shorter, clean, kept }
  //   dollars = model + shorter + clean, and may be below zero.
  //   model: the same side chat on the main chat's model instead. shorter: the main chat did not have
  //   to be read for each side question. clean: later main questions did not carry the side answers.
  //   kept: tokens that stayed out of the main chat. only: the id of one main chat, or nothing for all.
  function savings(meter, only) {
    const sum = { questions: 0, unpriced: 0, dollars: 0, tokens: 0, model: 0, shorter: 0, clean: 0, kept: 0 };
    const rootIds = new Set(meter.side.map((r) => r.root));
    for (const id of rootIds) {
      if (only && id !== only) continue;
      const events = meter.side.filter((r) => r.root === id).map((r) => ({ at: r.at, side: r }));
      for (const [chars, at, live, model] of Object.values(meter.main[id]?.turns || {})) if (live) events.push({ at, chars, model });
      events.sort((a, b) => a.at - b.at);
      let extra = 0; // characters the side questions would have left in the main chat by now
      for (const e of events) {
        if (!e.side) {
          const key = modelKey(e.model);
          if (!key || !extra) continue;
          const old = Math.min(MOST, tokens(extra, key));
          sum.clean += cost(key, { fresh: 0, old, out: 0 });
          sum.tokens += old;
          continue;
        }
        const r = e.side;
        const own = r.q - r.quoted;
        const here = modelKey(r.model);
        const main = modelKey(r.main);
        sum.questions++;
        if (here && main) {
          const as = (key) => ({ fresh: tokens(r.q, key), old: tokens(r.before, key), out: tokens(r.a, key) });
          const there = { fresh: tokens(own, main), old: Math.min(MOST, tokens(r.ctx + extra, main)), out: tokens(r.a, main) };
          const paid = cost(here, as(here));
          const same = cost(main, as(main));
          sum.model += same - paid;
          sum.shorter += cost(main, there) - same;
          const all = (x) => x.fresh + x.old + x.out;
          sum.tokens += all(there) - all(as(here));
        } else sum.unpriced++;
        extra += own + r.a;
        if (main) sum.kept += tokens(own + r.a, main);
      }
    }
    sum.dollars = sum.model + sum.shorter + sum.clean;
    return sum;
  }

  // '$1.24', '4.2¢', 'under 0.1¢'
  function money(x) {
    const n = Math.abs(x);
    if (n >= 1) return '$' + n.toFixed(2);
    if (n >= 0.001) return (n * 100).toFixed(1).replace(/\.0$/, '') + '\u00a2';
    return n ? 'under 0.1\u00a2' : '0\u00a2';
  }
  // 840 -> '840', 12400 -> '12K', 3140000 -> '3.1M'
  function short(x) {
    const n = Math.round(Math.abs(x));
    if (n >= 999500) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    return n >= 1000 ? Math.round(n / 1000) + 'K' : String(n);
  }

  // cyrb53: a short name for a turn, so that no text has to be stored.
  function hash(s) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // list: [{ role, text }] in page order -> [{ k, q, a, live }]. An answer without its question is
  // left out: on a long chat the page holds only the messages near the one on screen.
  function turnsOf(list, live) {
    const turns = [];
    const seen = {};
    let q = null;
    let turn = null;
    for (const { role, text } of list) {
      if (role === 'user') {
        q = text;
        turn = null;
      } else if (turn) turn.a += text.length; // one answer in several parts
      else if (q !== null) {
        const k = hash(q);
        seen[k] = (seen[k] || 0) + 1;
        turns.push((turn = { k: seen[k] > 1 ? k + '.' + seen[k] : k, q: q.length, a: text.length, live: false }));
      }
    }
    if (live && turns.length) turns[turns.length - 1].live = true;
    return turns;
  }

  return { PRICES, PRICES_FROM, modelKey, tokens, cost, emptyMeter, record, savings, money, short, turnsOf };
});
