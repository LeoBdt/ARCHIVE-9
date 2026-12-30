import { addRules } from "../../ui/html.ts";
import { UI2 } from "./state.js";
import { leather } from "./art.js";

/* The entry's booklet and its wardrobe (entry/, ?accueil=2) with the kit's paper, buttons, keys, type and focus ring. They live in a root of
   their own, so their rules are added there, after those they have. What the booklet is stays: a red cover, two pages, a thread in the fold,
   pictures held by their corners, red ink. Its scale goes by halves (entry/index.js): one art pixel is always a whole number of pixels. */
const cap = (b) => `border:2px solid transparent;border-image:var(--b-${b}) 16 16 24 16 fill / 8px 8px 12px 8px / 0 0 4px 0;background:none;box-shadow:none`;
const plate = (p, out = 0) => `border:2px solid transparent;border-image:var(--f-plate-${p}) 12 fill / 6px / ${out}px;background:none;box-shadow:none`;
const RED = { k: "#0a0a0d", a: "#3b0c13", B: "#a3303e", e: "#c9b98f", b: "#6d1a24", C: "#f3eedf" };
const CSS = `
.stage.next{--px:"Silkscreen",monospace;--mono:"JetBrains Mono",ui-monospace,Menlo,monospace;--ink:#26221d;--red:#8a1f2b;--wax:#b3202f;--line:#c9b98f;--slip:#fbf8ee;--wood:#5a3a1e;--paper:var(--t-page);font:14px/22px var(--mono);font-variant-numeric:tabular-nums}
:where(.stage.next) button{image-rendering:pixelated}
/* the cover: the kit's stitched leather, in the booklet's red, over the edge of the pages */
.en-cover{inset:6px;z-index:2;pointer-events:none;clip-path:none;box-shadow:none;background:none;border:10px solid transparent;border-image:var(--cover) 36 / 18px / 0 round}
.en-cover i{display:none}
.en-pages,.en-req,.en-alert,.en-hello{background:var(--t-page) 0 0/96px}
.en-pages{box-shadow:0 0 0 2px var(--wood),14px 14px 0 2px #0a0a0d8c}
.en-req{box-shadow:0 0 0 2px var(--wood)}
.en-fold::after{background:repeating-linear-gradient(var(--wax) 0 16px,transparent 16px 24px)}

/* type: Silkscreen at 16, 24, 32; the small lines in the text's own letters */
.en-r h3,.en-spread h3,.en-head h3,.en-req h3,.en-alert h3,.en-hello h3{font:700 24px/28px var(--px);letter-spacing:0}
.en-r h4,.en-req h4,.en-colours h4,.en-saw h4,.en-from h4{font:700 14px/20px var(--mono);color:var(--red)}
.en-lead{font-size:15px;line-height:22px}
.en-holder b,.en-pass-t b,.en-title b{font:700 24px/26px var(--px);letter-spacing:0}
.en-title b{color:var(--red)}
.en-holder b.sm,.en-pass-t b.sm,.en-holder b.xs,.en-pass-t b.xs{font:400 16px/18px var(--px);letter-spacing:0}
.en-flag,.en-what b,.en-outfit b,.en-visa span,.en-kept{font:400 16px/16px var(--px);letter-spacing:0}
.en-doors h5{font:700 24px/28px var(--px)}
.en-facts dt{font:700 16px/22px var(--px)}
.en-facts dd{font-size:14px}
.en-tally b{font:700 32px/32px var(--px)}
.en-path b,.en-doors .en-path b{font:700 12px/16px var(--mono)}

/* lines: two tones, no dashes */
.en-steps{border-bottom:2px solid #cdc3a8;box-shadow:0 2px 0 #fff}
.en-foot{border-top:2px solid #cdc3a8;box-shadow:inset 0 2px 0 #fff}
.en-facts{border-top:2px solid #cdc3a8;box-shadow:inset 0 2px 0 #fff}
.en-facts div{border-bottom:2px solid #cdc3a8;box-shadow:0 2px 0 #fff}
.en-facts div.hot{background:#fff}
.en-trip{border:solid #d6cbad;border-width:2px 0}
.en-pass-p{border-right:2px solid #d6cbad}

/* the way through: a box pressed for where you are, a stamp for what is done */
.en-steps button{font:700 12px/14px var(--mono);letter-spacing:0;text-transform:none}
.en-steps i{border:0;width:44px;height:40px;background:var(--f-none);box-shadow:inset 0 0 0 2px #cdc3a8}
.en-steps .on i{${cap("wine")};margin-top:-4px}
.en-steps .past i,.en-steps .past:nth-child(even) i{transform:none;border:0;background:var(--slip);box-shadow:inset 0 0 0 2px var(--wax),inset 0 0 0 4px var(--slip),inset 0 0 0 6px #b3202f66}
.en-steps .on::after{bottom:-6px;width:16px;height:8px;margin-left:-8px;border:0;background:var(--red);transform:none;clip-path:polygon(6px 0,10px 0,10px 2px,12px 2px,12px 4px,14px 4px,14px 6px,16px 6px,16px 8px,0 8px,0 6px,2px 6px,2px 4px,4px 4px,4px 2px,6px 2px)}
.fresh .en-steps .new i{animation:u2-stamp .18s steps(4) .05s both}

/* buttons: bark for the one that counts, paper for the other, red for the way in (the loading screen's own) */
.en-b1,.en-b2,.en-b2.small{gap:10px;min-height:36px;padding:5px 16px;font:700 14px/18px var(--mono);letter-spacing:0;text-transform:none;transition:none}
.en-b2.small{min-height:32px;padding:4px 12px;font-size:13px;line-height:16px}
.en-b1{${cap("bark")};color:var(--slip)}
.en-b1.red{${cap("red")};color:#0a0a0d;min-height:44px;padding:8px 20px;font:700 16px/20px var(--px);text-transform:uppercase}
.en-b2,.en-b2.small{${cap("paper")};color:var(--ink)}
:is(.en-b1,.en-b2,.en-b1.red):is(:hover,:focus-visible):not([aria-disabled=true]){border-image-source:var(--b-wine);background:none;color:#fff}
:is(.en-b1,.en-b2):active:not([aria-disabled=true]){transform:translateY(4px);border-image-outset:0;border-image-width:8px;box-shadow:none}
:is(.en-b1,.en-b2)[aria-disabled=true]{${plate("paper")};color:#4a4236}
.en-lk{font:14px/20px var(--mono)}
.en-lk span{text-underline-offset:4px}
.stage.next :is(button,.en-sw):focus-visible,.en-sw:focus-within,.stage.next .en-sw:is(:focus-visible,:focus-within){outline:2px solid #1d6fd6;outline-offset:3px}

/* keys: dark on paper, light on a dark button */
.en-key,.en-keys .en-key,.en-keys div>.en-key,.en-pad .en-key{display:block;position:relative;top:-2px;box-sizing:border-box;min-width:24px;height:22px;margin:0 0 -4px;padding:0 4px;border:4px solid transparent;border-image:var(--b-dark) 16 16 24 16 fill / 8px 8px 12px 8px / 0 0 4px 0;background:none;box-shadow:none;color:#f3f0e7;font:400 16px/12px var(--px);letter-spacing:0;text-align:center;image-rendering:pixelated}
.en-b1 .en-key,.en-b1.red:is(:hover,:focus-visible) .en-key{border-image-source:var(--b-light);color:#0a0a0d}
.en-b1.red .en-key{border-image-source:var(--b-dark);color:#f3f0e7}
.en-lk[aria-disabled=true] .en-key,:is(.en-b1,.en-b2)[aria-disabled=true] .en-key{border-image:var(--f-plate-paper) 12 fill / 4px / 0;color:#4a4236}
.en-keys .en-key,.en-keys div>.en-key,.en-pad .en-key{top:0;min-width:32px;height:30px;margin:0 0 4px;padding:4px 6px 0;line-height:14px}
.en-pad{grid-template-columns:repeat(3,32px);gap:4px}
.en-keys .en-key[data-k=glisser]{padding:4px 6px 0 40px}
.en-keys .en-key[data-k=glisser]::before{content:"";position:absolute;left:4px;top:0;width:30px;height:22px;background:var(--i-m-glisser) 0 0/100% 100%}

/* slips, chips, cards: one paper plate */
.en-doors section,.en-pass,.en-tally div,.en-chg li,.en-quote,.en-outfit,.en-req pre,.en-try,.en-alert .en-swap{border:2px solid transparent;border-image:var(--f-plate-paper) 12 fill / 6px / 2px;background:var(--slip);background-clip:padding-box;box-shadow:none}
.en-alert .en-swap{border-image:none;background:none}
.en-quote img{margin-left:4px}
.en-flag{padding:4px 10px 5px;border:2px solid transparent;border-image:var(--f-plate-paper) 12 fill / 6px / 2px;background:var(--slip);background-clip:padding-box;box-shadow:none}
.en-flag.hot{border-image-source:var(--f-plate-wine);background:var(--red)}
.en-outfit{transition:none}
.en-outfit:is(:hover,:focus-visible){transform:translateY(2px);border-image-source:var(--f-plate-wine);color:var(--red)}
.en-outfit.on{border-image-source:var(--f-plate-wine);box-shadow:none;color:var(--red);background:#fff;background-clip:padding-box}
.en-outfit:active{transform:translateY(4px)}
.en-outfit.on::after,.en-tile.on::after{content:"";position:absolute;right:-5px;top:-8px;width:14px;height:18px;background:var(--g-s-red) 0 0/14px 18px;image-rendering:pixelated}
.en-inks i{box-shadow:inset 2px 2px 0 #ffffff59,inset -2px -2px 0 #00000040,0 0 0 2px var(--ink)}
.en-run i{border:0;box-shadow:inset 0 0 0 2px var(--ink)}

/* red ink, on whole pixels */
.en-photo.snap{transform:none}
.en-stamp,.en-visa .en-stamp,.en-photo .en-stamp{transform:none;font:700 24px/24px var(--px);letter-spacing:0;border:2px solid var(--wax);box-shadow:inset 0 0 0 2px var(--slip),inset 0 0 0 4px var(--wax);padding:10px 14px}
.en-visa{border:0;box-shadow:inset 0 0 0 2px #cdc3a8}
.en-visa .en-stamp{left:50%;top:50px;translate:round(-50%,1px)}
.en-kept{transform:none;gap:8px;min-height:36px;padding:0 12px;border:2px solid var(--wax);box-shadow:inset 0 0 0 2px var(--slip),inset 0 0 0 4px var(--wax)}
.fresh .en-photo .en-stamp{animation:u2-stamp .18s steps(4) .45s both}
.signed .en-visa .en-stamp{animation:u2-stamp .18s steps(4) .1s both}
@keyframes u2-stamp{0%{transform:scale(3);opacity:0}60%{opacity:1}100%{transform:none}}
.en-photo{box-shadow:0 0 0 2px var(--wood),4px 4px 0 2px #0000001f}
figure.on>.en-photo{box-shadow:0 0 0 4px var(--wax),4px 4px 0 4px #0000001f}
.en-alert,.en-hello{box-shadow:none;border:10px solid transparent;border-image:var(--f-leather) 36 / 18px / 0 round;background-clip:padding-box;filter:drop-shadow(6px 6px 0 #0a0a0d8c)}
.en-alert.min{${cap("paper")};color:var(--ink);font:700 14px/18px var(--mono);filter:none}

/* the wardrobe */
.en-turn{width:36px;height:32px;${cap("paper")}}
.en-turn:is(:hover,:focus-visible){border-image-source:var(--b-wine)}
.en-turn:is(:hover,:focus-visible) img{filter:invert(1)}
.en-turn:active{transform:translateY(4px);border-image-outset:0;border-image-width:8px}
.en-turn img{height:14px}
.en-rail2 button{border:0;padding:0 6px;font:13px/18px var(--mono)}
.en-rail2 b{letter-spacing:0;font-size:12px}
.en-rail2 button:is(:hover,:focus-visible):not(.on){background:#f8f3e6;box-shadow:inset 4px 0 0 #b3202f;outline:0}
.en-rail2 .on{border:2px solid transparent;border-image:var(--b-bark) 16 16 24 16 fill / 8px 8px 12px 8px / 0;background:none;box-shadow:none;padding:0 4px 4px;color:var(--slip)}
.en-rail2 .on b{white-space:nowrap}
.en-rail2 .try b::after{position:absolute;left:28px;top:4px;width:14px;height:18px;margin:0;background:var(--g-s-gold) 0 0/14px 18px}
.en-rail2 button{position:relative}
.en-sw{height:30px;box-shadow:inset 0 0 0 2px var(--ink),inset 4px 4px 0 #ffffff59,inset -4px -4px 0 #00000040}
.en-sw:hover{transform:none;outline:2px solid var(--ink);outline-offset:2px}
.en-sw.on{box-shadow:inset 0 0 0 2px var(--ink),inset 4px 4px 0 #ffffff59,inset -4px -4px 0 #00000040,0 0 0 2px var(--slip),0 0 0 4px #b3202f;outline:0}
.en-sw.on::after{content:none}
.en-sw.free::before{font:700 16px/1 var(--px)}
.en-shelves{gap:4px;border-bottom:2px solid var(--wood)}
.en-shelves button:not(.en-lk){height:36px;padding:0 14px;border:0;background:#d4ccb6;box-shadow:inset 0 2px 0 #ece5d2;font:400 16px/16px var(--px);letter-spacing:0}
.en-shelves button:not(.on,.en-lk):hover{background:#e4dcc4}
.en-shelves button.on:not(.en-lk){height:36px;margin-bottom:0;background:var(--wood);color:#fff;box-shadow:inset 0 2px 0 #8a5a2e}
.en-shelves .en-lk{font:13px/20px var(--mono)}
.en-tile{border:2px solid transparent;border-image:var(--f-plate-paper) 12 fill / 6px / 0;background:var(--slip);background-clip:padding-box;box-shadow:none;transition:none}
.en-tile:is(:hover,:focus-visible){transform:none;border-image-source:var(--f-plate-wine);outline:0}
.en-tile:active{transform:translateY(2px)}
.en-tile.on{border-image-source:var(--f-plate-wine);background:#fff;background-clip:padding-box;box-shadow:none}
.en-tile.sold{border-top-width:2px}
.en-tile.sold img:first-child{box-shadow:inset 0 4px 0 var(--r)}
.en-tile.sold::before{content:"";position:absolute;left:2px;right:2px;top:2px;height:4px;background:var(--r)}
.en-tile.sold em{margin:0 2px 2px;height:18px;padding:0;font:400 16px/16px var(--px)}
.en-tile em,.en-tile.mine em{font:700 12px/14px var(--mono);transform:none}
.en-tile.sold em{font:700 12px/14px var(--mono)}
.en-what em{padding:2px 8px;font:700 12px/16px var(--mono);text-shadow:none;color:oklch(from var(--r) calc((.6 - l) * 1000) 0 0);box-shadow:inset 0 2px 0 #ffffff40,inset 0 -2px 0 #00000040}
.en-try{border-image-source:var(--f-plate-wine)}
.closet .en-foot{background:none}
@media (prefers-reduced-motion:reduce){.stage.next *{animation:none!important;transition:none!important}}
`;
let cover = null;
UI2.entry = (root) => {
  cover ??= leather(true, RED);
  addRules(`:host{--cover:url(${cover})}` + CSS, root);
};
