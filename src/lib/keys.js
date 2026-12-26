// Hotkeys: defaults, display, matching, and known clashes.
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const KEYS = {
    add: { what: 'Add the selected text', key: 'Alt+A' },
    ask: { what: 'Ask about the passages', key: 'Alt+Q' },
    map: { what: 'Show or hide the map', key: 'Alt+M' },
  };

  // Chrome on Windows and Linux: support.google.com/chrome/answer/157179, read 2026-12-26.
  // claude.ai publishes no list. These come from a third-party one (fastshortcuts.com), unverified.
  const TAKEN = {
    Chrome:
      'Alt+D Alt+E Alt+F Alt+Home Alt+Enter Alt+ArrowLeft Alt+ArrowRight Alt+F4 Alt+Shift+A Alt+Shift+I Alt+Shift+N Alt+Shift+T ' +
      'Ctrl+A Ctrl+C Ctrl+D Ctrl+E Ctrl+F Ctrl+G Ctrl+H Ctrl+J Ctrl+L Ctrl+N Ctrl+O Ctrl+P Ctrl+R Ctrl+S Ctrl+T Ctrl+U Ctrl+V ' +
      'Ctrl+W Ctrl+X Ctrl+Y Ctrl+Z Ctrl+Shift+A Ctrl+Shift+B Ctrl+Shift+C Ctrl+Shift+D Ctrl+Shift+G Ctrl+Shift+H Ctrl+Shift+I ' +
      'Ctrl+Shift+J Ctrl+Shift+M Ctrl+Shift+N Ctrl+Shift+R Ctrl+Shift+T Ctrl+Shift+W Ctrl+Shift+Z',
    'claude.ai':
      'Ctrl+K Ctrl+/ Ctrl+. Ctrl+Enter Ctrl+Shift+Enter Ctrl+Shift+O Ctrl+Shift+S Ctrl+Shift+; Ctrl+Shift+Backspace Ctrl+Shift+V',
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

  // Why this key cannot be used for `action`, or null. current: { add, ask, map }
  function keyProblem(name, action, current) {
    if (!/^(?:Ctrl\+|Meta\+|Alt\+)/.test(name)) return 'Start with Ctrl or Alt, e.g. Alt+A';
    for (const who in TAKEN) if (TAKEN[who].split(' ').includes(name)) return name + ' is used by ' + who;
    for (const other in current) {
      if (other !== action && current[other] === name) return name + ' already does: ' + KEYS[other].what.toLowerCase();
    }
    return null;
  }

  const defaultKeys = () => Object.fromEntries(Object.entries(KEYS).map(([k, v]) => [k, v.key]));

  return { KEYS, TAKEN, keyName, keyProblem, defaultKeys };
});
