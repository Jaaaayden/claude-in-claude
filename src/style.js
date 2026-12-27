// The panel's look. It lives in a shadow root, so it neither reads nor changes the page's styles.
(globalThis.RH = globalThis.RH || {}).STYLE = `
:host {
  all: initial;
  --bg: #fffefb; --ink: #23211d; --soft: #6b675e; --line: #e2ddd1; --hover: #f3efe5; --field: #ffffff;
  --mark: #f0b414; --mark-soft: rgba(240, 180, 20, .22); --focus: #9a6700; --go: #23211d; --go-ink: #fffefb;
  --open: #1a7f5a; --bad: #b3261e; --shadow: 0 8px 28px rgba(60, 50, 20, .16), 0 1px 3px rgba(60, 50, 20, .1); --dim: rgba(40, 34, 20, .26);
}
:host(.dark) {
  --bg: #2b2a27; --ink: #f1eee6; --soft: #b0aa9d; --line: #45423b; --hover: #38362f; --field: #1f1e1c;
  --mark-soft: rgba(240, 180, 20, .2); --focus: #f0b414; --go: #f1eee6; --go-ink: #23211d;
  --open: #6fcf9f; --bad: #ff9a90; --shadow: 0 8px 28px rgba(0, 0, 0, .5); --dim: rgba(0, 0, 0, .5);
}
.dock, .panel, .scrim { font: 14px/1.45 ui-sans-serif, system-ui, "Segoe UI", sans-serif; color: var(--ink); text-align: left; }
* { box-sizing: border-box; }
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

/* the panel */
.panel { position: fixed; top: 8px; right: 8px; bottom: 8px; z-index: 2147482500; }
.sheet { position: absolute; inset: 0; background: var(--bg); border: 1px solid var(--line); border-radius: 14px; box-shadow: var(--shadow); transform-origin: 0 0; }
.inner { position: absolute; inset: 1px; transform-origin: 0 0; border-radius: 13px; overflow: hidden; display: flex; flex-direction: column; }
.bar { display: flex; align-items: center; gap: 2px; height: 44px; padding: 0 6px; flex: none; }
.tabs { flex: 1; display: flex; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; padding: 3px; }
.tab { display: flex; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 92px; max-width: 190px; border-color: transparent; padding: 4px 9px 4px 5px; color: var(--soft); }
.tab .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tab[aria-selected=true] { background: var(--hover); color: var(--ink); font-weight: 600; }
.tab[aria-selected=true] .num { background: var(--mark); color: #2a2205; }
.tab .dot { display: none; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--open); }
.tab.new .dot, .tab.busy .dot { display: block; }
.tool { display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex: none; width: 30px; height: 30px; padding: 0; border-color: transparent; color: var(--soft); }
.tool:hover, .tool[aria-pressed=true] { background: var(--hover); color: var(--ink); }
.tool.wide { width: auto; padding: 0 8px 0 5px; }
.tool svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.sub { display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 6px 4px 14px; flex: none; }
.path { flex: 1; display: flex; align-items: baseline; gap: 5px; min-width: 0; font-size: 12.5px; white-space: nowrap; color: var(--soft); }
.path button { border: 0; padding: 0; font-size: 12.5px; color: var(--soft); border-radius: 3px; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 24px; }
.path button:hover { background: none; color: var(--ink); text-decoration: underline; }
.path b { font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; flex: 0 2 auto; min-width: 32px; }
.tools { display: flex; flex: none; }
.strip { display: flex; align-items: center; gap: 6px; padding: 6px 8px; background: var(--mark-soft); flex: none; white-space: nowrap; }
.strip button { background: var(--bg); }
.strip .count { background: none; color: var(--ink); padding: 4px 6px; font-weight: 600; }
.stage { position: relative; flex: 1; min-height: 0; border-top: 1px solid var(--line); overflow: hidden; }
.stage.off { position: absolute; inset: 78px 0 0; visibility: hidden; z-index: -1; }
.frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--bg); visibility: hidden; transform-origin: 0 0; }
.frame.on { visibility: inherit; }
.frame.top { z-index: 1; }
.sizing .frame { pointer-events: none; }
.notice { position: absolute; inset: 0; z-index: 2; background: var(--bg); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; color: var(--soft); }
.notice p { margin: 0; }
.notice .more { display: flex; gap: 8px; }
.pulse { width: 28px; height: 28px; border-radius: 50%; background: var(--mark); opacity: .5; }
.grip { position: absolute; left: -6px; top: 0; bottom: 0; width: 12px; cursor: ew-resize; touch-action: none; border-radius: 6px; }
.grip::after { content: ""; position: absolute; left: 4px; top: calc(50% - 20px); width: 4px; height: 40px; border-radius: 2px; background: var(--soft); opacity: 0; }
.grip:hover::after, .grip:focus-visible::after, .sizing .grip::after { opacity: .6; }
.scrim { position: fixed; inset: 0; z-index: 2147482400; background: var(--dim); border: 0; border-radius: 0; padding: 0; cursor: pointer; }
.scrim:hover { background: var(--dim); }
.scrim span { position: absolute; top: 50%; left: 50%; translate: -50% -50%; writing-mode: vertical-rl; background: var(--bg); color: var(--ink); border-radius: 10px; padding: 12px 6px; font-weight: 600; white-space: nowrap; }

/* the list */
.list { flex: 1; min-height: 0; display: flex; flex-direction: column; border-top: 1px solid var(--line); }
.list .top { padding: 10px 12px 6px; flex: none; }
.scope { display: flex; background: var(--hover); border-radius: 9px; padding: 2px; }
.scope button { flex: 1; border-color: transparent; padding: 5px 8px; color: var(--soft); }
.scope button[aria-pressed=true] { background: var(--bg); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .14); }
.rows { flex: 1; overflow: auto; padding: 4px 8px 10px; }
.rows .hint { padding: 12px 8px; }
.group { display: flex; align-items: baseline; gap: 8px; width: 100%; text-align: left; border: 0; padding: 12px 8px 4px; font-size: 12.5px; font-weight: 650; color: var(--soft); }
.group:hover { background: none; color: var(--ink); }
.group span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group i { font-style: normal; font-weight: 600; font-size: 11.5px; background: var(--mark-soft); color: var(--ink); border-radius: 5px; padding: 0 6px; white-space: nowrap; }
.row { display: flex; gap: 9px; border-radius: 9px; padding: 8px; cursor: default; outline-offset: -2px; }
.row:hover, .row[aria-selected=true] { background: var(--hover); }
.row .what { flex: 1; min-width: 0; }
.line { display: flex; gap: 8px; align-items: baseline; }
.line b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.line .state { margin-left: auto; font-size: 12px; color: var(--soft); white-space: nowrap; }
.row .q { font-size: 13px; color: var(--soft); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.row.done b { color: var(--soft); font-weight: 500; }
.row.done .num { background: none; color: var(--soft); }
.row .acts { display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 0 2px; }
.row .acts button { padding: 2px 8px; background: var(--bg); }
.row .acts kbd { border: 0; background: none; padding: 0; margin-left: 5px; color: var(--soft); }

/* cards, messages, the chip */
.dock { position: fixed; z-index: 2147483000; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
.dock > * { pointer-events: auto; }
.card, .toast, .chip { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow); }
.card { width: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden; transform-origin: 100% 0; }
.head { display: flex; align-items: center; gap: 8px; padding: 9px 8px 9px 14px; border-bottom: 1px solid var(--line); flex: none; }
.head h2 { flex: 1; margin: 0; font-size: 14px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
.modes label { display: flex; gap: 8px; align-items: baseline; font-weight: 400; font-size: 13.5px; padding: 2px 0; margin: 0; cursor: pointer; }
.modes input { margin: 0; accent-color: var(--focus); translate: 0 1px; }
.modes .n { margin-left: auto; color: var(--soft); font-size: 12.5px; }
.chip { font-size: 13px; padding: 6px 12px; }
.toast { padding: 9px 12px; display: flex; flex-wrap: wrap; gap: 7px 8px; align-items: flex-start; max-width: 100%; overflow-wrap: anywhere; }
.toast span { flex: 1 1 0; min-width: 120px; }
.toast .icon { margin: -4px -6px 0 0; }
.toast .more { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
.toast.bad { border-color: var(--bad); }
.quotes { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.quotes li { display: flex; gap: 6px; align-items: flex-start; }
.quotes q { flex: 1; quotes: none; background: var(--mark-soft); border-radius: 6px; padding: 4px 8px; font-size: 13px; overflow-wrap: anywhere; }
.quotes small { display: block; color: var(--soft); font-size: 12px; }
.pick { padding: 6px; }
.choice { display: flex; gap: 9px; align-items: center; width: 100%; text-align: left; border-color: transparent; padding: 7px 8px; outline-offset: -2px; }
.choice .what { flex: 1; min-width: 0; }
.choice .what > * { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.choice .what span { color: var(--soft); }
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
  .pulse, .tab.busy .dot { animation: pulse 1.2s ease-in-out infinite alternate; }
  @keyframes pulse { from { opacity: .25; transform: scale(.85); } to { opacity: .8; transform: none; } }
}
`;
