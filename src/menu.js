// One menu at a time, by the button it belongs to. Each box has one, and so have the list and the text on the page.
(function () {
  const RH = globalThis.RH;
  if (RH.ROLE !== 'top') return;
  const { h } = RH;

  // layer: the panel, which it stays inside. changed(): it opened or closed.
  RH.makeMenu = function (layer, changed) {
    let menu = null; // { id, what, el, button }

    function close(back) {
      if (!menu) return false;
      const { el, button } = menu;
      const inside = el.contains(el.getRootNode().activeElement);
      menu = null;
      RH.motion.leave(el, 'translateY(-4px) scale(.97)', 130, () => el.remove());
      button.setAttribute('aria-expanded', 'false');
      if (back && inside) button.focus();
      changed();
      return true;
    }
    // what: its name, id: whose it is. The same again closes it.
    // groups: [[name, label, hotkey, action, title, small text]] each, with a line between two groups.
    // start: lined up on the left, as for text. The keys stay where they are then: somebody may be typing.
    function open(button, what, id, groups, { label: called = 'More', hint, start = false } = {}) {
      if (menu && menu.id === id && menu.what === what) return close(true);
      close();
      const el = h('div', { class: 'menu', role: 'menu', 'aria-label': called }, groups.map((items) => items.filter(Boolean)).filter((items) => items.length).flatMap((items, i) => [
        i ? h('hr') : null,
        ...items.map(([name, label, key, go, title, small]) =>
          h('button', { role: 'menuitem', 'data-do': name, title: title || '', onclick: () => (close(true), go()) }, h('span', {}, label, small ? h('small', {}, small) : ''), key ? h('kbd', {}, key) : '')),
      ]), hint ? h('p', { class: 'hint' }, hint) : null);
      layer.append(el);
      const home = layer.getBoundingClientRect();
      const at = RH.placeBy(button.getBoundingClientRect(), { width: el.offsetWidth, height: el.offsetHeight }, RH.inside(home), 4, start);
      Object.assign(el.style, { left: at.left - home.left + 'px', top: at.top - home.top + 'px', maxHeight: at.height + 'px', transformOrigin: at.origin });
      menu = { id, what, el, button };
      button.setAttribute('aria-expanded', 'true');
      RH.motion.play(el, [{ transform: 'translateY(-4px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200);
      if (!start) el.querySelector('button').focus();
      changed();
    }

    // Keys inside it. Returns true when it used the key.
    function key(e) {
      if (!menu) return false;
      const items = [...menu.el.querySelectorAll('[role=menuitem]')];
      const i = items.indexOf(e.composedPath()[0]);
      const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
      if (to !== undefined) items.at(to % items.length).focus();
      else if (e.key === 'Escape' || e.key === 'Tab') close(true);
      else return false;
      return true;
    }

    // A click elsewhere closes it, also one on the page. Its own button does that itself.
    addEventListener('pointerdown', (e) => {
      if (!menu) return;
      const path = e.composedPath();
      if (!path.includes(menu.el) && !path.includes(menu.button)) close();
    }, true);

    return {
      open, close, key,
      el: () => menu && menu.el,
      now: () => menu,
      is: (what, id) => !!menu && menu.what === what && menu.id === id,
    };
  };
})();
