// Where this script is running. RH.ROLE is
//   'top'   the claude.ai page in a tab or window
//   'side'  a claude.ai page inside our own panel
//   ''      any other frame: every later file then does nothing
// Same extension, same origin: the two talk by plain function calls, which the page cannot see.
(function (root) {
  const RH = (root.RH = root.RH || {});
  RH.HOST = 'rabbit-hole-panel';
  RH.ROLE = window === top ? 'top' : '';
  try {
    const home = window !== top && parent === top && frameElement && frameElement.getRootNode().host;
    if (home && home.localName === RH.HOST) RH.ROLE = 'side';
  } catch {
    // A frame of another site around us: not ours.
  }
})(globalThis);
