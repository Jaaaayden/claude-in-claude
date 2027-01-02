// Everything Rabbit Hole assumes about claude.ai's page. Fix a broken item here, nowhere else.
//
// verified: the day option 1 was seen on the real, signed-in site, or false. "seen" says where the
// other names came from. When claude.ai changes, put the new name first and its date there. For each item the options are
// tried in order and the first one that matches anything wins.
// List > Options > "Check this page" shows which options match right now.
(function (root) {
  const RH = (root.RH = root.RH || {});

  RH.SELECTORS = {
    messageBox: {
      what: 'Message box',
      verified: '2026-12-27',
      seen: 'option 1 live; the rest are guesses',
      css: [
        '[data-testid="chat-input"][contenteditable="true"]',
        '[data-testid="chat-input"] [contenteditable="true"]',
        'div.ProseMirror[contenteditable="true"]',
        'fieldset [contenteditable="true"]',
        '[role="textbox"][contenteditable="true"]',
        'main [contenteditable="true"]',
        'main textarea',
      ],
    },
    projectBox: {
      what: "Message box on a project's own page",
      absent: true,
      verified: false,
      seen: 'never seen: hoped to be the same as in a chat. Kept strict, since that page may have other text fields, e.g. its instructions',
      css: ['[data-testid="chat-input"][contenteditable="true"]', '[data-testid="chat-input"] [contenteditable="true"]', 'div.ProseMirror[contenteditable="true"]'],
    },
    assistantMessage: {
      what: "Claude's answers",
      verified: '2026-12-27',
      seen: 'option 1 live, also with data-turn-key; the rest from other extensions',
      css: [
        '[data-testid="assistant-message"]',
        '.font-claude-response',
        '[data-perf-row="assistant"]',
        '[data-is-streaming]',
        '.font-claude-message',
      ],
    },
    userMessage: {
      what: 'Your messages',
      verified: '2026-12-27',
      seen: 'option 1 live; the rest are guesses',
      css: ['[data-testid="user-message"]', '[data-perf-row="human"]', '.font-user-message'],
    },
    composer: {
      what: 'Frame around the message box (kept uncovered)',
      verified: false,
      seen: 'guess',
      css: ['fieldset:has([contenteditable="true"])', 'form:has([contenteditable="true"])'],
    },
    sendButton: {
      what: 'Send button (kept uncovered, never pressed)',
      verified: '2026-12-27',
      seen: 'option 1 live, there only while the box holds text',
      css: ['[data-testid="chat-input-send"]', 'button[aria-label*="Send" i]'],
    },
    modelPicker: {
      what: 'Model picker (only its text is read)',
      verified: '2026-12-27',
      seen: 'option 1 live, labelled "Model: Opus 5.6 High"; the rest are guesses',
      css: [
        '[data-testid="model-selector-dropdown"]',
        'button[data-testid*="model" i]',
        'button[aria-label*="model" i]',
        'button[aria-haspopup="menu"]:is([id*="model" i], [class*="model" i])',
      ],
    },
    answering: {
      what: 'Claude is answering (absent otherwise)',
      absent: true,
      verified: '2026-12-27',
      seen: 'all three live, from 0.8 s after Send to the end',
      css: ['[data-testid="assistant-message"][data-is-streaming="true"]', '[data-testid="chat-input-stop"]', 'button[aria-label^="Stop" i]'],
    },
    column: {
      what: 'Chat column (slides aside when the panel opens)',
      verified: false,
      seen: 'guess',
      css: ['main', '#main-content', '[role="main"]'],
    },
    listLink: {
      what: "Chats in Claude's own list (side chats get a line there)",
      absent: true,
      verified: '2026-12-30',
      seen: 'live: side chats in the sidebar get their line',
      css: ['a[href*="/chat/"], a[href*="/task/"], a[href*="/cowork/"]'],
    },
    darkMode: {
      what: 'Dark mode mark (absent in light mode; the page colour is used first)',
      absent: true,
      verified: false,
      seen: 'guess',
      css: ['html[data-mode="dark"]', 'html.dark', 'html[data-theme="dark"]'],
    },
  };

  // Hidden inside our panel, where a second sidebar only takes room. Every option is applied, never to
  // anything that holds the message box, the model picker or an answer.
  RH.HIDE_IN_PANEL = {
    what: 'Sidebar and its button',
    verified: '2026-12-27',
    seen: 'option 1 live. The sidebar itself was 0 wide in a 420 px frame, so the rest only matter in a wide panel',
    css: [
      '[data-testid="sidebar-compact-trigger"]',
      'nav[aria-label="Sidebar" i]',
      '[data-testid="sidebar"]',
      'nav:has(a[href="/new"])',
      'aside:has(a[href="/new"])',
    ],
    keep: ['[contenteditable="true"]', '[data-testid="model-selector-dropdown"]', '[data-testid="assistant-message"]', 'main'],
  };

  // What trim.js takes away inside our panel, where every line counts. Nothing here names a class of
  // claude.ai: on a new chat it looks at what stands around the message box, and leaves alone whatever it
  // does not recognise.
  RH.TRIM = {
    what: 'Top bar, greeting, recent artifacts and decoration, in our panel only',
    verified: false,
    seen: 'the three buttons live, 2026-12-27; the new-chat screen from a screenshot, 2026-12-28',
    bar: ['[data-testid="chat-title-menu"]', '[data-testid="side-panel-toggle"]', '[data-testid="sidebar-compact-trigger"]'],
    // Never hidden, nor anything that holds one of these.
    keep: [
      '[contenteditable="true"]', 'textarea', '[data-testid="model-selector-dropdown"]', '[data-testid^="chat-input"]', '[data-testid="assistant-message"]',
      '[data-testid="user-message"]', '[role="alert"]', '[role="alertdialog"]', '[role="dialog"]', '[role="menu"]', '[role="listbox"]', '[role="status"]:not(:empty)', '[aria-live]:not(:empty)',
    ],
    // A card with only this to say waits until it says more (from a screenshot, 2026-12-30).
    loading: /^loading\W*$/i,
    // A short text with one of these words may be a notice, e.g. "Limit reached, resets at 3 pm".
    notice: /limit|upgrade|reset|error|wrong|fail|unavailable|unable|couldn|can['\u2019]?t|cannot|try again|offline|warning|expired|sign in|log in|\busage\b/i,
  };

  // The first line of every answer, for screen readers only: "Claude responded: ..." (live, 2026-12-27).
  RH.HIDDEN_LEAD = /^\s*(?:Claude responded|You said)\b/i;

  // The first words on the buttons of claude.ai's own bar on a selection (live, 2026-12-30, from screenshots).
  RH.SELECTION_BAR = /^(Reply|Read aloud)\b/i;

  // The address of a saved chat, and of a new one.
  RH.CHAT_PATH = /^\/(?:chat|task|cowork|project\/[\w-]+\/chat)\/[\w-]{8,}/;
  RH.NEW_CHAT_URL = 'https://claude.ai/new';
  RH.CHAT_ORIGIN = 'https://claude.ai';
  // Removed from the end of the tab title to name a chat.
  RH.TITLE_SUFFIX = /\s*[-|\\–—]\s*Claude\s*$/;
})(globalThis);
