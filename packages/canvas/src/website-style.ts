/** The colors are those that Obsidian has without a theme, light or dark as the reader has set the device. */
const LIGHT = '--page:#fff;--shaded:#f6f6f6;--text:#222;--muted:#5c5c5c;--faint:#ababab;--red:#e93147;--green:#08b94e;--blue:#086ddd;--orange:#ec7500;--chosen:#8a5cf5;--edge:#d5d5d5';
const DARK = '--page:#1c1c1c;--shaded:#282828;--text:#dadada;--muted:#b3b3b3;--faint:#666;--red:#fb464c;--green:#44cf6e;--blue:#027aff;--orange:#e9973f;--chosen:#a68af9;--edge:#3f3f3f';

/** What the page of a website looks like; the boxes and lines have the colors that `canvas.css` gives them. */
export const STYLE = `
:root{color-scheme:light dark;${LIGHT}}
@media (prefers-color-scheme:dark){:root{${DARK}}}
*{box-sizing:border-box}
html,body{height:100%;margin:0}
body{display:flex;flex-direction:column;overflow:hidden;background:var(--page);color:var(--text);font:16px/1.45 system-ui,sans-serif}
h1{flex:none;margin:0;padding:10px 16px;border-bottom:1px solid var(--edge);font-size:18px;line-height:1.3;overflow-wrap:anywhere}
main{position:relative;flex:1;min-height:0}
.drawing{position:absolute;inset:0;display:block;width:100%;height:100%;font-family:Excalifont,sans-serif;fill:var(--text)}
.drawing.moving{cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.drawing.moving:active{cursor:grabbing}
.drawing text{white-space:pre}
.drawing a{cursor:pointer;outline:none}
.halo{display:none;fill:none;stroke:var(--chosen);stroke-width:calc(var(--width) + 7px)}
.chosen .halo,a:focus-visible .halo{display:inline}
.fill{fill:var(--fill);stroke:none}
.ink{fill:none;stroke:var(--ink);stroke-width:var(--width);stroke-linecap:round;stroke-linejoin:round}
.broken .ink{stroke-dasharray:7 6}
.entity,.mark{--ink:var(--muted);--fill:var(--page)}
.mark{--width:1.5px}
.UDE,.DE,.INJECTION,.GOAL,.CSF,.OBJECTIVE,.REQUIREMENT,.OBSTACLE,.met{--fill:var(--shaded)}
.UDE,.PREREQUISITE{--ink:var(--red)}
.DE{--ink:var(--green)}
.INJECTION,.GOAL,.CSF,.OBJECTIVE,.REQUIREMENT{--ink:var(--blue)}
.OBSTACLE{--ink:var(--orange)}
.OBSTACLE.draft{--ink:var(--faint)}
.met{--fill:color-mix(in srgb,var(--green) 18%,var(--page))}
.idle{opacity:.55}
.idle .says{text-decoration:line-through}
.small{fill:var(--muted)}
.check{fill:var(--green)}
.outline{--ink:var(--faint);--width:2px}
.curve{--ink:var(--light);--color:var(--light-fill)}
.solid{fill:var(--color);stroke:none}
.hatching{fill:none;stroke:var(--color);stroke-linecap:round}
.name{fill:var(--page);fill-opacity:.75}
@media (prefers-color-scheme:dark){.curve{--ink:var(--dark);--color:var(--dark-fill)}}
.line{--ink:var(--muted);--width:1.5px}
.line .head{fill:var(--ink);stroke:var(--ink);stroke-width:1.5px;stroke-linejoin:round}
.line.back{--ink:var(--text);--width:4px}
.line.conflict{--ink:var(--red)}
.line.conflict .ink{stroke-dasharray:7 6}
.line.breaks{--ink:var(--blue);--width:2px}
.line.breaks .ink{stroke-dasharray:1 6}
.line.weak{opacity:.4}
.joint{fill:var(--page);stroke:var(--orange);stroke-width:2}
.more{--ink:var(--muted);--width:1.5px}
.more .ink{stroke-dasharray:4 4}
.badge{--ink:var(--muted)}
.badge .around{fill:var(--page);stroke:var(--ink);stroke-width:1.5}
.badge.weak .around{fill:var(--blue);stroke:var(--blue)}
.badge.weak text{fill:#fff}
.badge .pencil{fill:none;stroke:var(--text);stroke-width:1.2;stroke-linejoin:round}
.chosen .around,a:focus-visible .around{stroke:var(--chosen);stroke-width:3}
.sign .around{fill:var(--text)}
.sign .kind{fill:var(--page)}
.sign .behind{fill:var(--page)}
.buttons{position:absolute;left:12px;bottom:12px;display:flex;gap:6px}
.buttons[hidden]{display:none}
.buttons button{width:40px;height:40px;padding:0;border:1px solid var(--edge);border-radius:8px;background:var(--page);color:var(--text);font:20px/1 system-ui,sans-serif;cursor:pointer}
.buttons svg{width:18px;height:18px;vertical-align:middle;fill:none;stroke:currentcolor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
section{position:absolute;top:12px;right:12px;z-index:1;display:none;width:340px;max-height:calc(100% - 24px);overflow:auto;padding:14px 16px;border:1px solid var(--edge);border-radius:10px;background:var(--page);box-shadow:0 4px 18px rgb(0 0 0/.18);overflow-wrap:anywhere}
section:target{display:block}
section h2{margin:0 32px 6px 0;font-size:14px;color:var(--muted)}
section h3{margin:14px 0 4px;font-size:13px;color:var(--muted)}
section p{margin:0 0 8px}
section .text{font-size:18px;line-height:1.35}
section .note{white-space:pre-wrap}
section .weak{text-decoration:line-through}
section a{color:var(--blue)}
section .close{position:absolute;top:8px;right:8px;width:32px;height:32px;border-radius:6px;color:var(--muted);font-size:22px;line-height:32px;text-align:center;text-decoration:none}
@media (max-width:700px){section{top:auto;right:0;bottom:0;left:0;width:auto;max-height:45%;border-width:1px 0 0;border-radius:12px 12px 0 0}}
@media print{.buttons,section:target{display:none}}
`.trim();
