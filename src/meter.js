// Measures the chat on this page for the savings estimate: how long each question and answer is, and
// which model answered. Only sizes leave the page. Used by the page itself and by our panel's frames.
(function () {
  const RH = globalThis.RH;
  if (!RH.ROLE) return;
  const page = RH.page;
  const WAIT = 1200; // ms from a change to reading the page

  // send({ url, model, turns }) resolves with { known }: is this chat on the map?
  RH.makeMeter = function (send) {
    const texts = new WeakMap(); // message element -> [length of its raw text, its text]
    let live = false; // an answer was seen being written since the last reading
    let sent = ''; // what was sent last, for a chat on the map
    let due = 0;
    let chat = null;

    function read(el) {
      const n = el.textContent.length;
      const old = texts.get(el);
      if (old && old[0] === n) return old[1];
      const text = page.textIn(el);
      texts.set(el, [n, text]);
      return text;
    }

    async function measure() {
      due = 0;
      if (page.answering() || !RH.chatKey(location.href, RH.CHAT_PATH)) return;
      const list = page.messages();
      if (!list.length) return;
      const turns = RH.turnsOf(list.map((m) => ({ role: m.role, text: read(m.el) })), live);
      const now = location.pathname + JSON.stringify(turns.map((t) => [t.k, t.q, t.a]));
      if (!turns.length || now === sent) return;
      const out = await send({ url: location.href, model: page.modelName(), turns });
      if (!out || !out.known) return; // sent again once this chat is on the map
      sent = now;
      live = false;
    }

    return {
      // Call when the page changed, or the map did.
      stir() {
        const key = RH.chatKey(location.href, RH.CHAT_PATH);
        if (key !== chat) {
          if (chat) live = false; // another chat, not a new one that just got its address
          chat = key;
        }
        if (page.answering()) live = true;
        if (!due) due = setTimeout(() => measure().catch(() => {}), WAIT);
      },
    };
  };
})();
