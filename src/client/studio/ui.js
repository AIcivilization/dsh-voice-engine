import { T, h } from '../core.js'

const icons = {
  expand: 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',
  shrink: 'M3 9h6V3m6 0v6h6M9 21v-6H3m12 6v-6h6',
  stage: 'M4 13v-2a8 8 0 0 1 16 0v2M5 12H4a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h1zM19 12h1a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1zM9 13v4m3-7v10m3-7v4',
  voice: 'M2 10v4M6 6v12M10 2v20M14 8v8M18 5v14M22 10v4',
  gear: 'M3 5h4m4 0h10M3 12h10m4 0h4M3 19h4m4 0h10M7 5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M7 19a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  play: 'M6 4l13 8-13 8z', stop: 'M6 6h12v12H6z', down: 'M6 9l6 6 6-6', back: 'M15 5l-7 7 7 7', arrow: 'M9 5l7 7-7 7',
  mic: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  book: 'M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 6v15',
  attach: 'M20 10L11 19a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a1.5 1.5 0 0 1-2-2l8-8',
  spark: 'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9zM19 2v6m-3-3h6',
  apps: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  files: 'M3 5h7l2 2h9v12H3zM3 10h18', developer: 'M8 6l-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',
  audio: 'M9 17V5l11-2v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m11-2a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close: 'M6 6l12 12M18 6L6 18',
  orb: 'M0 12Q6 1 12 12T24 12M0 12Q6 23 12 12T24 12M0 12Q6 7 12 12T24 12M0 12Q6 17 12 12T24 12',
}

export const icon = (name, size = 17) => h('svg', {
  'aria-hidden': true, width: size, height: size, style: { flexShrink: 0 }, viewBox: '0 0 24 24', fill: ['play', 'stop'].includes(name) ? 'currentColor' : 'none',
  stroke: 'currentColor', strokeWidth: name === 'voice' ? 2.4 : name === 'orb' ? 1.2 : 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
}, h('path', { d: icons[name] }))

export const button = (onClick, children, variant = '', props = {}) => h('button', { type: 'button', className: `ve-btn ${variant}`, onClick, ...props }, ...[children].flat())
export const orb = () => h('span', { className: 've-orb' }, icon('orb', 24))
export const tile = (name) => h('span', { className: 've-tile' }, icon(name, 20))

// 只给工作台自身加样式，颜色继承 DSH。面板宽度由对话栏决定，不能使用整个窗口的宽度。
export const studioCss = `
[data-studio] {
  --ve-ink:${T.text}; --ve-dim:var(--dsw-alias-label-secondary, color-mix(in srgb,currentColor 72%,transparent));
  --ve-line:${T.border}; --ve-accent:var(--primary,light-dark(#076a55,#7bdfc0));
  --ve-soft:color-mix(in srgb,var(--ve-accent) 10%,transparent);
  --ve-pad:clamp(12px,2.7cqw,23px);
  container:voice-studio / inline-size; color:var(--ve-ink); font-size:14px;
  height:100%; box-sizing:border-box; overflow-y:auto; padding:8px 10px calc(var(--dsh-composer-height,152px) + 24px);
}
[data-studio] .ve-wrap {max-width:890px;margin:0 auto;line-height:1.55}
[data-studio] .ve-wide {max-width:1180px}
[data-studio-fullscreen] {
  --ve-bg:var(--dsw-alias-bg-layer-0,var(--background,light-dark(#fff,#17191c)));
  background:var(--ve-bg);padding:0 14px 14px;overscroll-behavior:contain;
}
[data-studio-fullscreen=window] {position:fixed;inset:0;z-index:2147483646;width:100vw;height:100dvh}
[data-studio-fullscreen] .ve-wrap {max-width:1200px}
[data-studio-fullscreen] .ve-wide {max-width:none}
[data-studio-fullscreen] .ve-head {position:sticky;top:0;z-index:10;background:var(--ve-bg)}
[data-studio] .ve-row {display:flex;align-items:center;gap:10px;flex-wrap:wrap}
[data-studio] .ve-tight {gap:4px}
[data-studio] .ve-row > .ve-edge {margin-left:auto}
[data-studio] .ve-grow {min-width:0;flex:1 1 90px}
[data-studio] .ve-clip {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
[data-studio] .ve-dim {font-weight:400;font-size:12.5px;color:var(--ve-dim);font-variant-numeric:tabular-nums}
[data-studio] .ve-btn {
  display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;min-height:35px;
  box-sizing:border-box;max-width:100%;border:0;background:transparent;border-radius:9px;
  margin:0;padding:7px 11px;font:inherit;color:inherit;font-weight:500;font-size:13px;line-height:1.45;overflow-wrap:anywhere;
}
[data-studio] .ve-btn:focus-visible {outline:2px solid var(--ve-accent);outline-offset:2px}
[data-studio] .ve-btn:hover:enabled {background:${T.layer}}
[data-studio] .ve-btn:disabled {opacity:.47;cursor:default}
[data-studio] .ve-lite {color:var(--ve-dim);padding:5px 7px;min-height:32px}
[data-studio] .ve-outline {border:1px solid var(--ve-line)}
[data-studio] .ve-primary {font-size:14px;font-weight:600;min-height:41px;padding:9px 17px;border-radius:11px;background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-primary:hover:enabled {background:color-mix(in srgb,var(--ve-accent) 88%,#000)}
[data-studio] .ve-btn[aria-current=page], [data-studio] .ve-filter[aria-pressed=true] {background:var(--ve-soft);color:var(--ve-accent);font-weight:600}
[data-studio] .ve-head {border-bottom:1px solid var(--ve-line);padding:8px var(--ve-pad) 12px;gap:18px}
[data-studio] .ve-actions {flex-wrap:nowrap}
[data-studio] .ve-fullscreen {color:var(--ve-ink)}
[data-studio] .ve-head nav button {font-size:14px;padding-inline:14px}
[data-studio] .ve-head [data-nav=stage] {font-weight:650;color:var(--ve-accent);white-space:nowrap}
[data-studio] .ve-head [data-nav=stage][aria-current=page] {background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-stage {max-width:none;height:100%;display:flex;flex-direction:column}
[data-studio] .ve-stage .ve-main {flex:1;display:flex;flex-direction:column;padding:10px 0 0;min-height:0}
[data-studio] .ve-stage iframe {display:block;flex:1;width:100%;min-height:550px;border:0;border-radius:14px;color-scheme:dark}
[data-studio] .ve-brand {font-size:16px;font-weight:650;gap:8px}
[data-studio] .ve-logo, [data-studio] .ve-tile, [data-studio] .ve-orb {display:grid;place-items:center;flex:none;width:38px;height:38px;border-radius:10px;color:var(--ve-accent);background:var(--ve-soft)}
[data-studio] .ve-logo {width:30px;height:30px;border-radius:9px;background:var(--ve-accent);color:var(--primary-foreground,light-dark(#fff,#102d26))}
[data-studio] .ve-orb {width:36px;height:36px;border-radius:50%;color:white;background:radial-gradient(ellipse at 26% 8%,#ffe7b5,transparent 60%),linear-gradient(140deg,#e88f72,#b35969)}
[data-studio] .ve-main {padding:var(--ve-pad)}
[data-studio] .ve-gap {margin-top:16px}
[data-studio] .ve-title {font-size:16px;font-weight:620}
[data-studio] .ve-modes {gap:clamp(10px,4cqw,26px);margin-bottom:15px}
[data-studio] .ve-modes button {border-radius:0;border-bottom:2px solid transparent;color:var(--ve-dim);font-size:15px;padding:1px 0 9px}
[data-studio] .ve-modes button[aria-pressed=true] {color:var(--ve-accent);border-bottom-color:currentColor;font-weight:650}
[data-studio] .ve-modes button:hover:enabled {background:transparent;color:var(--ve-accent)}
[data-studio] .ve-card {border:1px solid var(--ve-line);border-radius:15px;background:var(--dsw-alias-bg-layer-1,transparent)}
[data-studio] .ve-pane {padding:var(--ve-pad)}
[data-studio] .ve-write {padding:17px 18px 9px}
[data-studio] .ve-write textarea {display:block;box-sizing:border-box;padding:0;margin:0 0 6px;width:100%;resize:vertical;min-height:102px;background:transparent;border:0;box-shadow:none;color:inherit;font:inherit;font-size:17px;line-height:1.9;outline-offset:5px}
[data-studio] .ve-write textarea::placeholder {color:var(--ve-dim)}
[data-studio] .ve-drag {outline:2px dashed var(--ve-accent);background:var(--ve-soft)}
[data-studio] .ve-make {padding:14px 16px;border-top:1px solid var(--ve-line)}
[data-studio] .ve-voice {gap:9px;padding:3px 5px 3px 0;text-align:left}
[data-studio] .ve-entry {display:flex;align-items:center;gap:10px}
[data-studio] .ve-entry + .ve-entry {border-top:1px solid var(--ve-line)}
[data-studio] .ve-item {width:100%;justify-content:flex-start;text-align:left;gap:12px;padding:12px 4px;border-radius:7px;font-size:14px}
[data-studio] .ve-item strong {font-weight:600}
[data-studio] .ve-item .ve-dim {display:block;margin-top:3px;overflow-wrap:anywhere}
[data-studio] .ve-note {padding:10px 12px;border-radius:10px;font-size:13px;background:var(--ve-soft);margin-top:10px;overflow-wrap:anywhere}
[data-studio] .ve-warn {color:${T.danger};background:color-mix(in srgb,${T.danger} 8%,transparent)}
[data-studio] .ve-solo-steps {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:14px 0}
[data-studio] .ve-solo-steps .ve-btn {padding:7px 2px;color:var(--ve-accent)}
[data-studio] .ve-solo-steps .ve-btn span {display:grid;place-items:center;border:1px solid currentColor;border-radius:50%;width:21px;height:21px;flex:none;font-size:12px}
[data-studio] .ve-solo-steps .ve-btn:disabled {opacity:1;color:var(--ve-dim)}
[data-studio] .ve-solo-steps .ve-btn[aria-current=step] {background:var(--ve-soft);color:var(--ve-accent);font-weight:600}
[data-studio] .ve-solo-steps [aria-current=step] span {color:var(--primary-foreground,light-dark(#fff,#102d26));background:var(--ve-accent);border-color:var(--ve-accent)}
[data-studio] .ve-fish-dialog {width:min(90vw,510px);max-height:85vh;border:1px solid var(--ve-line);border-radius:16px;color:var(--ve-ink);background:var(--background,light-dark(#fff,#212325));padding:18px}
[data-studio] .ve-fish-dialog::backdrop {background:rgba(0,0,0,.4)}
[data-studio] .ve-director-words {display:block;box-sizing:border-box;width:100%;border:1px solid var(--ve-line);border-radius:8px;resize:vertical;min-height:40px;line-height:1.65;background:transparent;color:inherit;font:inherit;font-size:15px;padding:8px 10px;margin:6px 0;user-select:text;-webkit-user-select:text}
[data-studio] .ve-director-words:focus {outline:1px solid var(--ve-accent)}
[data-studio] .ve-director .ve-cue {background:var(--ve-soft);color:var(--ve-accent);max-width:100%;white-space:normal}
[data-studio] .ve-solo-line {padding:13px 0;border-bottom:1px solid var(--ve-line);font-size:13px}
[data-studio] .ve-solo-line .ve-btn {min-height:30px;padding:4px 8px}
[data-studio] [data-solo-step] .ve-dim {overflow-wrap:anywhere}
@container voice-studio (max-width:800px){
  [data-studio] .ve-stage iframe {min-height:660px}
}
@container voice-studio (max-width:690px){
  [data-studio] .ve-fullscreen span {display:none}
}
@container voice-studio (max-width:570px){
  [data-studio] .ve-solo-steps .ve-btn {flex-direction:column;font-size:12px}
  [data-studio] .ve-head {gap:8px;padding-inline:6px}
  [data-studio] .ve-head nav button {padding-inline:9px}
  [data-studio] .ve-write {padding:13px 12px 7px}
  [data-studio] .ve-write textarea {min-height:132px;line-height:1.75}
  [data-studio] .ve-make {padding:12px}
  [data-studio] .ve-make > .ve-row {flex-basis:100%;justify-content:space-between}
  [data-studio] .ve-modes button {font-size:14px}
  [data-studio] .ve-item {gap:8px}
  [data-studio] .ve-make .ve-voice {max-width:55%}
  [data-studio] .ve-make .ve-voice > span:nth-child(2) {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  [data-studio] .ve-entry {gap:4px}
  [data-studio] .ve-xs {display:none}
}
@container voice-studio (max-width:560px){
  [data-studio] .ve-head nav {order:3;flex-basis:100%}
  [data-studio] .ve-head nav button {flex:1}
  [data-studio] .ve-head [data-nav=stage] {flex:auto}
}
@container voice-studio (max-width:405px){
  [data-studio] .ve-primary {padding-inline:12px}
  [data-studio] .ve-write textarea {min-height:158px}
  [data-studio] .ve-modes {gap:10px;justify-content:space-between}
  [data-studio] .ve-modes button {font-size:13px}
}
@media(pointer:coarse){[data-studio] .ve-btn {min-height:44px}}
[data-ve-frame]:not([data-ve-frame=""]) {
  display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;overflow:hidden;
  --ve-chat-bg:var(--dsw-alias-bg-layer-0,var(--background,light-dark(#fff,#17191c)))
}
[data-ve-frame] > [data-studio] {padding:2px 8px 8px;flex:1;min-height:0;min-width:0}
[data-ve-frame] > [data-ve-native] {display:flex;flex-direction:column;min-width:0;min-height:0}
[data-ve-frame]:is([data-ve-frame=work],[data-ve-frame=stage]) > [data-ve-native] {flex:none;max-height:45%}
[data-ve-frame]:is([data-ve-frame=work],[data-ve-frame=stage]):has(> [data-studio-fullscreen]) > [data-ve-native] {display:none}
[data-ve-frame]:fullscreen,[data-ve-frame]:has(> [data-studio-fullscreen=window]) {background:var(--ve-chat-bg)}
[data-ve-frame]:has(> [data-studio-fullscreen=window]) {position:fixed;inset:0;z-index:2147483646}
[data-ve-frame] > [data-studio-fullscreen=window] {position:relative;inset:auto;width:auto;height:auto}
[data-ve-frame=split]:not([data-ve-stacked]) {flex-direction:row}
[data-ve-frame=split] > [data-studio] {flex:0 0 min(var(--ve-ratio,66%),calc(100% - 324px))}
[data-ve-frame=split][data-ve-stacked] > [data-studio] {flex-basis:min(var(--ve-ratio,58%),calc(100% - 218px))}
[data-ve-frame=split] > [data-ve-native],[data-ve-frame=chat] > [data-ve-native] {flex:1}
[data-ve-frame=chat] > [data-studio] {height:auto;flex:none;padding-bottom:0}
[data-ve-frame=chat] .ve-stage .ve-main {display:none}
[data-ve-frame] .ve-divider {display:none}
[data-ve-frame=split] .ve-divider {display:grid;place-items:center;flex:0 0 9px;cursor:col-resize;touch-action:none;user-select:none}
[data-ve-frame=split][data-ve-stacked] .ve-divider {cursor:row-resize}
[data-ve-frame=split] .ve-divider::before {content:"";height:42px;width:4px;border-radius:4px;background:currentColor;opacity:.18}
[data-ve-frame=split][data-ve-stacked] .ve-divider::before {height:4px;width:42px}
[data-ve-frame=split] .ve-divider:is(:hover,:active,:focus-visible)::before {opacity:.7}
[data-ve-frame] .ve-stage .ve-head {padding:5px 0;gap:6px;justify-content:space-between}
[data-ve-frame] .ve-stage .ve-head .ve-brand {display:none}
[data-ve-frame] .ve-stage .ve-head nav button {padding-inline:9px}
[data-ve-frame] .ve-stage .ve-head .ve-switch {display:flex;gap:2px;background:var(--ve-soft);border-radius:9px;padding:3px}
[data-ve-frame] .ve-switch .ve-btn {font-size:12px;min-height:26px;padding:3px 8px;border-radius:7px;white-space:nowrap}
[data-ve-frame] .ve-switch .ve-btn[aria-pressed=true] {background:var(--ve-chat-bg);color:var(--ve-accent);font-weight:650;box-shadow:0 1px 3px #0002}
[data-ve-frame] .ve-stage .ve-main {padding-top:5px}
[data-ve-frame=split][data-ve-stacked] .ve-stage iframe {min-height:255px}
@container voice-studio (max-width:640px) {
  [data-ve-frame] .ve-stage .ve-head .ve-actions {flex:1;justify-content:space-between}
  [data-ve-frame] .ve-stage .ve-head .ve-fullscreen span {display:none}
}
`
