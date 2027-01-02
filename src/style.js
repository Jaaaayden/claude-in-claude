// The panel's look. It lives in a shadow root, so it neither reads nor changes the page's styles.
(globalThis.RH = globalThis.RH || {}).STYLE = `
:host {
  all: initial;
  --bg: #fffefb; --ink: #23211d; --soft: #6b675e; --line: #e2ddd1; --hover: #f3efe5; --field: #ffffff; --deep: #f1ede3;
  --mark: #f0b414; --mark-soft: rgba(240, 180, 20, .22); --focus: #9a6700; --go: #23211d; --go-ink: #fffefb;
  --open: #1a7f5a; --ready: #dff1e6; --bad: #b3261e; --edge: #c9b98a; --shadow: 0 8px 28px rgba(60, 50, 20, .16), 0 1px 3px rgba(60, 50, 20, .1); --dim: rgba(40, 34, 20, .26);
}
:host(.dark) {
  --bg: #2b2a27; --ink: #f1eee6; --soft: #b0aa9d; --line: #45423b; --hover: #38362f; --field: #1f1e1c; --deep: #1b1a18;
  --mark-soft: rgba(240, 180, 20, .2); --focus: #f0b414; --go: #f1eee6; --go-ink: #23211d;
  --open: #6fcf9f; --ready: #22392e; --bad: #ff9a90; --edge: #7d6a34; --shadow: 0 8px 28px rgba(0, 0, 0, .5); --dim: rgba(0, 0, 0, .5);
}
.dock, .notes, .panel, .scrim { font: 14px/1.45 ui-sans-serif, system-ui, "Segoe UI", sans-serif; color: var(--ink); text-align: left; }
* { box-sizing: border-box; }
/* Our own parts only: a frame keeps the scheme of its page. */
.dock, .notes, .bar, .strip, .list, .menu { color-scheme: light; }
:host(.dark) :is(.dock, .notes, .bar, .strip, .list, .menu) { color-scheme: dark; }
.body, .rows, .menu, textarea { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--ink) 30%, transparent) transparent; }
[hidden] { display: none !important; }
button {
  font: inherit; font-size: 13px; color: var(--ink); background: transparent; border: 1px solid var(--line);
  border-radius: 8px; padding: 4px 10px; cursor: pointer;
}
button:hover { background: var(--hover); }
button.go { background: var(--go); color: var(--go-ink); border-color: var(--go); font-weight: 600; padding: 6px 14px; }
button.go:disabled { opacity: .55; cursor: default; }
button.plain { border-color: transparent; color: var(--soft); }
button.icon { border-color: transparent; width: 28px; height: 28px; padding: 0; font-size: 17px; line-height: 1; color: var(--soft); flex: none; }
button kbd { margin-left: 6px; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
kbd { font: 600 11px/1 ui-monospace, Consolas, monospace; border: 1px solid var(--line); border-radius: 4px; padding: 2px 5px; background: var(--field); white-space: nowrap; }
.grow { flex: 1; }
.hint { color: var(--soft); font-size: 13px; margin: 0; }
.num {
  flex: none; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: var(--mark-soft); color: var(--ink);
  font-size: 11.5px; font-weight: 650; line-height: 20px; text-align: center;
}
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 9px 14px; border-top: 1px solid var(--line); flex: none; }

/* the panel: a section of the window, flush with its edge */
.panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147482500; }
.sheet { position: absolute; inset: 0; background: var(--deep); border-left: 1px solid var(--line); transform-origin: 0 0; }
.over .sheet { box-shadow: var(--shadow); }
.inner { position: absolute; inset: 0 0 0 1px; transform-origin: 0 0; overflow: hidden; display: flex; flex-direction: column; }
.bar { display: flex; align-items: center; gap: 2px; height: 40px; padding: 0 6px; flex: none; }
.tabs { position: relative; flex: 1; display: flex; gap: 4px; min-width: 0; overflow-x: auto; scrollbar-width: none; padding: 3px; }
.tab { display: flex; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 84px; max-width: 180px; border-color: transparent; padding: 3px 9px 3px 4px; color: var(--soft); }
.tab .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tab.up { background: var(--bg); color: var(--ink); border-color: var(--line); }
.tab.up .num { background: var(--mark); color: #2a2205; }
.tab[aria-current=true] { font-weight: 600; }
.dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--open); }
.tab.busy .dot { background: var(--soft); }
.works { display: inline-flex; gap: 3px; flex: none; padding: 0 2px; }
.works i { width: 4px; height: 4px; border-radius: 50%; background: var(--soft); }
.bell { display: grid; place-items: center; flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--open); color: var(--bg); }
.bell svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; transform-origin: 50% 15%; }
.tabs, .rows { isolation: isolate; }
.ghost { position: absolute; z-index: -1; overflow: hidden; pointer-events: none; transform-origin: 50% 0; }
.ghost > * { width: 100%; max-width: none; }
.tool { display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex: none; width: 28px; height: 26px; padding: 0; border-color: transparent; color: var(--soft); }
.tool:hover, .tool[aria-pressed=true], .tool[aria-expanded=true] { background: var(--hover); color: var(--ink); }
.tool.wide { width: auto; padding: 0 8px 0 6px; }
.tool svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.tool[data-do=more] svg { stroke-width: 2.4; }
.strip { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: var(--mark-soft); flex: none; white-space: nowrap; }
.strip { container-type: inline-size; } @container (max-width: 420px) { .strip kbd { display: none; } }
.strip button { background: var(--bg); }
.strip button.plain { background: none; padding: 4px 6px; }
.strip .count { background: none; color: var(--ink); padding: 4px 6px; font-weight: 600; }
.stage { position: relative; flex: 1; min-height: 0; margin: 0 3px 3px; overflow: hidden; }
.stage.off { position: absolute; inset: 40px 0 0; visibility: hidden; z-index: -1; }
.grip { position: absolute; z-index: 5; left: -5px; top: 0; bottom: 0; width: 11px; cursor: ew-resize; touch-action: none; }
.grip::after, .divider::after { content: ""; position: absolute; border-radius: 2px; background: var(--soft); opacity: 0; }
.grip::after { left: 4px; top: calc(50% - 20px); width: 4px; height: 40px; }
.grip:hover::after, .grip:focus-visible::after, .sizing .grip::after { opacity: .7; }
.scrim { position: fixed; inset: 0; z-index: 2147482400; background: var(--dim); border: 0; border-radius: 0; padding: 0; cursor: pointer; }
.scrim:hover { background: var(--dim); }
.scrim span { position: absolute; top: 50%; left: 50%; translate: -50% -50%; writing-mode: vertical-rl; background: var(--bg); color: var(--ink); border-radius: 10px; padding: 12px 6px; font-weight: 600; white-space: nowrap; }

/* the side chats in it */
.pane { position: absolute; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: 11px; visibility: hidden; transform-origin: 0 0; overflow: hidden; }
.pane { container-type: inline-size; }
.pane.on { visibility: inherit; z-index: 1; }
.pane.leaving { visibility: inherit; pointer-events: none; }
.pane.at { border-color: var(--edge); }
.head2 { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 2px 0 7px; flex: none; user-select: none; }
.pane.at > .head2 { background: var(--hover); }
.pane.new > .head2 { background: var(--ready); }
.pane.at > .head2 .num { background: var(--mark); color: #2a2205; }
.tool.use { border-color: var(--line); padding: 0 9px; font-size: 12.5px; color: var(--ink); }
.tool.use.hot { background: var(--mark); border-color: var(--mark); color: #2a2205; font-weight: 600; }
@container (max-width: 460px) { .head2 .tool.wide:not(.use) span { display: none; } .head2 .tool.wide:not(.use) { width: 28px; padding: 0; } }
.path { flex: 1; display: flex; align-items: baseline; gap: 5px; min-width: 0; font-size: 13px; white-space: nowrap; color: var(--soft); }
.path button { border: 0; padding: 0; color: var(--soft); border-radius: 3px; overflow: hidden; text-overflow: ellipsis; flex: 0 2 auto; min-width: 24px; }
.path button:hover { background: none; color: var(--ink); text-decoration: underline; }
.path b { font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 32px; }
.pbody { position: relative; flex: 1; min-height: 0; border-top: 1px solid var(--line); }
.frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--bg); }
.sizing .frame { pointer-events: none; }
.notice { position: absolute; inset: 0; z-index: 2; background: var(--bg); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; color: var(--soft); }
.notice p { margin: 0; }
.notice .more { display: flex; gap: 8px; }
.pulse { width: 28px; height: 28px; border-radius: 50%; background: var(--mark); opacity: .5; }
.divider { position: absolute; z-index: 3; touch-action: none; }
.divider.v { width: 11px; margin-left: -5px; cursor: ew-resize; }
.divider.h { height: 11px; margin-top: -5px; cursor: ns-resize; }
.divider.v::after { left: 4px; top: calc(50% - 20px); width: 4px; height: 40px; }
.divider.h::after { top: 4px; left: calc(50% - 20px); height: 4px; width: 40px; }
.divider:hover::after, .divider:focus-visible::after { opacity: .7; }
.menu { position: absolute; z-index: 6; overflow: auto; display: grid; min-width: 230px; padding: 5px; background: var(--bg); border: 1px solid var(--line); border-radius: 11px; box-shadow: var(--shadow); transform-origin: 100% 0; }
.on-text { position: fixed; inset: 0; z-index: 2147482900; pointer-events: none; font: 14px/1.45 ui-sans-serif, system-ui, "Segoe UI", sans-serif; color: var(--ink); text-align: left; }
.on-text .menu { pointer-events: auto; max-width: 320px; grid-template-columns: minmax(0, 1fr); }
.on-text .menu small { overflow: hidden; text-overflow: ellipsis; }
.on-text .menu span { min-width: 0; }
.menu button { display: flex; align-items: center; gap: 12px; border-color: transparent; padding: 7px 9px; text-align: left; }
.menu button span { flex: 1; }
.menu button { white-space: nowrap; }
.menu button:focus { background: var(--hover); }
.menu small { display: block; color: var(--soft); font-size: 12px; }
.menu .hint { padding: 6px 9px 5px; margin-top: 4px; border-top: 1px solid var(--line); font-size: 12px; }
.menu hr { width: calc(100% - 18px); margin: 4px 9px; border: 0; border-top: 1px solid var(--line); }
.menu [data-do=remove] { color: var(--bad); }

/* the list */
.list { flex: 1; min-height: 0; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: 11px; margin: 0 6px 6px; overflow: hidden; }
.list .top { padding: 10px 12px 6px; flex: none; }
.scope { display: flex; background: var(--hover); border-radius: 9px; padding: 2px; }
.scope button { flex: 1; border-color: transparent; padding: 5px 8px; color: var(--soft); }
.scope button[aria-pressed=true] { background: var(--bg); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .14); }
.rows { container-type: inline-size; position: relative; flex: 1; overflow: auto; padding: 4px 8px 10px; }
.rows .hint { padding: 12px 8px; }
.group { display: flex; align-items: baseline; gap: 8px; width: 100%; text-align: left; border: 0; padding: 12px 8px 4px; font-size: 12.5px; font-weight: 650; color: var(--soft); }
.group:hover { background: none; color: var(--ink); }
.group span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group i { font-style: normal; font-weight: 600; font-size: 11.5px; background: var(--mark-soft); color: var(--ink); border-radius: 5px; padding: 0 6px; white-space: nowrap; }
.row { position: relative; display: flex; gap: 9px; border-radius: 9px; padding: 8px; cursor: default; outline-offset: -2px; }
.row:hover, .row[aria-selected=true] { background: var(--hover); }
.row .what { flex: 1; min-width: 0; }
.line { display: flex; gap: 8px; align-items: baseline; }
.line b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.line .state { margin-left: auto; font-size: 12px; color: var(--soft); white-space: nowrap; }
.row .q { font-size: 13px; color: var(--soft); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.row.done b { color: var(--soft); font-weight: 500; }
.row.done .num { background: none; color: var(--soft); }
.row .acts { display: flex; gap: 5px; padding: 7px 0 2px; }
.row .acts button { padding: 2px 8px; background: var(--bg); white-space: nowrap; flex: none; }
.row .acts button:last-child { margin-left: auto; color: var(--bad); }
@container (max-width: 400px) { .row .acts kbd { display: none; } .row .acts button { padding: 2px 7px; } }
.row .acts kbd { border: 0; background: none; padding: 0; margin-left: 5px; color: var(--soft); }

/* messages: at the bottom of the main text */
.notes { position: fixed; z-index: 2147483000; left: 0; top: 0; width: max-content; display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none; }
.notes.held { opacity: 0; visibility: hidden; }
.toast, .undo {
  display: flex; align-items: center; gap: 4px; max-width: 100%; padding: 6px 7px 6px 16px; border-radius: 20px; pointer-events: auto;
  background: color-mix(in srgb, var(--bg) 90%, transparent); -webkit-backdrop-filter: blur(18px) saturate(1.5); backdrop-filter: blur(18px) saturate(1.5);
  border: 1px solid var(--line); box-shadow: var(--shadow); font-size: 13.5px; overflow-wrap: anywhere;
}
.say { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 5px 14px; min-width: 0; min-height: 30px; }
.say span:last-child { padding-right: 9px; }
.toast .more, .undo .more { display: flex; flex-wrap: wrap; gap: 6px; }
.toast .more button, .undo .more button { border: 0; border-radius: 99px; padding: 5px 13px; font-weight: 600; background: color-mix(in srgb, var(--ink) 9%, transparent); }
.toast .more button:hover, .undo .more button:hover { background: color-mix(in srgb, var(--ink) 16%, transparent); }
.toast .more kbd { border: 0; background: none; padding: 0; color: var(--soft); }
.toast .icon { border-radius: 50%; }
.toast.bad { border-color: var(--bad); }

/* cards, the chip */
.dock { position: fixed; z-index: 2147483000; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
.dock > * { pointer-events: auto; }
.card, .chip { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow); }
.card { width: 100%; min-height: 0; font-size: 14.5px; display: flex; flex-direction: column; overflow: hidden; transform-origin: 100% 0; }
.head { display: flex; align-items: center; gap: 8px; padding: 9px 8px 9px 14px; border-bottom: 1px solid var(--line); flex: none; }
.head h2 { flex: 1; margin: 0; font-size: 15px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stack { display: flex; flex-direction: column; min-height: 0; }
.stack > .body:first-child:not(:last-child) { flex: none; padding-bottom: 6px; }
.body { overflow: auto; padding: 12px 14px; min-height: 0; }
label, legend { display: block; font-size: 12.5px; font-weight: 600; margin: 0 0 4px; padding: 0; }
textarea, input[type=text] {
  width: 100%; font: inherit; color: var(--ink); background: var(--field); border: 1px solid var(--line);
  border-radius: 8px; padding: 7px 9px; margin: 0 0 12px; display: block;
}
input.search { margin: 8px 0 0; }
textarea { resize: vertical; min-height: 58px; }
::placeholder { color: var(--soft); opacity: 1; }
.named { display: flex; align-items: baseline; gap: 8px; } .named i { margin-left: auto; font-style: normal; font-weight: 400; font-size: 12px; color: var(--soft); }
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.modes legend { margin-bottom: 5px; }
.modes label { display: flex; gap: 8px; align-items: baseline; font-weight: 400; font-size: 13.5px; padding: 2px 0; margin: 0; cursor: pointer; }
.modes input { margin: 0; accent-color: var(--focus); translate: 0 1px; }
.modes .n { margin-left: auto; color: var(--soft); font-size: 12.5px; }
.chip { font-size: 13px; padding: 6px 12px; }
.ready { font-size: 13px; box-shadow: var(--shadow); display: flex; align-items: center; gap: 8px; padding: 5px 12px 5px 6px; border-radius: 99px; font-weight: 600; }
.quotes { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.quotes li { display: flex; gap: 6px; align-items: flex-start; }
.quotes q { flex: 1; quotes: none; background: var(--mark-soft); border-radius: 6px; padding: 4px 8px; font-size: 13px; overflow-wrap: anywhere; }
.quotes small { display: block; color: var(--soft); font-size: 12px; }
.pick { padding: 6px; }
.choice { display: flex; gap: 9px; align-items: center; width: 100%; text-align: left; border-color: transparent; padding: 7px 8px; outline-offset: -2px; }
.choice .what { flex: 1; min-width: 0; }
.choice .what > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.choice .what span { color: var(--soft); }
.body p { margin: 0 0 8px; }
a { color: inherit; font-weight: 600; text-underline-offset: 2px; border-radius: 3px; }
.wrong { color: var(--bad); }
.fold summary { cursor: pointer; font-size: 13px; color: var(--soft); border-radius: 4px; }
.fold[open] summary { margin-bottom: 12px; }
.fold summary span { color: var(--ink); }
.paste q { quotes: none; background: var(--mark-soft); border-radius: 6px; padding: 4px 8px; font-size: 13.5px; overflow-wrap: anywhere; }
.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.steps li { display: flex; gap: 9px; align-items: flex-start; }
.steps li > div { flex: 1; min-width: 0; }
.paste { display: flex; gap: 6px; margin: 6px 0; }
.paste input { margin: 0; min-width: 0; }
.paste button { flex: none; }
.where { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.checks { display: grid; gap: 10px; }
.checks h3 { margin: 0; font-size: 13px; font-weight: 600; display: flex; gap: 8px; }
.checks h3 b { margin-left: auto; font-weight: 600; color: var(--open); white-space: nowrap; }
.checks h3 b.no { color: var(--bad); }
.checks h3 b.maybe { color: var(--soft); }
.checks div div { font: 12px/1.5 ui-monospace, Consolas, monospace; color: var(--soft); display: flex; gap: 8px; overflow-wrap: anywhere; }
.checks div div.used { color: var(--ink); }
.checks div div i { font-style: normal; margin-left: auto; }
.keys { display: grid; grid-template-columns: 1fr auto; gap: 7px 12px; align-items: center; margin-bottom: 10px; }
.keys button { min-width: 96px; font-weight: 600; }
.keys button.rec { border-color: var(--focus); background: var(--mark-soft); }
@media (prefers-reduced-motion: no-preference) {
  .notes { transition: opacity .16s, visibility .16s; }
  .pulse, .busy .dot { animation: pulse 1.2s ease-in-out infinite alternate; }
  .works i { animation: pulse .7s ease-in-out infinite alternate; } .works i:nth-child(2) { animation-delay: .2s; } .works i:nth-child(3) { animation-delay: .4s; }
  @keyframes pulse { from { opacity: .25; transform: scale(.85); } to { opacity: .8; transform: none; } }
}
`;
