// The panel's look. It lives in a shadow root, so it neither reads nor changes the page's styles.
(globalThis.RH = globalThis.RH || {}).STYLE = `
:host { all: initial; }
.dock {
  --bg: #fffefb; --ink: #23211d; --soft: #6b675e; --line: #ddd8cc; --hover: #f3efe5; --field: #ffffff;
  --mark: #f0b414; --mark-soft: rgba(240, 180, 20, .22); --focus: #9a6700; --go: #23211d; --go-ink: #fffefb;
  --open: #1a7f5a; --bad: #b3261e; --shadow: 0 6px 24px rgba(60, 50, 20, .16);
  position: fixed; right: 12px; width: min(340px, calc(100vw - 24px)); z-index: 2147483000;
  display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none;
  font: 14px/1.45 ui-sans-serif, system-ui, "Segoe UI", sans-serif; color: var(--ink); text-align: left;
}
.dock.dark {
  --bg: #2b2a27; --ink: #f1eee6; --soft: #b0aa9d; --line: #47443d; --hover: #38362f; --field: #1f1e1c;
  --mark-soft: rgba(240, 180, 20, .2); --focus: #f0b414; --go: #f1eee6; --go-ink: #23211d;
  --open: #6fcf9f; --bad: #ff9a90; --shadow: 0 6px 24px rgba(0, 0, 0, .5);
}
.dock > * { pointer-events: auto; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.card, .toast, .chip { background: var(--bg); border: 1px solid var(--line); border-radius: 10px; box-shadow: var(--shadow); }
.card { width: 100%; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.head { display: flex; align-items: center; gap: 8px; padding: 9px 8px 9px 14px; border-bottom: 1px solid var(--line); }
.head h2 { flex: 1; margin: 0; font-size: 14px; font-weight: 650; }
.body { overflow: auto; padding: 12px 14px; min-height: 0; }
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 9px 14px; border-top: 1px solid var(--line); }
.grow { flex: 1; }
button {
  font: inherit; font-size: 13px; color: var(--ink); background: transparent; border: 1px solid var(--line);
  border-radius: 7px; padding: 4px 9px; cursor: pointer;
}
button:hover { background: var(--hover); }
button.go { background: var(--go); color: var(--go-ink); border-color: var(--go); font-weight: 600; padding: 6px 14px; }
button.go:disabled { opacity: .55; cursor: default; }
button.plain { border-color: transparent; color: var(--soft); }
button.icon { border-color: transparent; width: 28px; height: 28px; padding: 0; font-size: 17px; line-height: 1; color: var(--soft); flex: none; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
label, legend { display: block; font-size: 12.5px; font-weight: 600; margin: 0 0 4px; padding: 0; }
textarea, input[type=text] {
  width: 100%; font: inherit; color: var(--ink); background: var(--field); border: 1px solid var(--line);
  border-radius: 7px; padding: 7px 9px; margin: 0 0 12px; display: block;
}
textarea { resize: vertical; min-height: 58px; }
::placeholder { color: var(--soft); opacity: 1; }
fieldset { border: 0; margin: 0; padding: 0; }
.modes label { display: flex; gap: 8px; align-items: baseline; font-weight: 400; font-size: 13.5px; padding: 2px 0; margin: 0; cursor: pointer; }
.modes input { margin: 0; accent-color: var(--focus); translate: 0 1px; }
.modes .n { margin-left: auto; }
.n, .hint { color: var(--soft); font-size: 12.5px; }
.hint { margin: 0; }
kbd { font: 600 11.5px/1 ui-monospace, Consolas, monospace; border: 1px solid var(--line); border-radius: 4px; padding: 2px 5px; background: var(--field); white-space: nowrap; }
.chip { font-size: 13px; padding: 6px 12px; border-left: 4px solid var(--mark); }
.toast { padding: 9px 12px; display: flex; flex-wrap: wrap; gap: 7px 8px; align-items: flex-start; max-width: 100%; overflow-wrap: anywhere; }
.toast span { flex: 1 1 0; }
.toast .icon { margin: -4px -6px 0 0; }
.toast .more { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
.toast.bad { border-left: 4px solid var(--bad); }
.quotes { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.quotes li { display: flex; gap: 6px; align-items: flex-start; }
.quotes q { flex: 1; quotes: none; background: var(--mark-soft); border-radius: 5px; padding: 4px 8px; font-size: 13px; overflow-wrap: anywhere; }
.quotes small { display: block; color: var(--soft); font-size: 12px; }
.tree { padding: 6px; outline: none; }
.row { border-radius: 7px; padding: 6px 8px; cursor: default; outline-offset: -2px; }
.row:hover { background: var(--hover); }
.row[aria-selected=true] { background: var(--hover); }
.row .top { display: flex; gap: 7px; align-items: baseline; }
.row .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .state { margin-left: auto; font-size: 12px; color: var(--soft); white-space: nowrap; }
.row .dot { flex: none; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--soft); }
.row.open .dot { background: var(--open); border-color: var(--open); }
.row.open .state { color: var(--open); }
.row.understood .dot { border: 0; width: 9px; height: 9px; line-height: 9px; font-size: 12px; font-weight: 700; color: var(--soft); }
.row.understood .dot::before { content: "\\2713"; }
.row.understood .name, .row.understood .ask { color: var(--soft); }
.row .ask { font-size: 13px; padding-left: 16px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.row .here { font-size: 11.5px; font-weight: 600; background: var(--mark-soft); border-radius: 4px; padding: 0 5px; white-space: nowrap; }
.row .acts { display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 0 2px 16px; }
.row .acts button { padding: 2px 8px; background: var(--bg); }
.row .acts kbd { border: 0; background: none; padding: 0 0 0 3px; color: var(--soft); }
.checks { display: grid; gap: 10px; }
.checks h3 { margin: 0; font-size: 13px; font-weight: 600; display: flex; gap: 8px; }
.checks h3 b { margin-left: auto; font-weight: 600; color: var(--open); white-space: nowrap; }
.checks h3 b.no { color: var(--bad); }
.checks div div { font: 12px/1.5 ui-monospace, Consolas, monospace; color: var(--soft); display: flex; gap: 8px; overflow-wrap: anywhere; }
.checks div div.used { color: var(--ink); }
.checks div div i { font-style: normal; margin-left: auto; }
.keys { display: grid; grid-template-columns: 1fr auto; gap: 8px 12px; align-items: center; margin-bottom: 10px; }
.keys button { min-width: 88px; font-weight: 600; }
.keys button.rec { border-color: var(--focus); background: var(--mark-soft); }
@media (prefers-reduced-motion: no-preference) { .card, .toast { animation: in .12s ease-out; } @keyframes in { from { opacity: 0; } } }
`;
