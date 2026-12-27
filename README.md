# Rabbit Hole

Pick lines from a Claude answer, ask about them in a side chat beside the page, and jump back and forth.
Example: from one study guide, open a side chat for algebra and one for geometry, then put each away once it makes sense.

The side chats are real claude.ai chats, so the model picker in the panel is Claude's own. You press Send. The
extension only opens chats and fills in message boxes.

## Load it

1. Open `chrome://extensions` and turn on Developer mode.
2. Click "Load unpacked" and choose this folder. Coming from 0.1: press the reload arrow on its card, and your map stays.
3. Reload any claude.ai tab that was already open.

## Use it

| Key | Does |
|---|---|
| Alt+A | Picks the selected text, e.g. one line from Algebra and one from Geometry |
| Alt+Q | Asks one question about everything picked, or about the selection, in a new side chat |
| Alt+W | Adds it to a side chat that is already open, e.g. one more line for Geometry |
| Alt+L | Links another side chat into this one: its passages, or its latest answer |
| Alt+B | Brings the text selected in a side chat back to the main chat's message box |
| Alt+S | Jumps between a side chat and its source passage |
| Alt+J, Alt+K | Next and previous side chat |
| Alt+1 to 9 | Opens the side chat with that number |
| Alt+M | Shows or hides the list (the toolbar button does the same) |
| Alt+X | Closes or reopens the panel |

They also work while you type in a side chat. Change them under List > Hotkeys.

- **Markers**: a number beside each source passage opens its side chat; point at it to see the question.
- **Panel**: drag its left edge to resize. The path above the chat, e.g. Guide > Algebra > Half of b, goes up a level.
- **List**: the side chats of the conversation on screen. "All conversations" shows every one, with search.
- **In the list**: arrows move, Enter opens, J goes to the source, U marks it understood, Del twice removes it (the
  chat itself stays on claude.ai).

## When claude.ai changes

List > "Check this page" shows what was found and what was not. Fix the line in `src/selectors.js`, then reload the
extension and the page. The date beside each entry says when it was last seen on the real site.

If claude.ai ever refuses to load inside a frame, side chats open in small windows instead.

## Permissions

- `storage`: keeps the map, picked passages, hotkeys and panel width on this computer.
- `https://claude.ai/*` (content script): reads the passages you pick and fills the message box. It also runs in
  frames, for the chats in the panel; in any other frame it does nothing.

## Limits

- Text only: images and files are not carried along.
- Side chats show up in Claude's own Recents.
- Three side chats stay loaded; an older one loads again when you open it.
- A passage that changed, or that appears twice, is reported and not jumped to.
- An unsent question is stored and taken out of the box when its side chat is put away, because claude.ai would show
  it in your next new chat. Text of your own is never taken out.

## For other parts of the extension

`src/lib/usage.js` documents what is stored about each side chat (time, seed length, context mode, model) and how to
read it: `RH.usageRows(tree)`.

## What it saved

The toolbar button shows what side chats saved against asking the same questions in the main chat,
for this chat or for all. It is an estimate at API prices: a Claude plan is not billed this way.

- **Side chat's model**: e.g. Haiku answered instead of Opus.
- **Main chat not reread**: the main chat's text was not sent again with each side question.
- **Main chat kept clean**: later main questions do not carry the side answers.

It counts about 2.7 characters per token (3.5 before model 4.7) and charges text already in a chat at
the cached price. Files, web results and hidden thinking are not seen. A saving can be below zero, e.g.
an Opus side chat from a short Haiku chat. Only sizes are stored, never text. Prices are in
`src/lib/savings.js`, with their date.

## Tests

    npm install
    npm test        # parts that need no browser
    npm run e2e     # the extension in Chromium on a mock chat, with no network

The end-to-end run uses Playwright's Chromium, or the one named in `CHROMIUM`. Screenshots go to `test/out`.
