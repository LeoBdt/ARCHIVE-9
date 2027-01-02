import { whenBuilt } from "../engine/slices.js";
import { $, REDUCED, V } from "../engine/boot.js";
import { HASH, R, cam, cv, hv, scene, simT } from "../engine/three-setup.js";
import { SECRETS, carnet, found } from "../world/surroundings.js";
import { player, timers } from "../actors/people.js";
import { fxPop } from "../emotes/particles.js";
import { SECRET_T, WELCOME_T, cue } from "../sound/audio.js";
import { ANN, FINALES, annMany, announce, finaleOwed, finaleReplay } from "./announce-queue.js";
import { PROGRESS, SUBS, ZN, ZONES, showBanner, subById, zlog, zoneById } from "../world/places.js";
import { secretWorld } from "../world/finale-secrets.js";
import { placesDone } from "../world/finale-places.js";
import { meetCtx, meetShow } from "../world/finale-archives.js";
import { portrait } from "./portraits.js";
import { ME } from "../world/waiting-room-spell-tower.js";
import { OPT } from "./options.js";
import { U2, ecWorld } from "./banners-big-moments.js";
import { html, put } from "../../ui/html.ts";

/* ---------- discovery announcements: the look of each moment. All decided (Léo, 21/12): one look per moment, of one family, the wax seal ---------- */
// moments: zone (a land, the first time: the great seal), sub (a place inside it, the first time: the « cachet »), known (a land or a place you
// come back to: the wax pastille), secret (one found: « Série »), finale (every secret found), welcome (the end of the arrival: the kingdom's great seal),
// meet (an ARCHIVE unit met, 78-archives.js). They never overlap: each takes its turn in one queue (74-queue.js).
// A look: ms on screen, peak = the ms where everything is shown: the frame kept under prefers-reduced-motion (shown still, faded in and out)
// and the frame of the test board. Parts marked .fx only exist in motion.
const BN_NAME = { zone: "Contrée découverte", sub: "Lieu découvert", known: "Lieu déjà connu", secret: "Secret trouvé", finale: "Tous les secrets", welcome: "Bienvenue", meet: "ARCHIVE rencontrée" };
export const bnVal = (v, c) => (typeof v === "function" ? v(c) : v);
// one gem per secret on the finale's orbit while they keep 20 px each (14 px gems and their gap) on its 816 px (a ring of 130 px): up to 40
const RING_MAX = 40;
// a secret's plate draws one diamond per secret while the row fits in it (460 px, 16 px a diamond): up to 24, beyond that the count says it
const GEM_ROW_MAX = 24;
// « Série » draws one big socket per secret while they fit on its stage (480 px, 44 px a socket): up to 10, beyond that the new one alone
const SOCKET_PX = 44, SOCKET_MAX = 10;
// one pip per land under a land's name while they fit under the shortest one (the paper is at least 280 px wide, 14 px a pip): up to 20;
// a place's strip is at least 160 px wide, 10 px a pip: up to 16. Beyond that the count alone
const PIPS_MAX = 20, PIPS_SUB_MAX = 16;
// The finale is timed on its music (finale_orchestra.mp3, 6.63 s; its level read every 10 ms): a first chord swelling at 0.55 s, the last chord
// struck at 1.75 s and held, loudest at 4.97 s, cut at 5.0 s, its echo gone at 6.1 s. The show, in seconds from its start:
// the beams leave one by one (beam0 to beam1), the music comes in (music), the beams lean together on the first chord (h1), the crown, the fireworks
// and the gems on the last chord (h2), the great seal lands where the chord is cut (lock), you are back at `back`, the seal leaves at `end`
const FIN_MUSIC = { hit1: 0.55, hit2: 1.75, cut: 5.0, len: 6.63 };
export let FIN;
export const FIN_TITLE = "Tous les secrets";

/* --- pixel emblems of the lands (12×12; # light, + gold, - dark); a land added later gets the diamond --- */
export const EMBLEMS = {
  castle: ["............", ".#.##..##.#.", ".##########.", "..########..", "..##-##-##..", "..########..", "..########..", "..###--###..", "..##----##..", "..##----##..", ".##########.", "............"],
  town: ["............", ".....##.....", "....####....", "...######...", "..########..", ".##########.", "..#-####-#..", "..#-####-#..", "..########..", "..###--###..", "..###--###..", "............"],
  foothills: ["............", "......#.....", ".....###....", "....#+++#...", "...##+++##..", "..###++####.", "..#######.#.", ".#########.#", ".###########", "############", "............", "............"],
  "rust-woods": ["............", ".....##.....", "..#..##..#..", "..##.##.##..", "...######...", ".##########.", "..########..", "...######...", "....####....", ".....##.....", ".....##.....", "............"],
  "pine-woods": [".....##.....", "....####....", "...######...", "....####....", "..########..", "...######...", ".##########.", "..########..", "############", ".....--.....", ".....--.....", "............"],
  "cherry-woods": ["............", ".....##.....", "....####....", ".##.####.##.", ".####++####.", "..##++++##..", "...#++++#...", "..###++###..", ".####..####.", ".###....###.", "............", "............"],
  orchards: [".....-......", "......-.##..", ".....-.##...", "...##-##....", "..########..", ".####+#####.", ".###+######.", ".##########.", ".##########.", "..########..", "...##..##...", "............"],
  meadows: [".....+......", "....+#+.....", ".+..+#+..+..", "+#+.+#+.+#+.", "+#+..#..+#+.", ".+#..#..#+..", "..+#.#.#+...", "...+###+....", ".....#......", "....###.....", ".....#......", "............"],
  diamond: ["............", ".....##.....", "....####....", "...##++##...", "..##++++##..", ".##++##++##.", ".##++##++##.", "..##++++##..", "...##++##...", "....####....", ".....##.....", "............"],
  crown: ["................", ".+......+......+", ".++....+++....++", ".+++..++#++..+++", ".+++++++++++++++", ".++#+++#+++#++++", ".+++++++++++++++", ".+++++++++++++++", "..-------------.", "................"],
};
const BN_EMB = {};
export function bnEmblem(id, pal = { "#": "#f3f0e7", "+": "#f5d76e", "-": "#0a0a0d" }) {
  const rows = EMBLEMS[id] ?? EMBLEMS.diamond, k = id + JSON.stringify(pal);
  if (BN_EMB[k]) return BN_EMB[k];
  const cv2 = document.createElement("canvas"); cv2.width = rows[0].length; cv2.height = rows.length; const g = cv2.getContext("2d");
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  return (BN_EMB[k] = cv2.toDataURL());
}
export const BN_WAX = { "#": "#e0505c", "+": "#ff8a8f", "-": "#5e141d" };
// the crown pressed in the wax of the great seal (the welcome's, the finale's)
export const BN_CROWNW = { "+": "#f5d76e", "#": "#fffbe0", "-": "#a87a10" }, BN_CROWNG = { "+": "#8a1f2b", "#": "#fffbe0", "-": "#5e141d" };

// one span per letter (struck one after the other); a word never breaks
export const bnLetters = (t) => { let i = 0; const words = t.split(" ").map((w) => html`<i class="wd">${[...w].map((ch) => html`<span data-css="--i:${i++}">${ch}</span>`)}</i>`), sp = html`<span class="sp" data-css="--i:${i}"> </span>`; return words.map((w, k) => (k ? [sp, w] : w)); };

/* --- the looks --- */
export const bnN = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const bnDust = (n, cls = "dust") => html`<b class="${cls} fx">${bnN(n, (i) => html`<u data-css="--a:${Math.round(((i + 0.5) * 360) / n)}deg;--i:${i}"></u>`)}</b>`;
const bnPips = (n, of, max = PIPS_MAX) => (of <= max ? html`<span class="pips">${bnN(of, (i) => html`<i class="${i < n ? "ok" : ""}${i === n - 1 ? " new" : ""}"></i>`)}</span>` : "");
export const bnGem = html`<span class="gm"><i></i></span>`;
// the wax seal, big (a land, the welcome) or small (a place): the drop, the wax with its emblem, the die that strikes it, the flash, the dust, the sparks
export const bnWax = (img, big) => html`<div class="wax">${big ? html`<s class="drip fx"></s><div class="tails"><q></q><q></q></div>` : ""}<div class="blob"><i></i><img src="${img}" alt=""><em class="fx"></em></div>${big ? html`<div class="die fx"></div>` : ""}<span class="ring fx"></span>${bnDust(big ? 12 : 8)}${big ? bnDust(6, "sparks") : ""}</div>`;
// a name struck letter by letter: one every 70 ms, faster for a long name so that it is all there within `within` ms
export const strikeStep = (name, within = 900) => Math.min(70, Math.round(within / name.length));
/* the welcome: who (ME, 79-waiting-spells.js: the Discord name in prod, GET /api/me → name; the prototype only knows « Toi », so no name unless #moi=Nom),
   first time or back, and what is true of the visit */
export function welcomeCtx(back = Object.keys(PROGRESS.zones).length > 0) {
  const who = hv("moi") ?? (ME.name === "Toi" ? null : ME.name);
  const zn = Object.keys(PROGRESS.zones).length, sn = SUBS.filter((s) => PROGRESS.subs[s.id]).length, kn = SECRETS.filter((s) => s.found).length;
  // the last thing found: the latest date PROGRESS holds
  const last = [...Object.values(PROGRESS.zones), ...Object.values(PROGRESS.subs), ...Object.values(PROGRESS.secrets)].sort().pop();
  const c = { big: true, back, k: back ? "Le Royaume d'ARCHIVE-9" : who ? `${who},` : "", name: back ? (who ? `Bon retour, ${who}` : "Bon retour") : "Bienvenue au Royaume d'ARCHIVE-9" };
  c.lines = back ? [last ? `Dernière découverte le ${bnDate(last)}` : "", `${zn} ${zn > 1 ? "contrées" : "contrée"} sur ${ZONES.length}, ${sn} ${sn > 1 ? "lieux" : "lieu"} sur ${SUBS.length}, ${kn} ${kn > 1 ? "secrets" : "secret"} sur ${SECRETS.length}`].filter(Boolean)
    : [`${ZONES.length} contrées, ${SUBS.length} lieux et ${SECRETS.length} secrets à découvrir`];
  c.step = strikeStep(c.name); return c;
}
const welcomeText = (c) => html`${c.k ? html`<div class="k">${c.k}</div>` : ""}<h2>${bnLetters(c.name)}</h2>`;
const welcomeLines = (c) => c.lines.map((l) => html`<div class="n">${l}</div>`);
/* a secret: the parts every look shares. The count ticks from n - 1 to n; the row of gems while it fits; the gem that flies to the notebook */
const secretCount = (c) => html`<div class="cnt"><span>Secret</span><b><s>${c.n - 1}</s><s>${c.n}</s></b><em>sur ${c.of}</em></div>`;
const secretRow = (c) => (c.of <= GEM_ROW_MAX ? html`<div class="slots">${SECRETS.map((s) => html`<i class="${s === c.s ? "new" : s.found ? "ok" : ""}"></i>`)}</div>` : "");
const secretPlate = (c, row = true) => html`<div class="pl">${row ? secretRow(c) : ""}<h3>${c.name}</h3><p>${c.text}</p></div>`;
const secretFx = (conf = 28) => html`<div class="rays fx">${bnN(12, (i) => html`<i data-css="--a:${i * 30}deg"></i>`)}</div><span class="shock fx"></span><b class="conf fx">${bnN(conf, (i) => html`<u data-css="--a:${Math.round(i * (360 / conf) + (i % 3) * 7)}deg;--r:${70 + ((i * 37) % 90)}px;--c:${["#f5d76e", "#fffbe0", "#b3202f", "#d9a520"][i % 4]};--w:${(i % 5) * 30}ms"></u>`)}</b>`;
// the gem stays in its socket; three sparks leave it one after the other for the notebook button, which counts it when the first lands (SECRET_T.land)
export function secretFly(c, y) { const r = $("#bbook").getBoundingClientRect(); c.fx = Math.round(r.left + r.width / 2 - innerWidth / 2); c.fy = Math.round(r.top + r.height / 2 - y); c.y = y; }
// the finale's great seal and its title
const finaleSeal = (c) => html`<div class="fwrap"><div class="gs">${bnWax(bnEmblem("crown", BN_CROWNG), true)}${bnDust(18, "conf")}</div><div class="fin"><b>${bnLetters(FIN_TITLE)}</b><div class="n">${c.of} sur ${c.of}, le ${c.date}</div><p>Tu connais maintenant toute mon histoire.</p></div></div>`;
const secretFlyer = (c) => bnN(3, (i) => html`<div class="fly fx" data-css="top:${c.y}px;--fx:${c.fx}px;--fy:${c.fy}px;--w:${i * 70}ms;--g:${18 - i * 5}px">${bnGem}</div>`);
export let SECRET_MS;
const SECRET_PEAK = 2900;
export let BN_LOOKS;
export const lookOf = (m) => BN_LOOKS[m][0];
export const momentOf = (kind) => (kind === "zone-first" ? "zone" : kind === "sub-first" ? "sub" : "known");

/* --- the stages: places on one, secrets and the finales on another --- */
export const bnStage = (id) => { const el = document.createElement("div"); el.id = id; el.className = "bst"; document.body.append(el); return el; };
export let BST;
export let BSE;
function freezeAt(el, t) { for (const a of el.getAnimations({ subtree: true })) { a.pause(); a.currentTime = t; } }
export function bannerClear(host = BST) { host.replaceChildren(); }
export let bnHold = false; // test hook bt=: the look stays, frozen
// draws a look in a stage (the screen's or a cell of the board); returns its length in ms
export function bannerPlay(look, c, host = BST, freeze = null) {
  look.prep?.(c); const ms = bnVal(look.ms, c), w = document.createElement("div");
  w.className = `bn bn-${look.id} ${look.cls ?? ""} ${c.big ? "big" : "small"}`; w.style.setProperty("--d", ms + "ms"); put(w, look.html(c));
  if (host === BST || host === BSE) bannerClear(host);
  host.append(w);
  if (freeze != null) freezeAt(w, freeze);
  else if (REDUCED) { freezeAt(w, bnVal(look.peak, c)); w.classList.add("rm"); }
  if (freeze == null && !bnHold) setTimeout(() => w.remove(), ms + 200);
  return ms;
}
function bannerCtx(kind, place) {
  const big = kind.startsWith("zone"), z = big ? place : place.zone ?? ZONES[0];
  const n = big ? Object.keys(PROGRESS.zones).length : z.subs.filter((s) => PROGRESS.subs[s.id]).length;
  return { kind, big, place, zone: z, name: place.name, n: Math.max(1, n), of: big ? ZONES.length : Math.max(1, z.subs.length), line: big && ZN.sub && !ZN.wait.sub ? ZN.sub.name : "" };
}
// a place's announcement, when its turn comes (74-queue.js): the look, its sound, the sparks around you. Returns the ms it stays
// also: the place found with its land, a line on the land's banner
export function bannerShow(kind, place, also = null) {
  const first = kind.endsWith("first"), big = kind.startsWith("zone"), ms = bannerPlay(lookOf(momentOf(kind)), { ...bannerCtx(kind, place), also: also?.name });
  cue(kind); zlog("show", kind, place.id);
  if (first) placesDone(); // the last place of the last land: the cartographer's finale comes next (77-finale-lieux.js)
  if (!first || REDUCED) return ms;
  const at = player.position.clone().add(V(0, 2.2, 0));
  if (big) { const f = $("#flash"); f.className = ""; void f.offsetWidth; if (OPT.emoFlash !== false) f.className = "on"; fxPop(at, "#ffc24a", 48, 6, true); timers.push({ t: simT + 0.35, fn: () => fxPop(at, "#fff0c8", 26, 3.4) }); }
  else fxPop(at, "#ffc24a", 14, 3);
  return ms;
}

/* --- the welcome: asked by the arrival where the kingdom shows; the land's own seal comes after it (the queue) --- */
export function welcomeShow(c = welcomeCtx(), freeze = null) {
  if (freeze != null) return bannerPlay(lookOf("welcome"), c, BST, freeze);
  announce("welcome", () => { cue("welcome"); return bannerPlay(lookOf("welcome"), c); });
}

/* --- secrets (the finale is 77-finale.js) --- */
export const bnDate = (iso) => new Date(iso ?? Date.now()).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
export const secretCtx = (s, n) => ({ s, n, of: SECRETS.length, name: s.name, text: s.text(), big: true });
// the notebook button takes the spark: it bumps, and a « +1 » rises from it
export function bookBump(plus = true) {
  const b = $("#bbook"); b.classList.remove("got"); void b.offsetWidth; b.classList.add("got");
  if (!plus || REDUCED) return;
  const r = b.getBoundingClientRect(), p = document.createElement("div"); p.className = "bkplus"; p.textContent = "+1"; p.style.left = r.left + r.width / 2 + "px"; p.style.top = r.bottom + "px"; document.body.append(p); setTimeout(() => p.remove(), 1000);
}
// called by found() (45-around.js) once the secret is counted; tried = a preview (no finale, nothing counted).
// The notebook counts the gem when its spark lands in it, not before: until then it is owed (ANN.owed, read by carnet)
export function secretShow(s, n, tried = false, freeze = null) {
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
}
// the date of the finale is the day the last secret was found (the latest date of PROGRESS.secrets)
export const finaleCtx = () => ({ of: SECRETS.length, date: bnDate(Object.values(PROGRESS.secrets).sort().pop()), big: true });

/* --- seeing a moment again from Options > Découvertes, where you stand (nothing is counted) --- */
export function bannerTry(m) {
  const z = ZN.zone ?? zoneById.castle, s = ZN.sub ?? z.subs[0] ?? SUBS[0];
  if (m === "secret") { const k = SECRETS.filter((x) => x.found).length; return secretShow(SECRETS.find((x) => x.found) ?? SECRETS[0], Math.max(1, k), true); }
  if (m === "welcome") return welcomeShow();
  if (m === "meet") return meetShow(9, true);
  if (m === "many") return annMany();
  if (FINALES[m]) return finaleReplay(m);
  showBanner(m === "zone" ? "zone-first" : m === "sub" ? "sub-first" : m === "knownzone" ? "zone" : "sub", m === "sub" || m === "known" ? s : z, true);
}

/* --- test hooks ---
   bn=MOMENT shows a moment now (zone, sub, known, knownsub, secret, finale, lieux, archives, welcome, welcomeback, meet), bt=MS freezes it at MS
   (a finale's world too); moi=Nom is the player's name for the welcome;
   lastsecret: every secret but one counted (not saved), then the last one found for real (its sound, its look, the finale);
   bboard: the board of every look at its peak */
function bannerTest(m, t) {
  bnHold = t != null;
  const z = ZN.zone ?? zoneById.town, s = ZN.sub ?? subById.mill ?? SUBS[0];
  // the third secret, the first two found (in memory only)
  if (m === "secret") { SECRETS[0].found = SECRETS[1].found = SECRETS[2].found = true; secretShow(SECRETS[2], 3, true, t); if (t == null) carnet(); }
  else if (FINALES[m] || m === "finale") finaleReplay(m === "finale" ? "secrets" : m, t == null ? null : t / 1000);
  else if (m === "welcome" || m === "welcomeback") welcomeShow(welcomeCtx(m === "welcomeback"), t);
  else if (m === "meet") { if (t == null) meetShow(5, true); else bannerPlay(lookOf("meet"), meetCtx(5, 5), BST, t); }
  else if (t != null) bannerPlay(lookOf(m === "knownsub" ? "known" : m), m === "known" ? { ...bannerCtx("zone", zoneById.castle), line: (subById.well ?? s).name } : bannerCtx({ zone: "zone-first", sub: "sub-first" }[m] ?? "sub", m === "zone" ? z : m === "knownsub" ? subById.well ?? s : s), BST, t);
  else showBanner({ zone: "zone-first", sub: "sub-first", known: "zone" }[m] ?? "sub", m === "sub" || m === "knownsub" ? s : z, true);
}
// the board: each cell is the screen at a third of its size (fixed things inside a transformed box are placed in that box), the HUD copied in
const BN_BOARD = ["zone", "sub", "meet", "known", "knownsub", "secret", "welcome", "welcomeback", "finale"];
function bannerBoard() {
  R.render(scene, cam); const bg = cv.toDataURL(), hud = [".hud.tl", ".hud.tr"].map((q) => $(q).cloneNode(true));
  const B = document.createElement("div"); B.id = "bboard"; document.body.append(B);
  const z = zoneById.town, s = subById.mill ?? SUBS[0], kz = zoneById.castle, ks = subById.well ?? kz.subs[0], prog = JSON.stringify(PROGRESS), zn = { sub: ZN.sub, wait: ZN.wait }, was = SECRETS.map((x) => x.found);
  // a sample progress, the same for every cell (put back after): two lands, one place, the third secret just found
  Object.assign(PROGRESS.zones, { castle: "2026-12-20T18:04:00.000Z", town: "2026-12-20T18:09:00.000Z" }); PROGRESS.subs[s.id] = "2026-12-20T18:12:00.000Z"; SECRETS.forEach((x, i) => (x.found = i < 3));
  BN_BOARD.forEach((m, i) => {
    const mo = m === "knownsub" ? "known" : m === "welcomeback" ? "welcome" : m, look = lookOf(mo), cell = document.createElement("div");
    cell.className = "bcell"; cell.style.cssText = `left:calc(${i % 3} * 100vw / 3);top:calc(${Math.floor(i / 3)} * 100vh / 3);background-image:url(${bg})`;
    const what = m === "knownsub" ? " (lieu)" : mo === "known" ? " (contrée)" : m === "welcomeback" ? " (retour)" : m === "welcome" ? " (première fois)" : "";
    put(cell, html`<div class="bst"></div><div class="bcap">${BN_NAME[mo]}${what} : ${look.label}</div>`);
    cell.prepend(...hud.map((x) => x.cloneNode(true))); B.append(cell); const host = cell.querySelector(".bst");
    const c = mo === "secret" ? secretCtx(SECRETS[2], 3) : mo === "finale" ? finaleCtx() : mo === "welcome" ? welcomeCtx(m === "welcomeback") : mo === "meet" ? meetCtx(5, 5) : m === "zone" ? bannerCtx("zone-first", z) : m === "sub" ? bannerCtx("sub-first", s) : m === "known" ? { ...bannerCtx("zone", kz), line: ks.name } : bannerCtx("sub", ks);
    look.prep?.(c); bannerPlay(look, c, host, bnVal(look.peak, c));
  });
  Object.assign(PROGRESS, JSON.parse(prog)); Object.assign(ZN, zn); SECRETS.forEach((x, i) => (x.found = was[i])); $("#flash").className = "";
}

// Assigned from other files.
export const set_bnHold = (v) => (bnHold = v);


export function init() {
FIN = { beam0: 0.5, beam1: 2.3, music: 2.6, h1: 2.6 + FIN_MUSIC.hit1, h2: 2.6 + FIN_MUSIC.hit2, lock: 2.6 + FIN_MUSIC.cut, back: 9.8, end: 12.6 };
SECRET_MS = SECRET_T.end * 1000;
BN_LOOKS = {
  // a land: the great wax seal
  zone: [
    { id: "seal", label: "Grand sceau", ms: 6000, peak: 4000, prep: (c) => { c.step = strikeStep(c.name); },
      html: (c) => html`<div class="row" data-css="--st:${c.step}ms;--after:${1000 + c.name.length * c.step}ms">${bnWax(bnEmblem(c.zone.id, BN_WAX), true)}<div class="band"><div class="k">Contrée découverte</div><h2>${bnLetters(c.name)}</h2><div class="n">${bnPips(c.n, c.of)}<span>${c.n} sur ${c.of}</span></div>${c.also ? html`<div class="n"><span>Lieu découvert : ${c.also}</span></div>` : ""}</div></div>` },
  ],
  // a place: the same seal, small and quick (a third of the land's size, half its time), on a strip of paper
  sub: [
    { id: "cachet", label: "Cachet", ms: 3400, peak: 2100, html: (c) => html`<div class="row">${bnWax(bnEmblem(c.zone.id, BN_WAX), false)}<div class="band"><div class="k">Lieu découvert</div><h3>${c.name}</h3><div class="n">${bnPips(c.n, c.of, PIPS_SUB_MAX)}<span>${c.n} sur ${c.of}</span></div></div></div>` },
  ],
  // a place you know: the seal's family at its smallest. A pastille of wax pressed with the land's emblem on a slip of the same paper, the name beside it;
  // under the name, the place you stand in (a land) or the land it belongs to (a place).
  // On screen 2.6 s (a place) or 3.2 s (a land): 0.45 s to come in, two short lines read at 4 words a second, 0.3 s to leave
  known: [
    { id: "dot", label: "Pastille de cire", ms: (c) => (c.big ? 3200 : 2600), peak: 900,
      html: (c) => html`<div class="kd"><i class="w"><img src="${bnEmblem(c.zone.id, BN_WAX)}" alt=""></i><div class="t"><b>${c.name}</b>${c.line || !c.big ? html`<span>${c.line || c.zone.name}</span>` : ""}</div>${bnDust(6)}</div>` },
  ],
  // a secret: every secret's socket in a row. The new gem hovers over its own, slams into it (SECRET_T.burst) and stays there; the count is stamped
  // (SECRET_T.count), its line can be read, then sparks leave the gem for the notebook (SECRET_T.fly to .land)
  secret: [
    { id: "serie", label: "Série", cls: "sx", ms: SECRET_MS, peak: SECRET_PEAK,
      prep: (c) => { c.row = c.of <= SOCKET_MAX; const i = c.row ? SECRETS.indexOf(c.s) : 0, k = c.row ? c.of : 1; c.i = i; c.sx = Math.round((i - (k - 1) / 2) * SOCKET_PX); secretFly(c, 176); c.fx -= c.sx; },
      html: (c) => html`<div class="edge fx"></div><div class="sw"><div class="st" data-css="--sx:${c.sx}px"><div class="socks">${(c.row ? SECRETS : [c.s]).map((s, j) => html`<i class="${s === c.s ? "new" : s.found ? "ok" : ""}" data-css="--w:${Math.abs(j - c.i) * 60}ms"></i>`)}</div><div class="at">${secretFx(22)}<div class="gw">${bnGem}</div></div></div>${secretCount(c)}${secretPlate(c, false)}</div><div class="flyx" data-css="--sx:${c.sx}px">${secretFlyer(c)}</div>` },
  ],
  // every secret found: the screen's half of the finale (77-finale.js plays the world's). Its times are the music's (FIN)
  finale: [
    { id: "final", label: "Le grand sceau", ms: FIN.end * 1000, peak: FIN.lock * 1000 + 1900,
      prep: (c) => { c.k = Math.min(c.of, RING_MAX); c.step = strikeStep(FIN_TITLE, 700); },
      html: (c, title = finaleSeal(c)) => html`${[html`<div class="fz" data-css="--h2:${FIN.h2}s;--lock:${FIN.lock}s;--b0:${FIN.beam0}s;--bs:${Math.min(0.3, (FIN.beam1 - FIN.beam0) / Math.max(1, c.of - 1)).toFixed(3)}s;--of:${c.of};--st:${c.step}ms">${OPT.emoFlash === false ? "" : html`<div class="fl fx"></div>`}`,
        html`<div class="fcount fx"><span>Secrets</span><b>${bnN(c.of + 1, (i) => html`<s>${i}</s>`)}</b><em>sur ${c.of}</em></div>`,
        html`<div class="orbit fx"><div class="sp">${bnN(c.k, (i) => html`<i data-css="--a:${((i * 360) / c.k).toFixed(1)}deg;--w:${i * Math.min(90, Math.round(700 / c.k))}ms">${bnGem}</i>`)}</div></div>`,
        html`${title}</div>`]}` },
  ],
  // the welcome, at the end of the arrival (88-arrival.js): the kingdom's own great seal on its charter
  welcome: [
    { id: "sceau", label: "Grand sceau", cls: "wl", ms: (c) => (c.back ? WELCOME_T.back : WELCOME_T.end) * 1000, peak: 4200,
      html: (c) => html`<div class="dim fx"></div><div class="wc" data-css="--st:${c.step}ms;--after:${1100 + c.name.length * c.step}ms"><div class="gs">${bnWax(bnEmblem("crown", BN_CROWNW), true)}</div><div class="charter">${welcomeText(c)}${welcomeLines(c)}</div></div>` },
  ],
  // an ARCHIVE unit met (78-archives.js): the place's « cachet », its wax black, the unit's own face pressed in it
  meet: [
    { id: "cachet", label: "Cachet", cls: "meet", ms: 3400, peak: 2100, html: (c) => html`<div class="row">${bnWax(portrait(c.k), false)}<div class="band"><div class="k">ARCHIVE rencontrée</div><h3>${c.name}</h3><div class="n">${bnPips(c.n, c.of, PIPS_SUB_MAX)}<span>${c.n} sur ${c.of}</span></div></div></div>` },
  ],
};
BST = bnStage("bstage");
BSE = bnStage("bsecret");
whenBuilt(() => {
  if (hv("bn")) bannerTest(hv("bn").split(":")[0], hv("bt") == null ? null : +hv("bt"));
  if (HASH.includes("bboard")) bannerBoard();
  if (HASH.includes("lastsecret")) { const last = SECRETS[SECRETS.length - 1]; for (const s of SECRETS) if (s !== last) s.found = true; found(last); }
}, { ms: 400 });
}
