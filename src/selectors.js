// Everything Rabbit Hole assumes about claude.ai's page. Fix a broken item here, nowhere else.
//
// NONE of these was checked on the real site by us (verified: false). "seen" says where a name came
// from. For each item the options are tried in order and the first one that matches anything wins.
// Map panel > "Check this page" shows which options match right now.
(function (root) {
  const RH = (root.RH = root.RH || {});

  RH.SELECTORS = {
    messageBox: {
      what: 'Message box',
      verified: false,
      seen: 'option 1: notes of another extension author, Oct 2026',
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
    assistantMessage: {
      what: "Claude's answers",
      verified: false,
      seen: 'options 1 and 2: notes of another extension author, Oct 2026',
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
      verified: false,
      seen: 'option 1: notes of another extension author, Oct 2026',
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
      verified: false,
      seen: 'option 1: notes of another extension author, Oct 2026',
      css: ['[data-testid="chat-input-send"]', 'button[aria-label*="Send" i]'],
    },
    darkMode: {
      what: 'Dark mode mark (absent in light mode; the page colour is used first)',
      verified: false,
      seen: 'guess',
      css: ['html[data-mode="dark"]', 'html.dark', 'html[data-theme="dark"]'],
    },
  };

  // The address of a saved chat, and of a new one.
  RH.CHAT_PATH = /^\/(?:chat|task|cowork|project\/[\w-]+\/chat)\/[\w-]{8,}/;
  RH.NEW_CHAT_URL = 'https://claude.ai/new';
  RH.CHAT_ORIGIN = 'https://claude.ai';
  // Removed from the end of the tab title to name a chat.
  RH.TITLE_SUFFIX = /\s*[-|\\–—]\s*Claude\s*$/;
})(globalThis);
