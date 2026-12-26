# Rabbit Hole

Pick lines from a Claude answer, ask about them in a small side window, and keep a map of where you went.
Example: from one study guide, open a window for algebra and one for geometry, then close each once it makes sense.

You press Send. The extension only opens windows and fills in the message box.

## Load it

1. Open `chrome://extensions` and turn on Developer mode.
2. Click "Load unpacked" and choose this folder.
3. Reload any claude.ai tab that was already open.

## Use it

| Key | Does |
|---|---|
| Alt+A | Adds the selected text, e.g. one line from Algebra and one from Geometry |
| Alt+Q | Asks one question about everything added, or about the selection |
| Alt+M | Shows or hides the map (the toolbar button does the same) |

In the map: arrows move, Enter goes to a window or reopens it, J jumps to the source passage, U marks it understood
and closes the window, Del twice removes it from the map (the chat itself stays on claude.ai).

Change the three hotkeys under Map > Hotkeys.

## When claude.ai changes

Map > "Check this page" lists what was found and what was not. Fix the line in `src/selectors.js`, then reload the
extension and the page. **No selector has been checked on the real site yet.**

## Permissions

- `storage`: keeps the map, picked passages and hotkeys on this computer.
- `https://claude.ai/*` (content script): reads the passages you pick and fills the message box.

## Limits

- Text only: images and files are not carried along.
- Text inside an embedded frame, such as some artifacts, cannot be picked.
- An incognito chat has no saved address, so it cannot be reopened.
- A passage that changed, or that appears twice, is reported and not jumped to.
- The panel can cover part of an answer in a small window; Esc closes it.

## Tests

    npm install
    npm test        # parts that need no browser
    npm run e2e     # the extension in Chromium on a mock chat, with no network

The end-to-end run uses Playwright's Chromium, or the one named in `CHROMIUM`. Screenshots go to `test/out`.
