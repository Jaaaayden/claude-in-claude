// A few lines of HTML parsing, enough for well-formed markup such as KaTeX's, so the reading code
// can be tested without a browser.
const VOID = new Set(['br', 'hr', 'img', 'input', 'path']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = (s) =>
  s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) =>
    e[0] !== '#' ? NAMED[e] || all : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))
  );

const element = (name, attrs = {}) => ({
  nodeType: 1,
  localName: name,
  childNodes: [],
  getAttribute: (k) => (k in attrs ? attrs[k] : null),
  hasAttribute: (k) => k in attrs,
});

function parse(html) {
  const top = element('div');
  const stack = [top];
  for (const [, close, name, attrs, self, text] of html.matchAll(/<(\/?)([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g)) {
    const at = stack[stack.length - 1];
    if (text) at.childNodes.push({ nodeType: 3, nodeValue: decode(text), parentNode: at });
    else if (close) stack.pop();
    else {
      const el = element(name, Object.fromEntries([...attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], decode(m[2] || '')])));
      el.parentNode = at;
      at.childNodes.push(el);
      if (!self && !VOID.has(name)) stack.push(el);
    }
  }
  if (stack.length !== 1) throw new Error('Unbalanced: ' + stack[stack.length - 1].localName);
  return top;
}

module.exports = { parse };
