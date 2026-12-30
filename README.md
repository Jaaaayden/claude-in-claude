# Rabbit Hole

Pick lines from a Claude answer, ask about them in a side chat beside the page, and jump back and forth.
Example: from one study guide, open a side chat for algebra and one for geometry, then put each away once it makes sense.

The side chats are real claude.ai chats, so the model picker in the panel is Claude's own. You press Send. The
extension only opens chats and fills in message boxes.

## Load it

1. Open `chrome://extensions` and turn on Developer mode.
2. Click "Load unpacked" and choose this folder. Coming from an older version: press the reload arrow on its card, and your side chats stay.
3. Reload any claude.ai tab that was already open.

## Use it

1. Select text in an answer and click "Ask on the side".
2. Type the question and press Enter. A side chat opens in a box beside the main text, filled in. "What Claude gets to
   read" says how much goes along, from just the selection to the whole chat, and outlines it on the page.
3. Press Send there. Pick another model first if you like, e.g. Haiku for a quick definition.

Ask about something else and a second box opens with it. Up to four show at once: in two columns when the window is
wide enough, else stacked. The main text moves to the left.

- **The row on top**: every side chat of this conversation. The framed ones are on show. Click one to open it, or to
  close the one in use.
- **Numbers in the main chat**: click one to open its side chat, again to close it.
- **Bell**: an answer came in while you were elsewhere, e.g. in another box. Three dots: still answering. It goes away
  once you look.
- **Source**: jumps to the lines a side chat is about. "Back to side chat" or Alt+S brings you back.
- **Use in main chat**: puts what you selected in the side chat into the main chat's message box, below anything you
  already typed. With nothing selected it offers the last answer, or a short summary: that fills the side chat's box with
  a request for about 3 lines, you press Send there, and one click brings the summary over. If you are typing in the
  main box or went to another chat meanwhile, nothing is put in: a message has the text for you.
- **... menu**: mark it as done, add from another side chat, show only this one, open it in its own window, or remove it
  from the list.
- **Messages**: at the bottom of the main text, e.g. "Removed ... Undo". They never cover an open menu.
- **Space between them**: drag to resize, double-click to even out. The left edge sets the width of the whole part;
  double-click it to fill the free space again. Sizes are remembered.
- **Stack / side by side**: the button in the row on top, when both fit.
- **List**: all side chats, also those of other conversations, with search. Arrows move, Enter opens, J goes to the
  source, D marks it as done, Del removes it and Undo or Ctrl+Z brings it back (the chat itself stays on claude.ai).

### Keep side chats in a project

Side chats are normal chats. If you like, each main chat gets a Claude project of its own, named after it, e.g. "Math
study guide": List > "New ones are normal chats" > "One per main chat". Then:

1. Your first side question in a chat opens Claude's page for a new project in the panel, with the name filled in.
2. Turn off "Project coordinator" there and press Create. The question then goes into the new project, and later side
   chats of that chat start in it. A project with a coordinator is a conversation of its own and cannot hold chats: if
   you make one, the question goes to a normal chat.

"Use normal chats" there skips it for that chat. List > "New ones start in ..." changes it later. Rabbit Hole never presses
Create. If it does not know the page, you type the name yourself.

The main chat goes in by hand: "..." next to its name in Claude, then "Add to project".

Or use one project for all chats, also with the coordinator off:

1. In Claude, open Projects and make a new one, e.g. "Side chats". Leave its instructions and files empty, or Claude reads
   them in every side chat.
2. On its page click "Use this project". Or paste its link there.

The same place shows which project is used, and turns it off. If its page has no message box, or it was deleted, the side
chat starts as a normal chat and says so. Side chats you already have stay where they are.

| Key | Does |
|---|---|
| Alt+Q | Asks about the selection, or about everything picked, in a new side chat |
| Alt+A | Picks the selected text for later, e.g. one line from Algebra and one from Geometry |
| Alt+W | Adds it to a side chat you have, e.g. one more line for Geometry |
| Alt+L | Links another side chat into this one: its passages, or its latest answer |
| Alt+B | "Use in main chat": what is selected in a side chat, or the choice of answer or summary |
| Alt+S | Jumps between a side chat and its source passage |
| Alt+J, Alt+K | Next and previous side chat |
| Alt+1 to 9 | Opens the side chat with that number |
| Alt+M | Shows or hides the list (also in the toolbar popup) |
| Alt+X | Closes or reopens them all |

They also work while you type in a side chat. Change them under List > Hotkeys.

## When claude.ai changes

List > "Check this page" shows what was found and what was not. Fix the line in `src/selectors.js`, then reload the
extension and the page. The date beside each entry says when it was last seen on the real site.

If claude.ai ever refuses to load inside a frame, side chats open in small windows instead.

## Permissions

- `storage`: keeps the map, picked passages, hotkeys, layout and the chosen project on this computer.
- `https://claude.ai/*` (content script): reads the passages you pick and fills the message box. It also runs in
  frames, for the chats in the panel; in any other frame it does nothing.

## Limits

- Text only: images and files are not carried along.
- Side chats are chats of your account, so Claude lists them. Whether it also lists those of a project in Recents was not
  checked: one user report of June 2026 says so.
- The project page was never seen by this code's author. What it expects there is `projectBox` in `src/selectors.js`,
  and `projectName` for the page of a new project.
- The side chats on show stay loaded, and at least three; an older one loads again when you open it.
- A passage that changed, or that appears twice, is reported and not jumped to.
- "The whole chat so far" takes up to about 40,000 characters, the newest first. In a long chat it scrolls through once
  to read what claude.ai keeps off the page, and says so if it did not get everything.
- A side chat in a window of its own cannot show the bell, nor tell when a summary is ready: use "Last answer" then.
- Chrome does not draw a window that is minimized or covered. If its newest answer cannot be read then, it says so.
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
