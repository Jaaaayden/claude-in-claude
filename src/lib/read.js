// Turns page elements into text. Two forms:
//   toText(node)   readable Markdown with TeX, for the message sent to Claude
//   flatten(node)  one line of plain text plus a map back to the page, for finding a passage again
// Only childNodes, nodeType, localName and getAttribute are used, so tests run without a browser.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const BLOCK = new Set(
    ('address article aside blockquote dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 ' +
      'header hr li main nav ol p pre section summary table tbody td tfoot th thead tr ul').split(' ')
  );
  const SKIP = new Set('button svg style script noscript textarea input select iframe template'.split(' '));

  const tagOf = (n) => (n.nodeType === 1 ? n.localName : '');
  const attr = (n, name) => (n.getAttribute && n.getAttribute(name)) || '';
  const hasClass = (n, name) => (' ' + attr(n, 'class').replace(/\s+/g, ' ') + ' ').includes(' ' + name + ' ');
  const kids = (n) => Array.from(n.childNodes || []);

  function find(node, test) {
    if (test(node)) return node;
    for (const c of kids(node)) {
      const hit = find(c, test);
      if (hit) return hit;
    }
    return null;
  }

  // Comments, buttons, hidden labels for screen readers, and editable areas are not part of an answer.
  let omit = null; // more elements to leave out: a Set, or null
  let looking = false; // for flatten: it leaves out less, see isClock
  let typed = false; // a message the person typed: its line breaks and spaces are in the text itself
  function skipped(n) {
    if (omit && omit.has(n)) return true;
    if (n.nodeType === 3 || n.nodeType === 11) return false;
    if (n.nodeType !== 1) return true;
    if (SKIP.has(tagOf(n)) || attr(n, 'contenteditable') === 'true') return true;
    if (attr(n, 'aria-hidden') === 'true' || (n.hasAttribute && n.hasAttribute('hidden'))) return true;
    if (looking && isClock(n)) return true;
    return hasClass(n, 'sr-only') || hasClass(n, 'visually-hidden');
  }

  // A note of when a message came, as flatten knows it. It keeps to this simple form, because stored passages are
  // found again by what it returned then. toText has leaveNotes.
  const CLOCK = /^(\d{1,2}:\d{2}(:\d{2})?(\s?[ap]\.?m\.?)?|just now|yesterday|\d+\s?(s|m|h|d|(sec|second|min|minute|hour|day)s?) ago)$/i;
  function isClock(n) {
    if (!['time', 'span', 'div'].includes(tagOf(n)) || tagOf(n.parentNode || {}) !== 'div') return false;
    const inner = kids(n);
    return inner.length === 1 && inner[0].nodeType === 3 && CLOCK.test(inner[0].nodeValue.trim());
  }

  // --- formulas ---------------------------------------------------------------------------------
  // KaTeX draws each formula twice (MathML and HTML). Reading the page's text would double it.

  function isMath(n) {
    return n.nodeType === 1 && (hasClass(n, 'katex-display') || hasClass(n, 'katex') || tagOf(n) === 'math');
  }

  function texOf(n) {
    const note = find(n, (x) => tagOf(x) === 'annotation' && attr(x, 'encoding') === 'application/x-tex');
    if (note) return rawText(note).trim();
    const alt = find(n, (x) => tagOf(x) === 'math' && attr(x, 'alttext'));
    if (alt) return attr(alt, 'alttext').trim();
    const half =
      find(n, (x) => x.nodeType === 1 && hasClass(x, 'katex-html')) || find(n, (x) => tagOf(x) === 'math') || n;
    return rawText(half).replace(/\s+/g, ' ').trim();
  }

  function mathText(n) {
    const tex = texOf(n);
    const display =
      hasClass(n, 'katex-display') || attr(find(n, (x) => tagOf(x) === 'math') || n, 'display') === 'block';
    return { display, text: display ? '$$' + tex + '$$' : '$' + tex + '$' };
  }

  function rawText(n) {
    if (n.nodeType === 3) return n.nodeValue;
    if (tagOf(n) === 'br') return '\n';
    return kids(n).map(rawText).join('');
  }

  // --- Markdown ---------------------------------------------------------------------------------

  const tidy = (s) => (typed ? s.replace(/^\s*\n|\s+$/g, '') : s
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim());
  const indent = (s, first, rest) => first + s.split('\n').join('\n' + rest);

  function inline(n) {
    if (n.nodeType === 3) return typed ? n.nodeValue : n.nodeValue.replace(/\s+/g, ' ');
    if (skipped(n)) return '';
    if (isMath(n)) return mathText(n).text;
    const tag = tagOf(n);
    if (tag === 'br') return '\n';
    if (tag === 'img') return attr(n, 'alt') ? '[image: ' + attr(n, 'alt') + ']' : '';
    if (tag === 'code') return '`' + rawText(n) + '`';
    return kids(n).map(inline).join('');
  }

  const hasBlock = (n) => kids(n).some((c) => BLOCK.has(tagOf(c)) || (isMath(c) ? mathText(c).display : hasBlock(c)));

  function blocks(n) {
    const out = [];
    let line = '';
    const flush = () => {
      const t = tidy(line);
      if (t) out.push(t);
      line = '';
    };
    for (const c of kids(n)) {
      if (skipped(c)) continue;
      if (isMath(c)) {
        const m = mathText(c);
        if (m.display) {
          flush();
          out.push(m.text);
        } else line += m.text;
      } else if (BLOCK.has(tagOf(c))) {
        flush();
        out.push(...block(c));
      } else if (c.nodeType === 1 && !['code', 'a'].includes(tagOf(c)) && hasBlock(c)) {
        flush();
        out.push(...blocks(c));
      } else line += inline(c);
    }
    flush();
    return out;
  }

  function block(n) {
    const tag = tagOf(n);
    if (/^h[1-6]$/.test(tag)) {
      const t = tidy(inline(n));
      return t ? ['#'.repeat(+tag[1]) + ' ' + t] : [];
    }
    if (tag === 'hr') return ['---'];
    if (tag === 'pre') {
      const code = find(n, (x) => tagOf(x) === 'code') || n;
      const lang = (attr(code, 'class').match(/language-([\w+#-]+)/) || [])[1] || '';
      return [fence(rawText(code), lang)];
    }
    if (tag === 'ul' || tag === 'ol') {
      let i = parseInt(attr(n, 'start'), 10) || 1;
      const items = kids(n)
        .filter((c) => tagOf(c) === 'li')
        .map((c) => item(c, tag === 'ol' ? i++ + '. ' : '- '))
        .filter(Boolean);
      return items.length ? [items.join('\n')] : [];
    }
    if (tag === 'li') {
      const t = item(n, '- ');
      return t ? [t] : [];
    }
    if (tag === 'blockquote') {
      const t = blocks(n).join('\n\n');
      return t ? [quote(t)] : [];
    }
    if (tag === 'table' || tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
      const rows = [];
      const walk = (x) => kids(x).forEach((c) => (tagOf(c) === 'tr' ? rows.push(row(c)) : walk(c)));
      walk(n);
      if (rows.length && tag === 'table') {
        rows.splice(1, 0, '|' + ' --- |'.repeat(rows[0].split(' | ').length));
      }
      return rows.length ? [rows.join('\n')] : [];
    }
    if (tag === 'tr') return [row(n)];
    return blocks(n);
  }

  const item = (li, mark) => {
    const t = blocks(li).join('\n');
    return t && indent(t, mark, ' '.repeat(mark.length));
  };
  const row = (tr) =>
    '| ' +
    kids(tr)
      .filter((c) => ['td', 'th'].includes(tagOf(c)))
      .map((c) => blocks(c).join(' '))
      .join(' | ') +
    ' |';
  const fence = (code, lang) => '```' + (lang || '') + '\n' + code.replace(/\n+$/, '') + '\n```';
  const quote = (t) => indent(t, '> ', '> ').replace(/^> $/gm, '>');

  // --- what the page adds to an answer: when it came, and its sources -----------------------------

  const words = (n) => (n.nodeType === 3 ? n.nodeValue : skipped(n) ? '' : tagOf(n) === 'br' ? ' ' : kids(n).map(words).join(''));
  const says = (n) => words(n).replace(/\s+/g, ' ').trim();
  const TEXT = new Set('p li td th dd dt h1 h2 h3 h4 h5 h6 blockquote pre ul ol table'.split(' '));
  const within = (n, root, test) => {
    for (let p = n.parentNode; p && p !== root; p = p.parentNode) if (test(p)) return true;
    return false;
  };

  // "7:33 AM", "Yesterday", "Dec 29, 2026", "Mon, 29 Dec at 19:33", "2 hours ago".
  const MONTH = '(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|january|february|march|april|august|september|october|november|december)\\.?';
  const WHEN_PART = '(?:' + [
    '\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s?[ap]\\.?m\\.?)?', '\\d{1,2}\\s?[ap]m', 'today', 'yesterday', 'just now', '(?:last )?(?:mon|tues?|wed|thu|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)',
    MONTH + '\\s\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s\\d{4})?', '\\d{1,2}\\.?\\s' + MONTH + '(?:\\s\\d{4})?', '\\d{1,4}[/.-]\\d{1,2}[/.-]\\d{2,4}', '\\d+\\s?(?:s|m|h|d|(?:sec|second|min|minute|hr|hour|day|week|month)s?) ago',
  ].join('|') + ')';
  const LONE = /^\d{1,2}:\d{2}(:\d{2})?(\s?[ap]\.?m\.?)?$/i;
  const WHEN = new RegExp('^' + WHEN_PART + '(?:(?:,|\\s?[\u00b7\u2022|]|\\sat|\\son)?\\s' + WHEN_PART + '){0,3}$', 'i');

  // The page's note of when a message came stands at one end of it, outside its text, however it is wrapped. A
  // time that Claude wrote is a line of the text: it stands among paragraphs, or is all there is.
  function leaveNotes(root) {
    const leaf = (n, last) => {
      if (n.nodeType === 3) return n.nodeValue.trim() ? n : null;
      if (skipped(n)) return null;
      const list = kids(n);
      for (const c of last ? list.reverse() : list) {
        const hit = leaf(c, last);
        if (hit) return hit;
      }
      return null;
    };
    for (const last of [true, false]) {
      for (let i = 0; i < 4; i++) {
        let note = null; // the largest element that says when, and nothing else
        for (let n = leaf(root, last); n && n !== root && says(n).length <= 48; n = n.parentNode) if (n.nodeType === 1 && WHEN.test(says(n))) note = n;
        if (!note || !isApart(note, root, last)) break;
        omit.add(note);
      }
    }
  }
  function isApart(n, root, last) {
    const tag = tagOf(n);
    if (within(n, root, (p) => TEXT.has(tagOf(p))) || (TEXT.has(tag) && tag !== 'p') || find(n, (x) => /^(li|td|th|pre|code|h[1-6])$/.test(tagOf(x)))) return false;
    const others = kids(n.parentNode).filter((c) => c !== n && says(c));
    if (!others.length) return false; // all there is
    if (!BLOCK.has(tag)) return others.every((c) => BLOCK.has(tagOf(c))); // else it is part of a line
    if (tag !== 'p') return true;
    // An answer does not end in a clock time on a line of its own, unless the line before leads up to it.
    if (last && LONE.test(says(n)) && !/[:?]$/.test(says(others[others.length - 1]))) return true;
    // A paragraph beside other text is a line of it, unless it alone looks different.
    const text = others.filter((c) => TEXT.has(tagOf(c)));
    const same = text.filter((c) => tagOf(c) === 'p');
    return !text.length || (!!attr(n, 'class') && same.length > 0 && same.every((c) => attr(c, 'class') && attr(c, 'class') !== attr(n, 'class')));
  }

  // The small links to sources behind a sentence or in a cell: they say just the name of the site, e.g.
  // "github.com" or "arxiv". A link in the middle of a sentence is part of it.
  function leaveSources(root) {
    const isSource = (a) => {
      const label = says(a).replace(/\s*\+\d+$/, '').toLowerCase().replace(/^www\./, '');
      const host = (/^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(attr(a, 'href')) || [])[1];
      return !!label && !!host && (label === host.toLowerCase() || host.toLowerCase().split('.').slice(0, -1).includes(label));
    };
    const blocksWith = new Map(); // block -> its sources
    (function walk(n, home) {
      if (n.nodeType === 3 || (n !== root && skipped(n))) return;
      const at = n === root || BLOCK.has(tagOf(n)) ? n : home;
      if (tagOf(n) === 'a' && isSource(n)) return void blocksWith.set(at, [...(blocksWith.get(at) || []), n]);
      kids(n).forEach((c) => walk(c, at));
    })(root, root);
    for (const [home, list] of blocksWith) {
      const parts = []; // the words of this block, in order, and its sources
      (function walk(n) {
        if (list.includes(n)) parts.push(n);
        else if (n.nodeType === 3) parts.push(n.nodeValue);
        else if (n === home || !skipped(n)) kids(n).forEach(walk);
      })(home);
      const text = (some) => some.filter((x) => typeof x === 'string').join('').trim();
      for (const a of list) {
        const i = parts.indexOf(a);
        const [before, after] = [text(parts.slice(0, i)), text(parts.slice(i + 1))];
        const ended = /[.!?:;)\]"\u201d]$/.test(before);
        if (before && (after ? ended && /^[^\p{Ll}.,;:)]/u.test(after) : ended || within(a, root, (p) => /^(li|td|th)$/.test(tagOf(p))))) omit.add(a);
      }
    }
  }

  // plain: only the answer, without what the page adds to it.
  function without(el, work, plain) {
    omit = new Set(el ? [el] : []);
    looking = !plain;
    try {
      if (plain) {
        leaveNotes(plain);
        leaveSources(plain);
      }
      return work();
    } finally {
      omit = null;
    }
  }

  // leave: an element inside `node` that is not part of the answer, or nothing. own: the person typed it, so
  // line breaks and indents stay, e.g. in code they pasted.
  function toText(node, leave, own) {
    typed = !!own;
    try {
      return without(leave, () => markdown(node), node);
    } finally {
      typed = false;
    }
  }
  function markdown(node) {
    if (node.nodeType === 1 && isMath(node)) return mathText(node).text;
    if (node.nodeType === 1 && BLOCK.has(tagOf(node))) return block(node).join('\n\n');
    return blocks(node).join('\n\n');
  }

  // --- flat text with a map back to the page ----------------------------------------------------

  // Returns { text, segs, headings }.
  //   segs: [{ node, atomic, from, to, offs }]  text.slice(from, to) came from this node, and
  //         offs[i] is the offset in the node of character from + i. Formulas are atomic.
  //   headings: [{ level, from, to, title }]
  const flatten = (rootNode, leave) => without(leave, () => flat(rootNode));
  function flat(rootNode) {
    const parts = [];
    let len = 0;
    let space = true; // at the start, and after a space: swallow the next one
    const segs = [];
    const headings = [];
    const add = (s) => {
      parts.push(s);
      len += s.length;
    };
    const gap = () => {
      if (!space) {
        add(' ');
        space = true;
      }
    };

    (function walk(n) {
      if (n.nodeType === 3) {
        const v = n.nodeValue;
        const offs = [];
        let s = '';
        for (let i = 0; i < v.length; i++) {
          if (/\s/.test(v[i])) {
            if (space) continue;
            s += ' ';
            space = true;
          } else {
            s += v[i];
            space = false;
          }
          offs.push(i);
        }
        if (s) {
          segs.push({ node: n, atomic: false, from: len, to: len + s.length, offs });
          add(s);
        }
        return;
      }
      if (skipped(n)) return;
      if (isMath(n)) {
        const m = mathText(n);
        if (m.display) gap();
        segs.push({ node: n, atomic: true, from: len, to: len + m.text.length });
        add(m.text);
        space = false;
        if (m.display) gap();
        return;
      }
      const tag = tagOf(n);
      const isBlock = BLOCK.has(tag) || tag === 'br';
      if (isBlock) gap();
      const level = headingLevel(n);
      const mark = level ? { level, from: len } : null;
      if (mark) headings.push(mark);
      kids(n).forEach(walk);
      if (mark) {
        mark.to = len;
        mark.title = tidy(inline(n));
        if (!mark.title) headings.splice(headings.indexOf(mark), 1);
      }
      if (isBlock) gap();
    })(rootNode);

    return { text: parts.join(''), segs, headings };
  }

  // h1 to h6, or a paragraph that is only bold text (level 7), which answers often use as a heading.
  function headingLevel(n) {
    const tag = tagOf(n);
    if (/^h[1-6]$/.test(tag)) return +tag[1];
    if (tag !== 'p') return 0;
    const inner = kids(n).filter((c) => c.nodeType !== 3 || c.nodeValue.trim());
    return inner.length === 1 && ['strong', 'b'].includes(tagOf(inner[0])) && rawText(n).length <= 80 ? 7 : 0;
  }

  // The section around position `at`: its nearest heading, the headings above that, and its extent.
  function sectionAt(flat, at) {
    const above = flat.headings.filter((h) => h.from <= at);
    const own = above[above.length - 1];
    if (!own) {
      const first = flat.headings[0];
      return { title: '', path: [], from: 0, to: first ? first.from : flat.text.length };
    }
    const path = [own];
    for (let i = above.length - 2; i >= 0; i--) if (above[i].level < path[0].level) path.unshift(above[i]);
    const next = flat.headings.find((h) => h.from > own.from && h.level <= own.level);
    return { title: own.title, path: path.map((h) => h.title), from: own.from, to: next ? next.from : flat.text.length };
  }

  return { toText, flatten, sectionAt, texOf, isMath, fenceCode: fence, quoteLines: quote };
});
