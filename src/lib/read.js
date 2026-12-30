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
  let omit = null; // one more element to leave out, given by the caller
  let typed = false; // a message the person typed: its line breaks and spaces are in the text itself
  function skipped(n) {
    if (n === omit) return true;
    if (n.nodeType === 3 || n.nodeType === 11) return false;
    if (n.nodeType !== 1) return true;
    if (SKIP.has(tagOf(n)) || attr(n, 'contenteditable') === 'true') return true;
    if (attr(n, 'aria-hidden') === 'true' || (n.hasAttribute && n.hasAttribute('hidden'))) return true;
    if (isClock(n)) return true;
    return hasClass(n, 'sr-only') || hasClass(n, 'visually-hidden');
  }

  // The page's own note of when a message came, e.g. "10:02 AM" or "just now" under it. Not a time in the text
  // itself, which stands in a paragraph, a list or a table.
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

  function without(el, work) {
    omit = el || null;
    try {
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
      return without(leave, () => markdown(node));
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
