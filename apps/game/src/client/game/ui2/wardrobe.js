import { addRules } from "../../ui/html.ts";
import { UI2 } from "./state.js";

/* The wardrobe, opened later in the game: its own root, so its own rules, after those it has. The entry keeps its look (it mounts without `shade`). */
const cap = (b, out = 4) => `border:2px solid transparent;border-image:var(--b-${b}) 16 16 24 16 fill / 8px 8px 12px 8px / 0 0 ${out}px 0;background:none;box-shadow:none`;
const plate = (p, out = 0) => `border:2px solid transparent;border-image:var(--f-plate-${p}) 12 fill / 6px / ${out}px`;
const CSS = `
.stage{--px:"Silkscreen",monospace;--mono:"JetBrains Mono",ui-monospace,Menlo,monospace;font-variant-numeric:tabular-nums}
.wd.pap2{border:10px solid transparent;border-image:var(--f-leather) 36 / 18px / 6px round;background:var(--t-paper) 0 0/96px;background-clip:padding-box;box-shadow:none;outline:0;image-rendering:pixelated}
.wd.pap2::before,.wd.pap2::after{content:none}
.wh h2{font:700 24px/24px var(--px);letter-spacing:0;color:#8a1f2b}
.wsub{font:400 16px/16px var(--px);letter-spacing:0}
kbd.kc{position:relative;top:-2px;box-sizing:border-box;min-width:24px;height:22px;margin:0 0 -4px;padding:0 4px;border:4px solid transparent;border-image:var(--b-light) 16 16 24 16 fill / 8px 8px 12px 8px / 0 0 4px 0;background:none;box-shadow:none;color:#0a0a0d;font:400 16px/12px var(--px);letter-spacing:0;text-align:center;text-transform:uppercase}
kbd.kc.dk{border-image-source:var(--b-dark);color:#f3f0e7}
.turn kbd.kc{padding:0 2px 0 35px;font:700 12px/14px var(--mono)}
.turn kbd.kc::before{content:"";position:absolute;left:1px;top:-4px;width:30px;height:22px;background:var(--i-m-glisser) 0 0/100% 100%}
.b1,.b2,.b1.sm,.b2.sm{font:700 13px/16px var(--mono);letter-spacing:0;text-transform:none;padding:4px 14px;transition:none}
.wh .b2.sm{min-height:34px}
.b2,.b2.sm{${cap("paper")};color:#26221d}
.b1,.b1.sm{${cap("bark")};color:#fbf8ee}
.b1:is(:hover,:focus-visible):not([aria-disabled=true]),.b2:is(:hover,:focus-visible):not([aria-disabled=true]){border-image-source:var(--b-wine);background:none;color:#fff;box-shadow:none;transform:none}
.b1:active:not([aria-disabled=true]),.b2:active:not([aria-disabled=true]),.b1.sm:active:not([aria-disabled=true]),.b2.sm:active:not([aria-disabled=true]){transform:translateY(4px);border-image-outset:0;border-image-width:8px;box-shadow:none}
.b1[aria-disabled=true],.b2[aria-disabled=true],.b1.sm[aria-disabled=true],.b2.sm[aria-disabled=true]{${plate("paper")};background:none;color:#4a4236;box-shadow:none}
[aria-disabled=true] kbd.kc,[aria-disabled=true] kbd.kc.dk{border-image:var(--f-plate-paper) 12 fill / 4px / 0;background:none;box-shadow:none;color:#4a4236}
.wrail button{border:2px solid transparent;transition:none}
.wrail button span{gap:1px}
.wrail b{font:700 13px/17px var(--mono);letter-spacing:0;text-transform:none}
.wrail em{font-size:12px;gap:6px}
.wrail .th{${plate("paper")};background:#fbf8ee;background-clip:padding-box}
.wrail button:is(:hover,:focus-visible){background:#f8f3e6;border-color:transparent;box-shadow:inset 4px 0 0 #b3202f;outline:0}
.wrail button.on{${cap("bark", 0)};color:#fbf8ee}
.wrail button.on::after{content:"";margin-left:auto;width:14px;height:18px;flex:none;background:var(--g-s-red) 0 0/14px 18px;image-rendering:pixelated}
.chip{width:12px;height:12px;border:2px solid #26221d;box-shadow:inset 2px 2px 0 #ffffff40}
.booth{border:4px solid #3d2612;outline:2px solid #0a0a0d;box-shadow:inset 0 0 0 2px #c9b98f,0 0 0 2px #0a0a0d,6px 6px 0 2px #0000001f}
.wcolA{border-bottom:2px solid #cdc3a8;box-shadow:0 2px 0 #f8f3e6;padding-bottom:10px;min-height:46px}
.wcolA .swg,.wcl em{font-size:12px}
.wpieces h4{margin:12px 0 6px;font:400 16px/16px var(--px);letter-spacing:0;color:#8a1f2b;text-transform:uppercase}
.sw{border:2px solid #26221d;box-shadow:inset 2px 2px 0 #ffffff59,inset -2px -2px 0 #00000040;transition:none}
.sw:is(:hover,:focus-visible){outline:2px solid #26221d;outline-offset:2px}
.sw.on{box-shadow:inset 2px 2px 0 #ffffff59,inset -2px -2px 0 #00000040,0 0 0 2px #fbf8ee,0 0 0 4px #b3202f;outline:0}
.tile{${plate("paper")};background:#fbf8ee;background-clip:padding-box;padding:5px 4px 6px;transition:none}
.tile b{font:400 12px/14px var(--mono)}
.tile:is(:hover,:focus-visible){border-image-source:var(--f-plate-wine);outline:0}
.tile.on{border-image:var(--f-plate-wine) 12 fill / 6px / 0;background:#fff;box-shadow:none}
.tile.on::after{content:"";position:absolute;right:-5px;top:-8px;width:14px;height:18px;background:var(--g-s-red) 0 0/14px 18px;image-rendering:pixelated}
.tile.paid{border-bottom-width:2px;box-shadow:inset 0 -5px 0 var(--r)}
.tile.paid i{font:700 12px/14px var(--mono);letter-spacing:0;padding:1px 6px 2px;left:0;top:0;box-shadow:inset 0 2px 0 #ffffff40,inset 0 -2px 0 #00000040}
.tile:active,.sw:active,.wrail button:active{transform:translateY(2px)}
.wtry{${plate("wine")};background:#fbf8ee;padding:6px 12px}
.wtry b,.wtry i{font:700 12px/16px var(--mono);letter-spacing:0;text-transform:none}
.wbar{border-top:2px solid #cdc3a8;box-shadow:inset 0 2px 0 #f8f3e6;padding-bottom:4px}
.wl{color:#8a1f2b}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;
UI2.garde = (root) => addRules(CSS, root);
