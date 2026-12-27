// Hotkeys: defaults, display, matching, and known clashes.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const KEYS = {
    add: { what: 'Pick the selected text', key: 'Alt+A' },
    ask: { what: 'Ask about it in a new side chat', key: 'Alt+Q' },
    into: { what: 'Add it to an open side chat', key: 'Alt+W' },
    back: { what: 'Bring it back to the main chat', key: 'Alt+B' },
    link: { what: 'Link another side chat into this one', key: 'Alt+L' },
    source: { what: 'Jump between a side chat and its source', key: 'Alt+S' },
    next: { what: 'Next side chat', key: 'Alt+J' },
    prev: { what: 'Previous side chat', key: 'Alt+K' },
    nth: { what: 'Side chat by number, 1 to 9', key: 'Alt+1' },
    map: { what: 'Show or hide the list', key: 'Alt+M' },
    panel: { what: 'Close or reopen the panel', key: 'Alt+X' },
  };

  // Chrome on Windows and Linux: support.google.com/chrome/answer/157179, read 2026-12-26.
  // claude.ai publishes no list. These come from a third-party one (fastshortcuts.com), unverified, except Ctrl+B (seen live).
  const TAKEN = {
    Chrome:
      'Alt+D Alt+E Alt+F Alt+Home Alt+Enter Alt+ArrowLeft Alt+ArrowRight Alt+F4 Alt+Shift+A Alt+Shift+I Alt+Shift+N Alt+Shift+T ' +
      'Ctrl+A Ctrl+C Ctrl+D Ctrl+E Ctrl+F Ctrl+G Ctrl+H Ctrl+J Ctrl+L Ctrl+N Ctrl+O Ctrl+P Ctrl+R Ctrl+S Ctrl+T Ctrl+U Ctrl+V ' +
      'Ctrl+W Ctrl+X Ctrl+Y Ctrl+Z Ctrl+Shift+A Ctrl+Shift+B Ctrl+Shift+C Ctrl+Shift+D Ctrl+Shift+G Ctrl+Shift+H Ctrl+Shift+I ' +
      'Ctrl+Shift+J Ctrl+Shift+M Ctrl+Shift+N Ctrl+Shift+R Ctrl+Shift+T Ctrl+Shift+W Ctrl+Shift+Z',
    'claude.ai':
      'Ctrl+B Ctrl+K Ctrl+/ Ctrl+. Ctrl+Enter Ctrl+Shift+Enter Ctrl+Shift+O Ctrl+Shift+S Ctrl+Shift+; Ctrl+Shift+Backspace Ctrl+Shift+V',
  };

  const MODS = ['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'];

  // 'Alt+A' for a keydown event, or null while only Ctrl, Alt or Shift is held.
  function keyName(e) {
    if (!e.key || MODS.includes(e.key) || e.key === 'Dead') return null;
    let k = e.key;
    // Alt on a Mac, and some layouts, turn letters into signs. Fall back to the key's position then.
    const at = /^(?:Key|Digit)(.)$/.exec(e.code || '');
    if (at && (e.altKey || e.shiftKey) && !/^[a-z]$/i.test(k)) k = at[1];
    if (k === ' ') k = 'Space';
    if (k.length === 1) k = k.toUpperCase();
    return (e.ctrlKey ? 'Ctrl+' : '') + (e.metaKey ? 'Meta+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  }

  // Why this key cannot be used for `action`, or null. current: { add: 'Alt+A', ... }
  function keyProblem(name, action, current) {
    if (!/^(?:Ctrl\+|Meta\+|Alt\+)/.test(name)) return 'Start with Ctrl or Alt, e.g. Alt+A';
    if (action === 'nth' && !/\+[1-9]$/.test(name)) return 'End with a digit, e.g. Alt+1';
    for (const who in TAKEN) if (TAKEN[who].split(' ').includes(name)) return name + ' is used by ' + who;
    const other = actionFor(name, { ...current, [action]: '' });
    return other ? name + ' already does: ' + KEYS[other.id].what.toLowerCase() : null;
  }

  // What a key does: { id, n } or null. n is the digit pressed for 'nth'.
  function actionFor(name, keys) {
    if (!name) return null;
    const id = Object.keys(keys).find((k) => keys[k] === name);
    if (id && id !== 'nth') return { id };
    const digit = /^(.*\+)([1-9])$/.exec(name);
    if (digit && keys.nth && keys.nth.slice(0, -1) === digit[1]) return { id: 'nth', n: +digit[2] };
    return null;
  }

  const defaultKeys = () => Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, v.key]));

  // The person's own hotkeys win. A default that one of them already uses is left unset ('').
  function mergeKeys(own) {
    const keys = {};
    for (const id in KEYS) if (own && typeof own[id] === 'string') keys[id] = own[id];
    for (const id in KEYS) if (!(id in keys)) keys[id] = actionFor(KEYS[id].key, keys) ? '' : KEYS[id].key;
    return keys;
  }

  // 'Alt+1 to 9' for the numbered hotkey.
  const keyLabel = (id, keys) => (!keys[id] ? 'Not set' : id === 'nth' ? keys[id].slice(0, -1) + '1 to 9' : keys[id]);

  return { KEYS, TAKEN, keyName, keyProblem, actionFor, defaultKeys, mergeKeys, keyLabel };
});
