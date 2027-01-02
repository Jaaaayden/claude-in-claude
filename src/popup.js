// The toolbar button's popup: what side chats saved, and a way to their list.
(async function () {
  const RH = globalThis.RH;
  const $ = (id) => document.getElementById(id);
  const { meter = RH.emptyMeter(), tree } = await chrome.storage.local.get(['meter', 'tree']);

  // The chat on screen, if this tab is claude.ai. Other sites have no content script to answer.
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const at = tab && (await chrome.tabs.sendMessage(tab.id, { op: 'where' }, { frameId: 0 }).catch(() => null));
  const only = at && at.self && tree ? RH.rootOf(tree, at.self) : null;

  const signed = (x) => (x < 0 ? '\u2212' : '') + RH.money(x);
  function show(id) {
    const s = RH.savings(meter, id);
    $('one').setAttribute('aria-pressed', String(!!id));
    $('all').setAttribute('aria-pressed', String(!id));
    const priced = s.questions - s.unpriced;
    const more = s.dollars < 0;
    $('big').className = !priced ? 'none' : more ? '' : 'good';
    $('big').textContent = priced ? RH.money(s.dollars) + (more ? ' more' : ' saved') : 'Nothing saved yet';
    const many = s.questions === 1 ? '1 side question' : s.questions + ' side questions';
    $('sub').textContent = priced
      ? 'About ' + RH.short(s.tokens) + (s.tokens < 0 ? ' more' : ' fewer') + ' tokens over ' + many
      : s.questions ? many + ', on a model without a known price' : 'Select text in an answer on claude.ai, then click \u201cAsk on the side\u201d';
    $('parts').hidden = !priced;
    for (const k of ['model', 'shorter', 'clean']) $(k).textContent = signed(s[k]);
    $('kept').textContent = RH.short(s.kept) + ' tokens stayed out, so it fills up later';
    $('note').textContent = 'Estimate against asking in the main chat, at API prices of ' + RH.PRICES_FROM + '. Your Claude plan is not billed this way.'
      + (priced && s.unpriced ? ' ' + s.unpriced + ' left out: model without a known price.' : '');
  }
  $('pick').hidden = !only;
  $('one').onclick = () => show(only);
  $('all').onclick = () => show(null);
  show(only && meter.side.some((r) => r.root === only) ? only : null);

  $('list').hidden = !at;
  $('list').onclick = () => {
    chrome.tabs.sendMessage(tab.id, { op: 'toggle-map' }, { frameId: 0 }).catch(() => {});
    close();
  };
})();
