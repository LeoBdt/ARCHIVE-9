import { spin } from "../engine/loop.js";
import { $, REDUCED, V } from "../engine/boot.js";
import { HASH, S, hv } from "../engine/three-setup.js";
import { UNITS } from "../actors/units.js";
import { SECRETS, carnet, found, secretNear } from "../world/surroundings.js";
import { player } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { mapOpen } from "../camera/views.js";
import { CHOICES, OPT, saveOpt } from "./options.js";
import { AUDIO, SECRET_T, WELCOME_T, cue } from "../sound/audio.js";
import { ANN, CINE, annCut, announce, finaleOwed } from "./announce-queue.js";
import { PROGRESS, SUBS, ZN, ZONES, bookOpen, secretId } from "../world/places.js";
import { BN_LOOKS, BSE, FIN, FIN_TITLE, SECRET_MS, bannerPlay, bnDate, bnEsc, bnGem, bnHold, bnN, bnStage, bookBump, lookOf, secretCtx, secretFly, secretShow, set_secretShow, set_bnHold } from "./banners.js";
import { FW, secretWorld } from "../world/finale-secrets.js";
import { LX, LX_TITLE, lxScreen, placesDate, set_lxScreen } from "../world/finale-places.js";
import { ARCH_N, AX, AX_T, AX_TITLE, archDate, axScreen, set_axScreen } from "../world/finale-archives.js";
import { portrait } from "./portraits.js";

/* ---------- the rare big moments and the secrets, as chosen on 25/12 (choix/interfaces.html) ----------
   Red hanging banner: the welcome (first time, back) and the three finales' titles. Cream paper stays for what is found often (land, place).
   A secret: a key prompt where it lies, then the « écrin »: the case opens, the gem rises and shines, its number, its name, its line on paper.
   Everything here is added on top of 76-banners.js, 77-finale.js, 77-lieux.js and 78-archives.js: their clocks, queue and skip paths are kept.
   Rule of the looks: what must be read rests in its final state by plain CSS. Animations only come FROM a hidden state (no last keyframe,
   no fill forwards to hold a text), so a text can never stay half shown. Only decorations (.fx) and exits rest hidden. */
const U2 = { land: null };
const u2css = (s) => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: s }));
// its own stage for the titles of the finales that live in #lx and #ax: over the black bars and the cut to black (#cine is 4), over every panel (6)
let U2S;
const u2Sparks = (cls, n, spread) => `<b class="u2sp fx ${cls}">${bnN(n, (i) => `<u style="--x:${Math.round((i / (n - 1) - 0.5) * spread)}px;--y:${28 + ((i * 37) % 46)}px"></u>`)}</b>`;
// d: { k, title, counts: [[value, label]], todo, date, say, nine: the nine faces, cine: no chip (the cutscene's own bar says which keys pass it) }.
// at: when it drops, in CSS time from the start of its .bn
function u2Banner(d, at = "0s") {
  const nine = d.nine ? `<div class="u2nn">${Object.keys(UNITS).map((k) => `<div><img src="${portrait(+k)}" alt="">A${k}</div>`).join("")}</div>` : "";
  return `<div class="u2w" style="--at:${at}"><div class="u2o"><div class="u2i"><div class="u2sw"><div class="u2cl"><div class="u2seal"><i></i><u></u></div>`
    + `${d.k ? `<div class="k">${bnEsc(d.k)}</div>` : ""}<h2>${bnEsc(d.title)}</h2><div class="u2rb">${d.counts.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join("")}</div>`
    + `${d.todo ? `<p class="td">${bnEsc(d.todo)}</p>` : ""}${nine}${d.date ? `<p class="td">${bnEsc(d.date)}</p>` : ""}${d.say ? `<p class="sg">${bnEsc(d.say)}</p>` : ""}</div></div>`
    + `${d.cine ? "" : `<span class="u2go"><kbd class="u2k">Entrée</kbd>continuer</span>`}${u2Sparks("l", 6, 90)}${u2Sparks("r", 6, 90)}${u2Sparks("m", 8, 220)}</div></div></div>`;
}
const u2Pl = (n, one, many) => (n > 1 ? many : one);
// the welcome: what there is to find the first time, what you found when you come back (the numbers are the world's own)
function u2Welcome(c) {
  const Z = ZONES.length, P = SUBS.length, K = SECRETS.length, lab = [u2Pl(Z, "contrée", "contrées"), u2Pl(P, "lieu", "lieux"), u2Pl(K, "secret", "secrets")];
  if (!c.back) return { k: c.k, title: c.name, counts: [[Z, lab[0]], [P, lab[1]], [K, lab[2]]], todo: "à découvrir" };
  const zn = Object.keys(PROGRESS.zones).length, sn = SUBS.filter((s) => PROGRESS.subs[s.id]).length, kn = SECRETS.filter((s) => s.found).length;
  const last = [...Object.values(PROGRESS.zones), ...Object.values(PROGRESS.subs), ...Object.values(PROGRESS.secrets)].sort().pop();
  return { k: c.k, title: c.name, counts: [[`${zn} / ${Z}`, lab[0]], [`${sn} / ${P}`, lab[1]], [`${kn} / ${K}`, lab[2]]], date: last ? `Dernière découverte le ${bnDate(last)}` : "" };
}
// every place, the nine ARCHIVE: their title is an element those shows turn on and off themselves (LX.sign, AX.sign); it becomes the banner, on its own stage
function u2Sign(old, d, ms) {
  old.remove(); const el = document.createElement("div"); el.className = "bn u2b"; el.style.setProperty("--d", ms + "ms"); el.style.display = "none"; el.innerHTML = u2Banner(d);
  U2S.replaceChildren(el); return el;
}

/* --- a secret: the prompt, then the « écrin » --- */
// the reveal's own beats, on the clock its sound already follows (SECRET_T): the case opens, the gem is out and shines on the burst,
// the number is stamped on the count, then the name, the line, the row; the gem leaves for the notebook at `fly`
let EC;
// one diamond per secret while the row fits under the paper (540 px wide, 23 px a diamond): up to 23, beyond that the plate alone says it
const EC_ROW_MAX = 23;
// where the gem rests on screen: the block is 540 px tall at most (two lines of name, four of text), centred, never higher than 8 % of the window
const ecTop = () => Math.max(innerHeight * 0.08, innerHeight / 2 - 270);
// sparks in the world around you when the gem shines: six small bursts on a ring of 1.6 m and one over your head (about 70 cubes that live under a second)
function ecWorld() {
  const p = player.position;
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; burst(V(p.x + Math.cos(a) * 1.6, p.y + 0.4, p.z + Math.sin(a) * 1.6), i % 2 ? "#f5d76e" : "#fffbe0", 8, 3.2); }
  burst(V(p.x, p.y + 2.2, p.z), "#f5d76e", 22, 4.5);
}

/* --- Entrée (or a click on the chip): the banner lifts, the gem leaves for the notebook, without waiting for the end.
   During a cutscene the keys belong to it (GATEKEEP: any key skips the finale), so this only answers once you have your hands back --- */
function u2Continue() {
  U2.why = "cine"; if (CINE.cur || S.intro) return false;
  U2.why = "none"; const bn = [...document.querySelectorAll("#bstage .bn, #bsecret .bn")].find((b) => b.querySelector(".u2w, .ecw")); if (!bn) return false;
  const secret = !!bn.querySelector(".ecw"), all = bn.getAnimations({ subtree: true }), out = all.find((a) => a.animationName === (secret ? "ecout" : "u2up")); U2.why = "anim " + all.map((a) => a.animationName).join(","); if (!out) return false;
  // where the leaving starts, on the look's own clock
  const d = parseFloat(bn.style.getPropertyValue("--d")), to = secret ? SECRET_T.fly * 1000 : d - 500, cur = +out.currentTime, jump = to - cur;
  U2.why = `late ${d} ${cur}`; if (!(jump > 0)) return false; U2.why = "";
  for (const a of all) if (a.currentTime != null) a.currentTime = +a.currentTime + jump;
  if (FW.on && FW.frozen == null && !secret && bn.parentNode === BSE) FW.t0 -= jump;
  if (secret && U2.land) { clearTimeout(U2.land.timer); U2.land.timer = setTimeout(U2.land.fn, (SECRET_T.land - SECRET_T.fly) * 1000); }
  annCut(d - to); return true;
}
const u2Box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };

export function init() {
// its own stage for the titles of the finales that live in #lx and #ax: over the black bars and the cut to black (#cine is 4), over every panel (6)
U2S = bnStage("u2s");

/* --- the red banner --- */
u2css(`
#u2s,.bst:has(.u2w),.bst:has(.ecw){z-index:7}
.bn.u2b,.bn:has(.u2w),.bn:has(.ecw){animation:none}
.u2dim{position:absolute;inset:0;z-index:0;background:#0a0a0d;opacity:0;animation:u2dim var(--d) linear both}
@keyframes u2dim{0%{opacity:0}6%,90%{opacity:.45}100%{opacity:0}}
.u2w{position:absolute;z-index:1;left:0;right:0;top:0;display:flex;justify-content:center}
.u2o{animation:u2up .45s steps(7) calc(var(--d) - .5s) forwards}
@keyframes u2up{to{transform:translateY(-110%)}}
.u2i{position:relative;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(6px 6px 0 #0a0a0d99);animation:u2drop .5s linear var(--at,0s) backwards}
@keyframes u2drop{0%{transform:translateY(-104%);animation-timing-function:cubic-bezier(.5,0,1,.6)}72%{transform:translateY(0)}84%{transform:translateY(-14px)}}
.u2sw{transform-origin:50% 0;animation:u2sway 1.5s ease-in-out calc(var(--at,0s) + .45s) backwards}
@keyframes u2sway{0%{transform:rotate(0)}22%{transform:rotate(1.1deg)}50%{transform:rotate(-.8deg)}78%{transform:rotate(.4deg)}}
.u2cl{box-sizing:content-box;width:min(600px,calc(88vw - 60px));margin-top:-14px;padding:36px 30px 64px;background:#b3202f;box-shadow:inset 8px 0 0 #8a1f2b,inset -8px 0 0 #8a1f2b,inset 12px 0 0 #f5d76e,inset -12px 0 0 #f5d76e;clip-path:polygon(0 0,100% 0,100% 100%,50% calc(100% - 44px),0 100%);text-align:center;display:flex;flex-direction:column;align-items:center}
.u2seal{position:relative;flex:none;width:84px;height:84px;--oct:polygon(30% 0,70% 0,70% 6%,85% 6%,85% 15%,94% 15%,94% 30%,100% 30%,100% 70%,94% 70%,94% 85%,85% 85%,85% 94%,70% 94%,70% 100%,30% 100%,30% 94%,15% 94%,15% 85%,6% 85%,6% 70%,0 70%,0 30%,6% 30%,6% 15%,15% 15%,15% 6%,30% 6%);animation:u2stamp .3s steps(5) calc(var(--at,0s) + .4s) backwards}
@keyframes u2stamp{0%{transform:scale(2.3)}}
.u2seal::before,.u2seal i{content:"";position:absolute;inset:0;background:#d9a520;clip-path:var(--oct)}
.u2seal i{inset:8%;background:#b3202f;box-shadow:inset -4px -4px 0 #8a1f2b,inset 4px 4px 0 #d0404e}
.u2seal u{position:absolute;left:25%;top:27%;width:50%;height:46%;background:#f3d9a0;clip-path:polygon(0 25%,25% 55%,50% 5%,75% 55%,100% 25%,100% 95%,0 95%)}
.u2cl .k{margin-top:12px;font:700 12px "Silkscreen",monospace;letter-spacing:4px;color:#f5d76e}
.u2cl h2{margin:10px 0 12px;font:700 28px/34px "Silkscreen",monospace;letter-spacing:3px;color:#fff;overflow-wrap:anywhere}
.u2rb{display:flex;flex-wrap:wrap;justify-content:center;background:#e9e4d6;color:#33333b;border:3px solid #5a3a1e;margin:0 -50px;padding:0 20px;box-shadow:0 4px 0 #5e141d;animation:u2rb .3s steps(6) calc(var(--at,0s) + .55s) backwards}
@keyframes u2rb{0%{transform:scaleX(.05)}}
.u2rb div{padding:8px 18px 7px;border-left:2px dashed #5a3a1e;white-space:nowrap}
.u2rb div:first-child{border-left:0}
.u2rb b{font:700 22px "Silkscreen",monospace;color:#8a1f2b;margin-right:8px}
.u2rb span{font:700 11px "Silkscreen",monospace;text-transform:uppercase;letter-spacing:1.5px}
.u2cl .td{margin:12px 0 0;font:13px "JetBrains Mono",monospace;color:#fff}
.u2cl .sg{margin:8px 0 0;font:700 15px "JetBrains Mono",monospace;color:#fff}
.u2nn{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:12px 0 0}
.u2nn div{text-align:center;font:700 10px "Silkscreen",monospace;color:#fff}
.u2nn img{width:36px;height:36px;margin-bottom:3px;background:#2b2b35;box-shadow:inset 0 0 0 3px #16161c}
.u2k{display:inline-block;font:400 10px "Silkscreen",monospace;text-transform:uppercase;padding:3px 7px 2px;background:#e9e9ee;color:#0a0a0d;box-shadow:0 3px 0 #8d8d98;white-space:nowrap;line-height:12px;vertical-align:middle}
.u2k.gd{background:#f5d76e;box-shadow:0 4px 0 #a87a10;font-size:14px;padding:6px 11px 4px;line-height:16px}
.u2go{display:inline-flex;align-items:center;gap:9px;margin-top:-26px;padding:6px 12px 7px 8px;background:#0d0d12;border:2px solid #e9e9ee;box-shadow:4px 4px 0 #0a0a0d99;font:12px "JetBrains Mono",monospace;color:#e9e9ee;white-space:nowrap;pointer-events:auto;cursor:pointer}
.u2sp{position:absolute;bottom:22px}
.u2sp.l{left:6px}.u2sp.r{right:6px}.u2sp.m{left:50%;bottom:64px}
.u2sp u{position:absolute;width:6px;height:6px;margin:-3px;background:#f5d76e;box-shadow:2px 2px 0 #0a0a0d99;opacity:0;animation:u2spark .8s steps(10) calc(var(--at,0s) + .36s)}
.u2sp u:nth-child(odd){background:#fffbe0}
@keyframes u2spark{0%{opacity:1;transform:translate(0,0)}60%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y))}}
`);
// the banner lands on the stamp of its sound (WELCOME_T.stamp): the drop takes 0.36 s to touch
BN_LOOKS.welcome[0] = { id: "rb", label: "Bannière rouge", ms: (c) => (c.back ? WELCOME_T.back : WELCOME_T.end) * 1000, peak: 4200,
  html: (c) => `<div class="u2dim fx"></div>${u2Banner(u2Welcome(c), `${Math.max(0, WELCOME_T.stamp - 0.36).toFixed(2)}s`)}` };
// every secret: the banner takes the place of the great seal and its plate, and lands where the seal did (FIN.lock)
{
  const L = BN_LOOKS.finale[0], html0 = L.html;
  L.html = (c) => {
    const t = document.createElement("template"); t.innerHTML = html0(c);
    const b = document.createElement("template"); b.innerHTML = u2Banner({ title: FIN_TITLE, counts: [[`${c.of} / ${c.of}`, u2Pl(c.of, "secret", "secrets")]], date: `Le ${c.date}`, say: "Tu connais maintenant toute mon histoire." }, `${(FIN.lock - 0.36).toFixed(2)}s`);
    t.content.querySelector(".fwrap")?.replaceWith(b.content); return t.innerHTML;
  };
}
{
  const lx0 = lxScreen, ax0 = axScreen;
  set_lxScreen(() => {
    lx0(); const T_ = LX.T, Z = ZONES.length, P = SUBS.length;
    // shown from half a second before the signing to 0.4 s into the dive (lxDraw): it lifts just before
    LX.sign = u2Sign(LX.sign, { title: LX_TITLE, counts: [[`${Z} / ${Z}`, u2Pl(Z, "contrée", "contrées")], [`${P} / ${P}`, u2Pl(P, "lieu", "lieux")]], date: `Le ${placesDate()}`, say: "J'ai posé une rose des vents au col du Sud.", cine: true }, (T_.dive - T_.sign + 0.9) * 1000);
  });
  set_axScreen(() => {
    ax0(); const T_ = AX_T;
    // shown from the chord; gone 0.25 s before the cut to black that brings you back (the dip starts 0.2 s before it).
    // The nine faces are not drawn on it: the row along the bottom already names them, and the banner must stay clear of ARCHIVE-9 on its throne
    AX.sign = u2Sign(AX.sign, { title: AX_TITLE, counts: [[`${ARCH_N} / ${ARCH_N}`, "ARCHIVE"]], cine: true, date: `Le ${archDate()}`, say: "Tu connais toute mon équipe." }, (T_.back - T_.chord - 0.25) * 1000);
  });
}

/* --- a secret: the prompt, then the « écrin » --- */
// the reveal's own beats, on the clock its sound already follows (SECRET_T): the case opens, the gem is out and shines on the burst,
// the number is stamped on the count, then the name, the line, the row; the gem leaves for the notebook at `fly`
EC = { open: 0.3, rise: 0.35, name: SECRET_T.count + 0.3, text: SECRET_T.count + 0.7, row: SECRET_T.count + 1.1, go: SECRET_T.count + 1.4 };
{
  const B = SECRET_T.burst, C = SECRET_T.count, F = SECRET_T.fly, pc = (s) => ((s / SECRET_T.end) * 100).toFixed(1) + "%";
  u2css(`
#u2pr{position:fixed;z-index:4;left:50%;bottom:22%;transform:translateX(-50%);display:none;align-items:center;gap:12px;padding:9px 16px 10px 10px;border:3px solid #f5d76e;background:#0d0d12;box-shadow:4px 4px 0 #0a0a0d99;font:700 13px "Silkscreen",monospace;text-transform:uppercase;letter-spacing:1.5px;color:#f5d76e;white-space:nowrap;cursor:pointer}
#u2pr.on{display:flex;animation:u2prin .25s steps(5)}
#u2pr.on .u2k{animation:u2prk 1.2s steps(2) infinite}
@keyframes u2prin{0%{transform:translateX(-50%) translateY(12px) scale(.7)}}
@keyframes u2prk{50%{transform:translateY(3px);box-shadow:0 1px 0 #a87a10}}
.ecv{position:absolute;inset:0;z-index:0;background:#0a0a0d;opacity:0;animation:ecveil var(--d) linear both}
@keyframes ecveil{0%{opacity:0}4%,${pc(F)}{opacity:.72}${pc(F + 0.8)},100%{opacity:0}}
.ecfl{position:absolute;inset:0;z-index:0;background:radial-gradient(ellipse at 50% var(--gy),#fffbe0 0%,#f5d76e99 22%,transparent 62%);opacity:0;animation:ecfl .7s steps(9) ${B}s}
@keyframes ecfl{0%{opacity:.95}100%{opacity:0}}
.ecw{position:absolute;z-index:1;left:0;right:0;top:var(--top);display:flex;justify-content:center}
.eco{width:min(540px,92vw);display:flex;flex-direction:column;align-items:center;animation:ecout .4s steps(6) ${F + 0.45}s forwards}
@keyframes ecout{to{opacity:0;transform:translateY(-26px) scale(.92)}}
.ectop{position:relative;width:100%;height:150px}
.ecrw{position:absolute;left:50%;top:96px;animation:ecrin .5s steps(8) ${B}s backwards}
@keyframes ecrin{0%{transform:scale(0) rotate(-50deg)}60%{transform:scale(1.25) rotate(-8deg)}}
.ecrays{position:absolute;left:0;top:0;animation:ecrot 24s linear infinite}
@keyframes ecrot{to{transform:rotate(360deg)}}
.ecrays i{position:absolute;left:-6px;top:-150px;width:12px;height:150px;transform-origin:50% 100%;transform:rotate(var(--a));background:linear-gradient(to top,#fffbe0 0 28%,#f5d76e 28% 56%,#f5d76e99 56% 78%,#f5d76e4d 78%)}
.ecrays i:nth-child(even){top:-100px;height:100px;width:6px;left:-3px}
.ecbm{position:absolute;left:50%;top:96px;opacity:0;animation:ecbm .9s steps(12) ${B}s}
.ecbm i{position:absolute;left:-2px;top:-46vh;width:4px;height:46vh;transform-origin:50% 100%;transform:rotate(var(--a));background:linear-gradient(to top,#fffbe0,#f5d76e00)}
@keyframes ecbm{0%{opacity:1;transform:scale(.15) rotate(0)}40%{opacity:1}100%{opacity:0;transform:scale(1.5) rotate(14deg)}}
.ecsh{position:absolute;left:50%;top:96px;width:60px;height:60px;margin:-30px;box-sizing:border-box;border:7px solid #fffbe0;opacity:0;animation:ecsh .55s steps(9) ${B}s}
@keyframes ecsh{0%{opacity:1;transform:rotate(45deg) scale(.5)}100%{opacity:0;transform:rotate(45deg) scale(6.5)}}
.eccf{position:absolute;left:50%;top:96px}
.eccf u{position:absolute;width:7px;height:7px;margin:-3px;background:var(--c);box-shadow:2px 2px 0 #0a0a0d99;opacity:0;animation:eccf 1.3s steps(16) calc(${B}s + var(--w))}
@keyframes eccf{0%{opacity:1;transform:rotate(var(--a)) translateX(14px);translate:0 0}50%{opacity:1;transform:rotate(var(--a)) translateX(var(--r));translate:0 8px}100%{opacity:0;transform:rotate(var(--a)) translateX(calc(var(--r) + 20px));translate:0 110px}}
.ecmt{position:absolute;left:50%;top:150px}
.ecmt u{position:absolute;left:var(--x);width:5px;height:5px;background:#fffbe0;box-shadow:0 0 0 2px #f5d76e66;opacity:0;animation:ecmt 2.8s linear calc(${B + 0.4}s + var(--w)) infinite}
@keyframes ecmt{0%{opacity:0;transform:translateY(40px)}15%,70%{opacity:1}100%{opacity:0;transform:translateY(-170px)}}
.ecgm{position:absolute;z-index:2;left:50%;top:96px;--g:84px;margin:-42px;animation:ecrise ${(B - EC.rise).toFixed(2)}s cubic-bezier(.2,.8,.3,1) ${EC.rise}s backwards}
@keyframes ecrise{0%{transform:translateY(112px) scale(.22)}}
.ecgm .p{display:block;animation:ecpulse .5s steps(7) ${B}s backwards,ecbob 2.6s ease-in-out ${B + 0.6}s infinite}
@keyframes ecpulse{0%{transform:scale(1)}30%{transform:scale(1.6)}}
@keyframes ecbob{50%{transform:translateY(-6px)}}
.ecbox{position:absolute;z-index:3;left:50%;top:172px;width:132px;height:76px;margin-left:-66px;opacity:0;animation:ecbox ${(B + 0.75).toFixed(2)}s linear}
@keyframes ecbox{0%{opacity:1;transform:translateY(34px) scale(.3)}9%{opacity:1;transform:translateY(-6px) scale(1.08)}14%{opacity:1;transform:none}78%{opacity:1;transform:none}100%{opacity:0;transform:translateY(40px) scale(.9)}}
.ecbox .ba{position:absolute;left:0;right:0;bottom:0;height:46px;background:#2b2118;border:4px solid #f5d76e;box-sizing:border-box;box-shadow:inset 0 0 0 3px #2b2118,inset 0 0 0 5px #a87a10}
.ecbox .ba::after{content:"";position:absolute;left:50%;top:-4px;width:18px;height:16px;margin-left:-9px;background:#f5d76e;box-shadow:inset 0 -4px 0 #a87a10}
.ecbox .in{position:absolute;left:8px;right:8px;bottom:42px;height:0;background:#8a1f2b;box-shadow:inset 0 5px 0 #5e141d;animation:ecin .25s steps(4) ${EC.open}s forwards}
@keyframes ecin{to{height:16px}}
.ecbox .li{position:absolute;left:0;right:0;bottom:42px;height:34px;background:#3a2c1e;border:4px solid #f5d76e;box-sizing:border-box;box-shadow:inset 0 0 0 3px #3a2c1e,inset 0 0 0 5px #a87a10;transform-origin:0 100%;animation:eclid .3s steps(6) ${EC.open}s forwards}
@keyframes eclid{to{transform:translate(-6px,4px) rotate(-104deg)}}
.ecbox .co{position:absolute;left:14px;right:14px;bottom:46px;height:150px;background:linear-gradient(to top,#fffbe0cc,#f5d76e00);clip-path:polygon(22% 100%,78% 100%,100% 0,0 0);opacity:0;animation:ecco ${(B - EC.open + 0.3).toFixed(2)}s steps(8) ${EC.open + 0.05}s}
@keyframes ecco{0%{opacity:0}25%,70%{opacity:1}100%{opacity:0}}
.ecmd{position:relative;z-index:2;display:flex;align-items:baseline;gap:10px;padding:5px 18px 4px;background:#0d0d12;border:3px solid #f5d76e;font-family:"Silkscreen",monospace;text-transform:uppercase;color:#f5d76e;letter-spacing:3px;font-size:14px;animation:ecstamp .3s steps(5) ${C}s backwards}
.ecmd b{font-size:30px;color:#fffbe0;letter-spacing:0}
@keyframes ecstamp{0%{opacity:0;transform:scale(2.4)}60%{opacity:1;transform:scale(.9)}}
.eco h2{margin:14px 0 12px;font:700 34px/38px "Silkscreen",monospace;letter-spacing:3px;color:#f5d76e;text-align:center;text-shadow:4px 4px 0 #0a0a0d;overflow-wrap:anywhere;animation:ecname .35s steps(6) ${EC.name}s backwards}
@keyframes ecname{0%{opacity:0;transform:translateY(-10px) scale(1.5)}}
.ectx{box-sizing:border-box;width:100%;padding:16px 22px 15px;text-align:center;font:700 16px/1.5 "JetBrains Mono",monospace;background:#e9e4d6;color:#33333b;border:3px solid #5a3a1e;box-shadow:inset 0 0 0 2px #e9e4d6,inset 0 0 0 4px #c9b98f,4px 4px 0 #0a0a0d99;animation:ecup .4s steps(5) ${EC.text}s backwards}
@keyframes ecup{0%{opacity:0;transform:translateY(14px)}}
.ecsl{display:flex;flex-wrap:wrap;justify-content:center;gap:9px;margin:16px 0 14px}
.ecsl i{width:14px;height:14px;box-sizing:border-box;transform:rotate(45deg);border:3px solid #e9e9ee;background:#0d0d12;animation:ecdot .2s steps(3) calc(${EC.row}s + var(--i) * 40ms) backwards}
.ecsl i.ok{background:#d9a520;border-color:#d9a520}
.ecsl i.new{background:#fffbe0;border-color:#f5d76e;box-shadow:0 0 0 3px #f5d76e66}
@keyframes ecdot{0%{transform:rotate(45deg) scale(0)}}
.ecgo{display:inline-flex;align-items:center;gap:9px;font:12px "JetBrains Mono",monospace;color:#e9e9ee;white-space:nowrap;text-shadow:2px 2px 0 #0a0a0d;pointer-events:auto;cursor:pointer;animation:ecup .3s steps(4) ${EC.go}s backwards}
.ecgo .u2k{text-shadow:none}
.ecfly{position:absolute;z-index:5;left:50%;top:96px;margin:calc(var(--g) / -2);opacity:0;animation:ecfly .7s cubic-bezier(.45,0,.85,.55) calc(${F}s + var(--w,0ms))}
.ecfly .gm i{background:#fffbe0;box-shadow:0 0 0 2px #f5d76e,0 0 0 4px #0a0a0d}
@keyframes ecfly{0%{opacity:1;transform:scale(1.6)}25%{opacity:1;transform:translate(calc(var(--fx) * .12),calc(var(--fy) * .12 - 34px)) scale(1.2)}96%{opacity:1}100%{opacity:0;transform:translate(var(--fx),var(--fy)) scale(.5)}}
@media (max-height:640px){.ectop{height:120px}.ecrw,.ecbm,.ecsh,.eccf,.ecgm,.ecfly{top:70px}.ecbox{top:140px}.eco h2{font-size:24px;line-height:28px;margin:8px 0}.ectx{font-size:14px;padding:10px 16px}}
`);
}
BN_LOOKS.secret[0] = { id: "ecrin", label: "Écrin", ms: SECRET_MS, peak: 4600,
  prep: (c) => { c.top = Math.round(ecTop()); secretFly(c, c.top + 96); },
  html: (c) => `<div class="ecv fx"></div><div class="ecfl fx" style="--gy:${c.top + 96}px"></div><div class="ecw" style="--top:${c.top}px"><div class="eco"><div class="ectop">`
    + `<div class="ecbm fx">${bnN(10, (i) => `<i style="--a:${i * 36 + 9}deg"></i>`)}</div><div class="ecrw"><div class="ecrays">${bnN(24, (i) => `<i style="--a:${i * 15}deg"></i>`)}</div></div><span class="ecsh fx"></span>`
    + `<b class="eccf fx">${bnN(34, (i) => `<u style="--a:${Math.round(i * (360 / 34) + (i % 3) * 7)}deg;--r:${90 + ((i * 37) % 130)}px;--c:${["#f5d76e", "#fffbe0", "#b3202f", "#d9a520"][i % 4]};--w:${(i % 5) * 30}ms"></u>`)}</b>`
    + `<b class="ecmt fx">${bnN(12, (i) => `<u style="--x:${Math.round((((i * 53) % 12) / 11 - 0.5) * 420)}px;--w:${((i * 7) % 12) * 230}ms"></u>`)}</b>`
    + `<span class="ecgm"><span class="p">${bnGem}</span></span><div class="ecbox fx"><i class="co"></i><i class="in"></i><i class="li"></i><i class="ba"></i></div>`
    + bnN(3, (i) => `<div class="ecfly fx" style="--fx:${c.fx}px;--fy:${c.fy}px;--w:${i * 70}ms;--g:${18 - i * 5}px">${bnGem}</div>`)
    + `</div><div class="ecmd"><span>Secret</span><b>${c.n}</b><span>sur ${c.of}</span></div><h2>${bnEsc(c.name)}</h2><div class="ectx">${bnEsc(c.text)}</div>`
    + `${c.of <= EC_ROW_MAX ? `<div class="ecsl">${SECRETS.map((s, i) => `<i class="${s === c.s ? "new" : s.found ? "ok" : ""}" style="--i:${i}"></i>`).join("")}</div>` : `<div class="ecsl"></div>`}`
    + `<span class="ecgo"><kbd class="u2k">Entrée</kbd>ranger dans le carnet</span></div></div>` };
// same contract as before (76-banners.js): found() calls it once the secret is counted; the notebook counts the gem when its spark lands
set_secretShow(function (s, n, tried = false, freeze = null) {
  const look = lookOf("secret"), c = secretCtx(s, n);
  if (freeze != null) return bannerPlay(look, c, BSE, freeze);
  if (!tried) { ANN.owed++; carnet?.(); }
  announce("secret", () => {
    const ms = bannerPlay(look, c, BSE); cue("secret"); secretWorld(s);
    setTimeout(ecWorld, SECRET_T.burst * 1000);
    const land = () => { U2.land = null; if (!tried) ANN.owed--; carnet?.(); bookBump(!tried); };
    U2.land = { fn: land, timer: setTimeout(land, REDUCED ? 0 : SECRET_T.land * 1000) };
    if (n === SECRETS.length && !tried) finaleOwed("secrets");
    return ms;
  });
});
// the prompt where a secret lies, the only one (Léo, 27/12: a second one in the bottom line stood in for it while a place was announced):
// the key E, or a click on it. It gives way to the map, the notebook, and the reveal of another secret
{
  const pr = document.createElement("div"); pr.id = "u2pr"; pr.innerHTML = `<kbd class="u2k gd">E</kbd>Dévoiler le secret`; document.body.append(pr);
  pr.onclick = () => { const s = secretNear(); if (s && !mapOpen()) found(s); };
  // five times a second is enough for something you walk onto
  setInterval(() => pr.classList.toggle("on", !!secretNear() && !mapOpen() && !bookOpen() && !document.querySelector("#bsecret .bn")), 200);
}
addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.repeat && u2Continue()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener("click", (e) => { if (e.target.closest?.(".u2go, .ecgo")) u2Continue(); });

/* --- sounds (sons/README.md, « Ajouts du 25/12 »): the seal's stroke, the gem, the nine ARCHIVE's finale. The old ones stay in sons/ --- */
Object.assign(AUDIO.mean, { seal_bell: -22.2, gem_shine: -22.3, gem_ting: -28.3, arch_final: -19, arch_minor: -19.9 });
AUDIO.sounds.lock = [["secret_thump", 0, 0], ["chop", -2, 0], ["seal_bell", -5, 0.05]];
// the clasp as the lid opens, the rise while the gem comes out, then on the burst the bell tree, a triangle and the low stroke; the count's stamp; the coins in the notebook
AUDIO.sounds.secret_gem = [["metalLatch", -8, EC.open], ["secret_rise", -3, 0], ["secret_thump", 2, SECRET_T.burst], ["gem_shine", 0, SECRET_T.burst], ["gem_ting", -4, SECRET_T.burst + 0.02], ["chop", -5, SECRET_T.count], ["handleCoins", -4, SECRET_T.land]];
// arch_final's great chord is 0.9 s into the file, like the old one's (the cue starts 0.9 s before AX_T.chord); arch_minor's second chord is at 0.75 s
AUDIO.sounds.arch_minor = [["arch_minor", 0, 0.15]];
{
  Object.assign(AUDIO.cues["arch-chord"], { id: "arch_final", db: -18 });
  // Options > Découvertes > « Secret : son »: the new one comes first and becomes the choice once; the two before stay offered
  const ch = CHOICES.find((x) => x[1] === "secret");
  if (ch && Array.isArray(ch[2]) && !ch[2].some(([v]) => v === "secret_gem")) ch[2].unshift(["secret_gem", "Arbre à cloches"]);
  let saved = null; try { saved = JSON.parse(localStorage.getItem("a9-opts") ?? "{}").secret; } catch {}
  if (OPT.u2snd !== 1 || saved === "secret_gem") { OPT.secret = "secret_gem"; if (OPT.u2snd !== 1) { OPT.u2snd = 1; saveOpt(); } }
}

/* --- test hooks ---
   u2prog: a sample progress in memory (3 lands, 12 places, 3 secrets), for bn=welcomeback; u2last[&bt=MS]: the last secret, every other one found
   (shown as a try: nothing saved, no finale); u2on=N: you stand on secret N, nothing pressed; u2enter=MS: Entrée is pressed MS after the start;
   u2check: body[data-u2] = what is on screen 2.5 s in: the banner's or the écrin's box, the title's colour and opacity (every ancestor's too),
   whether the topmost element at the title's centre belongs to it, the widest child against its cloth, and the texts */
setTimeout(() => {
  if (HASH.includes("u2prog")) {
    const day = (d) => `2026-12-${d}T18:04:00.000Z`;
    ZONES.slice(0, 3).forEach((z, i) => (PROGRESS.zones[z.id] ??= day(20 + i))); SUBS.slice(0, 12).forEach((s, i) => (PROGRESS.subs[s.id] ??= day(20 + (i % 3))));
    SECRETS.slice(0, 3).forEach((s) => { s.found = true; PROGRESS.secrets[secretId(s)] ??= day(22); });
  }
  if (HASH.includes("u2last")) { SECRETS.forEach((s) => (s.found = true)); const k = SECRETS.length; set_bnHold(hv("bt") != null); secretShow(SECRETS[k - 1], k, true, hv("bt") == null ? null : +hv("bt")); }
  if (hv("u2on")) { const s = SECRETS[(+hv("u2on") || 1) - 1]; ZN.dry = true; setTimeout(() => { spin(0.3); player.position.copy(s.at); spin(1.5); $("#u2pr").classList.toggle("on", !!secretNear()); document.body.dataset.u2on = JSON.stringify({ secret: s.name, near: !!secretNear(), prompt: $("#u2pr").classList.contains("on"), box: u2Box($("#u2pr")) }); }, 900); }
  if (hv("u2enter")) setTimeout(() => { const before = ANN.cur?.kind ?? null, ok = u2Continue(); document.body.dataset.u2enter = JSON.stringify({ before, ok, why: U2.why, owed: ANN.owed }); setTimeout(() => (document.body.dataset.u2enter += " then " + JSON.stringify({ cur: ANN.cur?.kind ?? null, owed: ANN.owed, left: document.querySelectorAll(".u2w, .ecw").length })), 2500); }, +hv("u2enter"));
}, 300);
setTimeout(() => {
  if (!HASH.includes("u2check")) return;
  const out = { win: [innerWidth, innerHeight], items: [] };
  for (const w of document.querySelectorAll(".u2w, .ecw")) {
    if (getComputedStyle(w.closest(".bn")).display === "none") continue;
    const cloth = w.querySelector(".u2cl, .eco"), h = w.querySelector("h2"), hr = h.getBoundingClientRect(), cr = cloth.getBoundingClientRect();
    let op = 1; for (let e = h; e && e !== document.documentElement; e = e.parentElement) op *= +getComputedStyle(e).opacity;
    // the stages let clicks through (pointer-events: none), which hides them from elementFromPoint: lifted for the time of the question
    const st = w.closest(".bst"); st.style.pointerEvents = "auto"; const top = document.elementFromPoint(hr.left + hr.width / 2, hr.top + hr.height / 2); st.style.pointerEvents = "";
    const wide = Math.max(...[...cloth.querySelectorAll("h2, .u2rb, .td, .sg, .u2nn, .ecmd, .ectx, .ecsl")].map((e) => e.getBoundingClientRect().width));
    out.items.push({ kind: w.className, box: u2Box(cloth), title: h.textContent, color: getComputedStyle(h).color, opacity: +op.toFixed(3), z: getComputedStyle(w.closest(".bst")).zIndex, onTop: !!top && w.contains(top), topIs: top ? top.tagName + "." + top.className : null,
      widest: Math.round(wide), cloth: Math.round(cr.width), titleLines: Math.round(hr.height / parseFloat(getComputedStyle(h).lineHeight)), inWindow: cr.left >= 0 && cr.right <= innerWidth && cr.bottom <= innerHeight,
      texts: [...w.querySelectorAll(".k, .u2rb div, .td, .sg, .ecmd, .ectx")].map((e) => e.textContent), veil: [...w.closest(".bn").querySelectorAll(".u2dim, .ecv")].map((v) => +getComputedStyle(v).opacity) });
  }
  document.body.dataset.u2 = JSON.stringify(out);
}, 2500);
}
