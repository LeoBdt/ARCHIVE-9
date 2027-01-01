import { hash, pick, rng } from "../engine/boot.js";
import { hv } from "../engine/three-setup.js";
import { WITEMS } from "../actors/wear-pieces.js";
import { skinV2 } from "../actors/wear-figure.js";
import { wearOwns } from "../actors/wear-player.js";
import { GARDE_SLOTS, GARDE_VUES } from "./wardrobe-views.js";
import { gardeActive, gardeTile } from "./wardrobe-game.js";
import { PET_KEY, petOwned } from "../shop/pets-panel.js";
import { html, put } from "../../ui/html.ts";
import { SITE } from "../../net/site.ts";
import { toLook } from "@archive-9/game-protocol/look";
import { PORTRAIT_PROMPT, PORTRAITS_A_DAY } from "@archive-9/game-protocol/portrait";
import { SUBS } from "../world/places.js";
import { SECRETS } from "../world/surroundings.js";

// asked for as soon as the entry opens, so that its last step, the pass, has it
function memberSince() {
  const id = SITE.me.read().data?.id, top = id && SITE.dossier(id).read().data?.top;
  return top ? `Connu d'ARCHIVE-9 depuis le ${new Date(top.since).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}` : "Membre du serveur";
}

/* ---------- the entry (A « Feuillet ») and the wardrobe (A « Rayons ») as Léo validated them, copied by tools/mkgarde.py ----------
   From notes/maquette-jeu/choix: skins/30-analyse.js and 40-avatars.js, onboarding2/24-analyse-hi.js, 50-base.js (helpers, the avatars'
   reading), 60-wardrobe-ui.js (layout A) and 70-entree.js (frame A). Not edited by hand: what the game changes is written in the script.
   The character comes from the code's reading (analyseHi, else analyse) of the player's own picture (meet, below), and the model's answer
   from the site (net/portrait.ts). In development and in a trial: a test avatar, and the canned answer of that avatar. Prices are the page's (WRAR): shown, never charged.
   The 3D comes from 87-garde-1-vues.js; who opens these screens, and when: 87-garde-3-jeu.js. */
export let GARDE_UI;

export function init() {
/* ---------- the entry (A « Feuillet ») and the wardrobe (A « Rayons ») as Léo validated them, copied by tools/mkgarde.py ----------
   From notes/maquette-jeu/choix: skins/30-analyse.js and 40-avatars.js, onboarding2/24-analyse-hi.js, 50-base.js (helpers, the avatars'
   reading), 60-wardrobe-ui.js (layout A) and 70-entree.js (frame A). Not edited by hand: what the game changes is written in the script.
   The character comes from the code's reading (analyseHi, else analyse) of the player's own picture (meet, below), and the model's answer
   from the site (net/portrait.ts). In development and in a trial: a test avatar, and the canned answer of that avatar. Prices are the page's (WRAR): shown, never charged.
   The 3D comes from 87-garde-1-vues.js; who opens these screens, and when: 87-garde-3-jeu.js. */
GARDE_UI = (() => {
  const { cvs, v3 } = GARDE_VUES, WSLOTS = GARDE_SLOTS;
  const TOP_STYLES = ["waistcoat", "tunic", "braces"];
  const WRAR = { commun: { name: "Commun", price: 300, color: "#8a8272" }, peu: { name: "Peu commun", price: 800, color: "#3f9a3a" }, rare: { name: "Rare", price: 2000, color: "#2f7fd6" }, epique: { name: "Épique", price: 6000, color: "#9a4fe0" }, legendaire: { name: "Légendaire", price: 16000, color: "#d99a00" } };
  // the test avatar that stands for the player's profile picture (#ava=N: another of the eleven); the wardrobe's layout
  const ST = { ava: +(hv("ava") ?? 2), edk: "A" }; if (!(ST.ava >= 0 && ST.ava < 11)) ST.ava = 2;
/* ---------- from a picture to a skin: (a) code alone, (b) what a model answered, (c) the model's shapes on the code's colours ---------- */
// The picture is the one the site already shows: the Discord avatar at 16 × 16 (Avatar.tsx, format.ts avatarUrl), 256 pixels.
const AVA = 16;
// the palettes the game draws from today (48-looks.js SKINS, 32-parts-figures.js personP)
const SKINS = ["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"], HAIRS = ["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20"];
const TOPS = ["#2a3a5c", "#3d2a4f", "#1f4a40", "#5a2a2a", "#4a4020", "#26404f", "#b3202f"], TROUSERS = ["#2b3350", "#3a2f2a", "#2f3a33", "#3b3b45", "#4a3a2a"], SCARF = ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400", "#7a5ab8"];
const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hexOf = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
// two colours are the same when a bin and a half apart at most (bins of 32 a channel, as looksFrom sorts them)
const NEAR = 48;
// the trousers stay as dark as the darkest half of the game's own (TROUSERS: 45 to 62)
const DIM = 60, dim = (c) => { const l = lum(c); return l <= DIM ? c : c.map((v) => v * DIM / l); };
// the colours of a list of pixels, the fullest first: 512 boxes (3 bits a channel), each box's mean colour
function bins(px) {
  const m = new Map();
  for (const p of px) { const k = ((p.c[0] >> 5) << 6) | ((p.c[1] >> 5) << 3) | (p.c[2] >> 5); const b = m.get(k) ?? m.set(k, [0, 0, 0, 0]).get(k); b[0]++; b[1] += p.c[0]; b[2] += p.c[1]; b[3] += p.c[2]; }
  return [...m.values()].sort((a, b) => b[0] - a[0]).map(([n, r, g, b]) => ({ n, c: [r / n, g / n, b / n] }));
}
// a skin-coloured pixel: the usual chroma box for faces (Chai and Ngan, 1999: Cb 77 to 127, Cr 133 to 173), whatever the lightness
const skinLike = (c) => { const cb = 128 - 0.169 * c[0] - 0.331 * c[1] + 0.5 * c[2], cr = 128 + 0.5 * c[0] - 0.419 * c[1] - 0.081 * c[2]; return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173; };

// what the game draws today from the id alone: the fallback for everything a picture does not show
function drawn(id) {
  const r = rng(hash(id)), hr = rng(hash(id) + 3);
  const skin = pick(SKINS, r), hair = pick(HAIRS, r), top = pick(TOPS, r), trousers = pick(TROUSERS, hr), style = Math.floor(hr() * 3), part = hr() < 0.5 ? -1 : 1, extra = Math.floor(hr() * 4);
  return { v: 1, kind: "human", skin, hair: { color: hair, shape: "short", part }, glasses: false, beard: false, top: { color: top, style: TOP_STYLES[style] }, trousers, head: extra === 0 ? "hat" : "none", extra: ["none", "scarf", "apron", "satchel"][extra], accent: pick(SCARF, hr) };
}

// (a) the code alone. hint: what a model said the code cannot see (method c): { noFace, cartoon, head, hair }
function analyse(cvs, m, hint = {}) {
  const s = drawn(m.id), notes = []; s.from = { avatar: m.avatar, by: "code" };
  const asBot = (shell, trim) => ({ v: 1, kind: "bot", shell, trim, antenna: pick(["single", "double", "none"], rng(hash(m.id) + 7)), face: "avatar", from: s.from });
  if (!m.avatar) {
    // no hash in members.avatar: Discord shows one of its default pictures, there is nothing personal to read
    notes.push("Avatar par défaut, image non lue");
    if (m.bot) return { skin: asBot(m.defaultColor, "#f3f0e7"), notes, face: false };
    s.top.color = m.defaultColor; notes.push("Haut à la couleur de son avatar par défaut", "Le reste tiré de son identifiant");
    return { skin: s, notes, face: false };
  }
  if (m.avatar.startsWith("a_")) notes.push("Avatar animé : première image");
  const d = cvs.getContext("2d").getImageData(0, 0, AVA, AVA).data, px = [];
  for (let y = 0; y < AVA; y++) for (let x = 0; x < AVA; x++) { const i = (y * AVA + x) * 4; if (d[i + 3] >= 128) px.push({ x, y, c: [d[i], d[i + 1], d[i + 2]] }); }
  const all = bins(px);
  if (m.bot) {
    const shell = all[0].c, trim = all[1]?.c ?? shell.map((v) => Math.min(255, v * 1.5));
    notes.push("Bot : coque à sa couleur principale", "Son avatar sur l'écran de la tête");
    return { skin: asBot(hexOf(shell), hexOf(trim)), notes, face: false };
  }
  // the background fills the edge: the first colour of the 2-pixel edge, when it holds 40 % of it (shoulders and hair take up to half)
  const ring = px.filter((p) => p.x < 2 || p.x > 13 || p.y < 2 || p.y > 13), rb = bins(ring)[0];
  const bg = rb && rb.n >= ring.length * 0.4 ? rb.c : null, isBg = (c) => bg !== null && dist(c, bg) < NEAR;
  if (bg) { s.trousers = hexOf(dim(bg)); notes.push("Fond uni trouvé : il teint le pantalon"); } else notes.push("Pas de fond uni : pantalon tiré de l'identifiant");
  // a face sits in the middle: 8 × 9 pixels; it is one when a quarter of them (18) are skin-coloured
  const centre = px.filter((p) => p.x >= 4 && p.x <= 11 && p.y >= 3 && p.y <= 11 && !isBg(p.c));
  // brown hair is skin-coloured too for that test: the skin is the fullest skin-coloured colour of the middle, and what stays within two bins of it (a face's light and shade)
  const sc = bins(hint.cartoon ? centre : centre.filter((p) => skinLike(p.c)))[0]?.c ?? null;
  // fair hair on fair skin (dark on dark) is skin-coloured too. When the top of the picture (5 rows: above the eyes) has its own skin-coloured colour,
  // a bin (32) or more from the face's, it is hair: the line between the two is drawn half-way (Léo, 27/12: a blond portrait came out bald)
  const upC = hint.cartoon || sc === null ? null : bins(px.filter((p) => p.y <= 4 && !isBg(p.c)))[0]?.c ?? null;
  const reach = upC && skinLike(upC) && dist(upC, sc) >= 32 ? Math.min(64, dist(upC, sc) / 2) : 64;
  const isSkin = (c) => sc !== null && (hint.cartoon ? dist(c, sc) < NEAR : skinLike(c) && dist(c, sc) < reach);
  const skinPx = centre.filter((p) => isSkin(p.c)), face = !hint.noFace && skinPx.length >= 18;
  if (face) {
    const mean = [0, 1, 2].map((k) => skinPx.reduce((t, p) => t + p.c[k], 0) / skinPx.length);
    s.skin = hint.cartoon ? hexOf(mean) : SKINS.reduce((best, t) => (dist(rgbOf(t), mean) < dist(rgbOf(best), mean) ? t : best));
    notes.push(`Visage trouvé : ${skinPx.length} pixels de peau au centre`);
    const rows = new Map(); for (const p of skinPx) rows.set(p.y, (rows.get(p.y) ?? 0) + 1);
    const top = Math.min(...[...rows].filter(([, n]) => n >= 2).map(([y]) => y)), xs = skinPx.map((p) => p.x), L = Math.min(...xs), Rt = Math.max(...xs);
    // hair: what is neither background nor skin from the face's first row up; under 6 pixels (not one row of a head) there is none
    const above = px.filter((p) => p.y <= top && !isBg(p.c) && !isSkin(p.c));
    // fair hair on fair skin (or dark on dark) is taken for skin; when a model says there is hair, its colour is the top of the picture's (5 rows: above the eyes)
    const crown = above.length < 6 && hint.hair ? bins(px.filter((p) => p.y <= 4 && !isBg(p.c)))[0] : null;
    if (crown) { s.hair.color = hexOf(crown.c); notes.push("Cheveux confondus avec la peau : couleur prise en haut de l'image"); }
    else if (above.length < 6) { s.hair.shape = "bald"; notes.push("Rien au-dessus du visage : crâne nu"); }
    else {
      const hc = bins(above)[0].c, beside = px.filter((p) => p.y >= top + 4 && p.y <= 12 && (p.x < L || p.x > Rt) && dist(p.c, hc) < NEAR).length;
      // long hair runs down both sides of the face: 4 pixels of it or more under the eyes' row
      if (hint.head && hint.head !== "none" && hint.head !== "hood") { s.accent = hexOf(hc); notes.push("Ce que le code prenait pour des cheveux est un couvre-chef"); }
      else { s.hair.color = hexOf(hc); s.hair.shape = beside >= 4 ? "long" : "short"; notes.push(`Cheveux : ${above.length} pixels au-dessus du visage`, beside >= 4 ? `Cheveux longs : ${beside} pixels le long du visage` : "Cheveux courts"); }
    }
    const low = bins(px.filter((p) => p.y >= 12 && !isBg(p.c) && !isSkin(p.c)))[0];
    if (low) { s.top.color = hexOf(low.c); notes.push("Haut lu en bas de l'image"); } else notes.push("Pas de vêtement visible : haut tiré de l'identifiant");
    // glasses: a dark bar across the eyes. Two eyes are two dark spots with skin between them; 5 dark pixels in a row (most of a 6-pixel face),
    // in the four rows under the forehead, are a frame or dark lenses
    const dark = new Set(px.filter((p) => p.y > top && p.y <= top + 4 && p.x >= L && p.x <= Rt && lum(p.c) < DIM).map((p) => p.y * AVA + p.x));
    let bar = 0; for (let y = top + 1; y <= top + 4; y++) for (let x = L, run = 0; x <= Rt; x++) { run = dark.has(y * AVA + x) ? run + 1 : 0; bar = Math.max(bar, run); }
    if (bar >= 5) { s.glasses = true; notes.push("Barre sombre sur les yeux : lunettes"); }
    notes.push("Barbe, couvre-chef : le code ne les voit pas");
  } else {
    // not a face (a logo, an animal, a landscape, a dark photo): the colours only, worn as clothes
    notes.push(hint.noFace ? "Pas un visage, dit le modèle" : `Pas de visage : ${skinPx.length} pixels de peau au centre, il en faut 18`);
    const fg = bins(px.filter((p) => !isBg(p.c)));
    const first = fg[0]?.c ?? bg, second = fg.find((b) => dist(b.c, first) >= NEAR)?.c ?? null;
    s.top.color = hexOf(first); notes.push("Haut à la couleur principale");
    if (second) { s.accent = hexOf(second); s.head = "none"; s.extra = "scarf"; notes.push("Écharpe à la deuxième couleur"); }
    notes.push("Peau, cheveux tirés de l'identifiant");
  }
  return { skin: s, notes, face };
}

// (c) the code's colours, the model's shapes. The model answers words only (no colour): subject, face, hair shape, head, glasses, beard
function hybrid(cvs, m, mo) {
  const a = analyse(cvs, m, { noFace: mo.face === "none", cartoon: mo.face === "cartoon", head: mo.head, hair: mo.face === "human" && mo.hair?.shape !== "bald" && (mo.head ?? "none") === "none" }), s = a.skin;
  s.from.by = "code+model";
  s.hair.shape = mo.hair?.shape ?? s.hair.shape; s.glasses = !!mo.glasses; s.beard = !!mo.beard;
  if (mo.face !== "none") { s.head = mo.head ?? "none"; if (s.head !== "none") s.extra = "none"; }
  return { skin: s, notes: a.notes };
}

/* ---------- twelve made-up avatars, drawn here at 16 × 16 (no real picture), and what a vision model would answer for each ---------- */
// model: written by hand, in the shape the prompt of ETUDE.md asks for. null: no call (nothing to read, or a bot).
const AVATARS = [
  { id: "9001", title: "Portrait à plat", avatar: "3f1c", says: "Une personne, cheveux bruns courts, haut rouge.",
    draw: (f) => { f("#1d4f7a", 0, 0, 16, 16); f("#b3202f", 2, 12, 12, 4); f("#b3202f", 4, 11, 8, 1); f("#e0ac85", 5, 4, 6, 7); f("#e0ac85", 7, 11, 2, 1); f("#5a3a1e", 4, 2, 8, 3); f("#5a3a1e", 4, 5, 1, 3); f("#5a3a1e", 11, 5, 1, 2); f("#16161c", 6, 7, 1, 1); f("#16161c", 9, 7, 1, 1); },
    model: { subject: "person", face: "human", skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short" }, glasses: false, beard: false, head: "none", top: "#b3202f", trousers: null, accent: "#1d4f7a" } },
  { id: "9002", title: "Cheveux longs, lunettes", avatar: "77ab", says: "Une personne, cheveux blonds longs, lunettes, haut blanc.",
    draw: (f) => { f("#7a5ab8", 0, 0, 16, 16); f("#f3f0e7", 2, 13, 12, 3); f("#f1c9a5", 5, 4, 6, 8); f("#e3c16f", 4, 2, 8, 3); f("#e3c16f", 3, 4, 2, 9); f("#e3c16f", 11, 4, 2, 9); f("#16161c", 5, 7, 6, 1); f("#f1c9a5", 8, 7, 0, 0); },
    model: { subject: "person", face: "human", skin: "#f1c9a5", hair: { color: "#e3c16f", shape: "long" }, glasses: true, beard: false, head: "none", top: "#f3f0e7", trousers: null, accent: "#7a5ab8" } },
  { id: "9003", title: "Casquette, barbe", avatar: "c0de", says: "Une personne, casquette verte, barbe, haut noir.",
    draw: (f) => { f("#d9b84a", 0, 0, 16, 16); f("#16161c", 2, 12, 12, 4); f("#5c3a24", 5, 5, 6, 7); f("#1f6a45", 4, 2, 8, 3); f("#1f6a45", 4, 5, 10, 1); f("#f3f0e7", 6, 7, 1, 1); f("#f3f0e7", 9, 7, 1, 1); f("#1a1a20", 5, 10, 6, 2); f("#5c3a24", 7, 10, 2, 1); },
    model: { subject: "person", face: "human", skin: "#5c3a24", hair: { color: "#1a1a20", shape: "short" }, glasses: false, beard: true, head: "cap", top: "#16161c", trousers: null, accent: "#1f6a45" } },
  { id: "9004", title: "Avatar par défaut", avatar: null, defaultColor: "#5865f2", says: "Pas d'appel : il n'y a pas d'image à lire.",
    draw: (f) => { f("#5865f2", 0, 0, 16, 16); f("#f3f0e7", 4, 5, 8, 5); f("#f3f0e7", 3, 8, 2, 3); f("#f3f0e7", 11, 8, 2, 3); f("#5865f2", 5, 7, 2, 2); f("#5865f2", 9, 7, 2, 2); },
    model: null },
  { id: "9005", title: "Logo", avatar: "10g0", says: "Un logo orange et blanc sur fond noir, pas une personne.",
    draw: (f) => { f("#16161c", 0, 0, 16, 16); f("#e0782a", 6, 3, 4, 1); f("#e0782a", 5, 4, 6, 1); f("#e0782a", 4, 5, 8, 6); f("#e0782a", 5, 11, 6, 1); f("#e0782a", 6, 12, 4, 1); f("#f3f0e7", 7, 6, 2, 4); },
    model: { subject: "logo", face: "none", skin: null, hair: { color: null, shape: "short" }, glasses: false, beard: false, head: "none", top: "#e0782a", trousers: "#16161c", accent: "#f3f0e7" } },
  { id: "9006", title: "Tête de dessin animé", avatar: "5m1e", says: "Un personnage jaune tout rond, sans cheveux, fond vert.",
    draw: (f) => { f("#3ddc84", 0, 0, 16, 16); f("#f5d76e", 4, 3, 8, 10); f("#f5d76e", 3, 5, 10, 6); f("#16161c", 5, 6, 2, 3); f("#16161c", 9, 6, 2, 3); f("#b3202f", 6, 10, 4, 1); },
    model: { subject: "character", face: "cartoon", skin: "#f5d76e", hair: { color: null, shape: "bald" }, glasses: false, beard: false, head: "none", top: "#3ddc84", trousers: null, accent: "#b3202f" } },
  { id: "9007", title: "Photo sombre", avatar: "da4k", says: "Une personne à contre-jour sous une capuche, on ne voit pas son visage.",
    draw: (f) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = (x + y) / 30; f(hexOf([13 + 18 * k, 18 + 24 * k, 32 + 36 * k]), x, y, 1, 1); } f("#2a3450", 6, 4, 4, 5); f("#2a3450", 3, 10, 10, 6); f("#3a4664", 7, 5, 2, 2); },
    model: { subject: "person", face: "human", skin: null, hair: { color: "#1a1a20", shape: "short" }, glasses: false, beard: false, head: "hood", top: "#2a3450", trousers: "#0d1220", accent: null } },
  { id: "9008", title: "Chat beige", avatar: "ca7b", says: "Un chat beige aux yeux verts sur fond crème, pas une personne.",
    draw: (f) => { f("#e9e4d6", 0, 0, 16, 16); f("#c98f5a", 4, 5, 8, 7); f("#c98f5a", 4, 3, 2, 2); f("#c98f5a", 10, 3, 2, 2); f("#c98f5a", 3, 12, 10, 4); f("#a8642b", 7, 5, 2, 1); f("#1f6a45", 6, 8, 1, 1); f("#1f6a45", 9, 8, 1, 1); f("#e9a0a0", 7, 10, 2, 1); },
    model: { subject: "animal", face: "none", skin: null, hair: { color: "#c98f5a", shape: "curly" }, glasses: false, beard: false, head: "none", top: "#e9e4d6", trousers: null, accent: "#1f6a45" } },
  { id: "9009", title: "Dessin, avatar animé", avatar: "a_9f3e", says: "Un personnage dessiné, longs cheveux roses, uniforme bleu marine.",
    draw: (f) => { f("#4aa3ff", 0, 0, 16, 16); f("#2b3350", 3, 13, 10, 3); f("#f3f0e7", 6, 12, 4, 1); f("#f1c9a5", 5, 5, 6, 7); f("#ff7ab8", 3, 2, 10, 4); f("#ff7ab8", 3, 6, 2, 7); f("#ff7ab8", 11, 6, 2, 7); f("#7a5ab8", 6, 7, 1, 2); f("#7a5ab8", 9, 7, 1, 2); },
    model: { subject: "character", face: "human", skin: "#f1c9a5", hair: { color: "#ff7ab8", shape: "long" }, glasses: false, beard: false, head: "none", top: "#2b3350", trousers: null, accent: "#f3f0e7" } },
  { id: "9010", title: "Photo de groupe", avatar: "64ou", says: "Trois personnes : je ne sais pas laquelle est le membre, je ne garde que les couleurs.",
    draw: (f) => { f("#8ec5ff", 0, 0, 16, 9); f("#2a4a2a", 0, 9, 16, 7); f("#b3202f", 0, 9, 5, 7); f("#f3f0e7", 5, 8, 6, 8); f("#1d4f7a", 11, 9, 5, 7); f("#e0ac85", 1, 5, 4, 4); f("#2b1d14", 1, 4, 4, 1); f("#8d5a3b", 6, 4, 4, 4); f("#1a1a20", 6, 3, 4, 1); f("#f1c9a5", 11, 5, 4, 4); f("#e3c16f", 11, 4, 4, 1); },
    model: { subject: "several", face: "none", skin: null, hair: { color: null, shape: "short" }, glasses: false, beard: false, head: "none", top: "#f3f0e7", trousers: "#2a4a2a", accent: "#8ec5ff" } },
  { id: "9011", title: "Paysage", avatar: "5un5", says: "Un coucher de soleil sur des montagnes, pas une personne.",
    draw: (f) => { for (let y = 0; y < 10; y++) f(hexOf([245 - y * 2, 160 - y * 6, 74 + y * 3]), 0, y, 16, 1); f("#f5d76e", 6, 5, 4, 3); f("#2a2440", 0, 10, 16, 6); f("#2a2440", 1, 9, 4, 1); f("#2a2440", 2, 8, 2, 1); f("#2a2440", 9, 9, 6, 1); f("#2a2440", 11, 8, 3, 1); f("#2a2440", 12, 7, 1, 1); },
    model: { subject: "landscape", face: "none", skin: null, hair: { color: null, shape: "short" }, glasses: false, beard: false, head: "none", top: "#f5a04a", trousers: "#2a2440", accent: "#f5d76e" } },
  { id: "9012", title: "Bot de musique", avatar: "b07a", bot: true, says: "Pas d'appel : un bot porte son avatar sur son écran.",
    draw: (f) => { f("#1f6a45", 0, 0, 16, 16); f("#f3f0e7", 9, 3, 2, 8); f("#f3f0e7", 9, 3, 4, 2); f("#f3f0e7", 6, 10, 4, 3); },
    model: null },
];
for (const a of AVATARS) {
  a.cvs = Object.assign(document.createElement("canvas"), { width: AVA, height: AVA });
  const g = a.cvs.getContext("2d", { willReadFrequently: true }); a.draw((c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); });
}

/* ---------- the code's reading of a profile picture at 64 × 64 (Léo, 27/12: 16 × 16 was only the size the site shows avatars at) ---------- */
// On ten generated portraits (vrais.html) the hair colour is right 8 times, against 3 at 16 × 16. Nothing is drawn from the id any more
// (no hat, no scarf the picture does not show). Not read: glasses, beard, headwear, and the hair's length is unsure: that is the model's part.
// No face found (a logo, an animal, a landscape, a drawing): the caller falls back on analyse() and its colours.
const HI = 64;
function analyseHi(cv, m) {
  const s = drawn(m.id), notes = []; s.head = "none"; s.extra = "none"; s.from = { avatar: m.avatar, by: "code" };
  const d = cv.getContext("2d").getImageData(0, 0, HI, HI).data, px = [], at = (x, y) => px[y * HI + x];
  for (let y = 0; y < HI; y++) for (let x = 0; x < HI; x++) { const i = (y * HI + x) * 4; px.push({ x, y, c: [d[i], d[i + 1], d[i + 2]] }); }
  // the skin: the fullest skin-coloured colour of the face's core (cheeks and nose: the middle third of the picture)
  const core = px.filter((p) => p.x >= 22 && p.x <= 41 && p.y >= 24 && p.y <= 45 && skinLike(p.c)), sc = bins(core)[0]?.c ?? null;
  if (!sc || core.length < 110) { notes.push(`Pas de visage : ${core.length} points de peau au cœur, il en faut 110 (un quart)`); return { skin: s, notes, face: false }; }
  // fair hair on fair skin is skin-coloured too: when what fills the strip above the core (the middle quarter, down to the brows) is skin-coloured
  // but a bin (32) or more from the face's colour, it is hair, and the line between the two is drawn half-way
  const upC = bins(px.filter((p) => p.x >= 24 && p.x <= 39 && p.y < 24 && skinLike(p.c)))[0]?.c ?? null, reach = upC && dist(upC, sc) >= 32 ? Math.min(64, dist(upC, sc) / 2) : 64;
  const isSkin = (c) => skinLike(c) && dist(c, sc) < reach, sk = px.filter((p) => isSkin(p.c));
  const mean = [0, 1, 2].map((k) => core.filter((p) => isSkin(p.c)).reduce((t, p, _, a) => t + p.c[k] / a.length, 0));
  s.skin = SKINS.reduce((b, t) => (dist(rgbOf(t), mean) < dist(rgbOf(b), mean) ? t : b)); notes.push("Peau lue au cœur du visage");
  // the face: its first row (8 skin points, an eighth of the width), its sides (5th and 95th centile of the skin's columns between brow and mouth)
  const rowN = (y) => { let n = 0; for (let x = 12; x <= 51; x++) if (isSkin(at(x, y).c)) n++; return n; };
  let top = 0; while (top < HI - 1 && rowN(top) < 8) top++;
  const xs = sk.filter((p) => p.y >= 24 && p.y <= 45).map((p) => p.x).sort((a, b) => a - b), L = xs[Math.floor(xs.length * 0.05)], R = xs[Math.floor(xs.length * 0.95)], cx = Math.round((L + R) / 2);
  // hair: what sits right above the forehead (6 rows, the middle half of the face's width). The background is what the two top corners show
  const bg = bins(px.filter((p) => p.y < 8 && (p.x < 8 || p.x > 55)))[0].c, hw = Math.max(4, Math.round((R - L) / 4));
  let band = px.filter((p) => p.y < top && p.y >= top - 6 && Math.abs(p.x - cx) <= hw && !isSkin(p.c));
  // the forehead touches the frame: the hair is what frames it, in the top rows on both sides, when it is not the background
  if (band.length < 12) { const edge = px.filter((p) => p.y <= top + 5 && Math.abs(p.x - cx) <= (R - L) / 2 + 4 && !isSkin(p.c) && dist(p.c, bg) >= NEAR); if (edge.length >= 12) { band = edge; notes.push("Front au bord du cadre : cheveux lus autour"); } }
  const hc = bins(band)[0]?.c ?? null;
  if (!hc || band.length < 12) { s.hair.shape = "bald"; notes.push(top < 3 ? "Front coupé par le cadre : cheveux non lus" : "Rien au-dessus du front : crâne nu"); }
  else if (dist(hc, bg) < NEAR / 2 && top > 16) { s.hair.shape = "bald"; notes.push("Au-dessus du front, c'est le fond : crâne nu"); }
  else {
    s.hair.color = hexOf(hc);
    // long hair: hair-coloured points on both sides of the jaw and under it (a face is about 1.3 times as tall as wide)
    const jaw = Math.min(HI - 5, Math.round(top + (R - L) * 1.3)), side = (f) => px.filter((p) => p.y >= jaw - 4 && p.y <= jaw + 4 && f(p.x) && dist(p.c, hc) < NEAR).length;
    const l = side((x) => x < L - 1), r = side((x) => x > R + 1);
    // 18 points a side: a strand 2 points wide down the 9 rows
    s.hair.shape = l >= 18 && r >= 18 ? "long" : "short"; notes.push(`Cheveux lus au-dessus du front, ${l} et ${r} points le long de la mâchoire : ${s.hair.shape === "long" ? "longs" : "courts"}`);
  }
  // the top: the bottom 6 rows, without skin (the neck) and without hair
  const low = bins(px.filter((p) => p.y >= 58 && !isSkin(p.c) && !(hc && s.hair.shape !== "bald" && dist(p.c, hc) < NEAR)))[0];
  if (low && low.n >= 38) { s.top.color = hexOf(low.c); notes.push("Haut lu en bas de l'image"); } else notes.push("Pas de vêtement visible en bas : haut tiré de l'identifiant");
  return { skin: s, notes, face: true };
}
// the test avatars are drawn at 16 × 16: each point becomes 4 × 4
const up64 = (cv) => { const c = Object.assign(document.createElement("canvas"), { width: HI, height: HI }), g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = false; g.drawImage(cv, 0, 0, HI, HI); return c; };
// the model's shapes on that reading. A cap or a hat sits where the code looked for hair: its colour goes to the headwear, the hair takes the model's
function hiHybrid(code, mo) {
  const s = JSON.parse(JSON.stringify(code)); s.from = { ...s.from, by: "code+model" };
  const hat = mo.head && mo.head !== "none";
  if (hat && mo.head !== "hood") { if (code.hair.shape !== "bald") s.accent = code.hair.color; s.hair.color = mo.hair?.color ?? s.hair.color; }
  s.hair.shape = mo.hair?.shape ?? s.hair.shape; s.glasses = !!mo.glasses; s.beard = !!mo.beard; s.head = mo.head ?? "none";
  return s;
}

const clone = (o) => JSON.parse(JSON.stringify(o));
const getp = (o, p) => p.split(".").reduce((x, k) => x[k], o);
const setp = (o, p, v) => { const ks = p.split("."), last = ks.pop(); ks.reduce((x, k) => x[k], o)[last] = v; };
// two skins are the same when everything but « from » is
const bare = (s) => JSON.stringify({ ...s, from: undefined });
const same = (a, b) => bare(a) === bare(b);
const kc = (t, cls = "") => html`<kbd class="kc ${cls}">${t}</kbd>`;
const FR = { short: "courts", long: "longs", curly: "en touffe", spiky: "en pointes", bald: "crâne nu", waistcoat: "gilet", tunic: "tunique", braces: "bretelles", none: "rien", hat: "chapeau", cap: "casquette", hood: "capuche", scarf: "écharpe", apron: "tablier", satchel: "sacoche", single: "une", double: "deux", "-1": "à gauche", 1: "à droite", true: "oui", false: "non" };
const DIS = html`aria-disabled="true"`;


/* ---------- the twelve avatars: the code's skin, the model's canned verdict, the picture's own colours ---------- */
const SUBJ = { person: "une personne", several: "plusieurs personnes", character: "un personnage dessiné", animal: "un animal", object: "un objet", logo: "un logo", landscape: "un paysage" };
const HEADFR = { hat: "un chapeau", cap: "une casquette", hood: "une capuche" };
// the picture's colours, the fullest first, each a bin and a half from the others; 6 at most: one row of swatches in every editor
function paletteOf(a) {
  if (!a.avatar) return [a.defaultColor, "#f3f0e7"];
  const d = a.cvs.getContext("2d").getImageData(0, 0, AVA, AVA).data, px = [], out = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) px.push({ c: [d[i], d[i + 1], d[i + 2]] });
  for (const b of bins(px)) { if (out.every((c) => dist(c, b.c) >= NEAR)) out.push(b.c); if (out.length === 6) break; }
  return out.map(hexOf);
}
function prep(a) {
  a.url = a.cvs.toDataURL();
  // a face: read at 64 × 64 (24-analyse-hi.js); anything else keeps the colours-only reading
  const hi = a.avatar && !a.bot ? analyseHi(a.hi ?? up64(a.cvs), a) : null, A = hi?.face ? hi : analyse(a.cvs, a); a.code = A.skin; a.notes = A.notes; a.face = A.face; a.pal = paletteOf(a);
  a.redo = null; a.verdict = null; a.ch = [];
  if (!a.model || a.bot) return;
  // the model compares the code's skin with the picture: the study's way (c), the model's shapes on the code's colours. Same skin: it validates.
  const C = hi?.face && a.model.face === "human" ? hiHybrid(a.code, a.model) : hybrid(a.cvs, a, a.model).skin, c = a.code, mo = a.model, ch = [];
  if (a.face && mo.face === "none") ch.push("ce n'est pas un visage");
  if (C.skin !== c.skin) ch.push("la peau");
  if (C.hair.shape !== c.hair.shape) ch.push(C.hair.shape === "bald" ? "crâne nu" : "cheveux " + FR[C.hair.shape]);
  // a headwear the code took for hair explains the rest: say the headwear only
  const hw = C.head !== c.head && C.head !== "none";
  if (C.hair.color !== c.hair.color && !hw) ch.push("la couleur des cheveux");
  if (C.head !== c.head) ch.push(C.head === "none" ? "plus de " + FR[c.head] : HEADFR[C.head]);
  if (C.glasses !== c.glasses) ch.push(C.glasses ? "des lunettes" : "plus de lunettes");
  if (C.beard !== c.beard) ch.push(C.beard ? "une barbe" : "plus de barbe");
  if (C.extra !== c.extra && !hw) ch.push(C.extra === "none" ? "sans " + FR[c.extra] : "avec " + FR[C.extra]);
  if (C.top.color !== c.top.color) ch.push("la couleur du haut");
  if (C.accent !== c.accent && !hw && C.extra === "scarf") ch.push("la couleur de l'accessoire");
  a.redo = C; a.verdict = same(C, c) ? "ok" : "redo"; a.ch = ch.length ? ch : ["des détails"];
}
for (const a of AVATARS) prep(a);
// every skin of this page is a v2 skin (20-wardrobe.js): the wardrobe's slots are all there
for (const a of AVATARS) if (!a.bot) { a.code = skinV2(a.code); if (a.redo) a.redo = skinV2(a.redo); }

/* ---------- the player's own picture ---------- */
// takes the place of the test avatar. me: { id, name, avatar (its Discord hash, null: none), defaultColor, cvs (16 × 16), hi (64 × 64), photo
// (the picture itself: { url, width, height }, the very file the model gets), broken (it
// didn't load), off (nobody to ask), cap (the day's budget is spent), send (shows it to the model once they agree → the answer) }
function meet(me, answer) {
  const a = { ...me, real: true, title: "", says: "", model: null }; prep(a); a.code = skinV2(a.code);
  if (answer) hear(a, answer); return AVATARS[ST.ava] = a;
}
// the model's answer, from the site: only pieces of the game, and free ones (game-protocol/portrait.ts)
function hear(a, { state, subject, says, look }) {
  if (state !== "ok" && state !== "redo") return;
  const redo = state === "redo" && look ? skinV2(look) : null, ch = redo ? changes(a.code, redo) : [];
  a.model = { subject, face: subject === "person" || subject === "character" ? "human" : "none" }; a.says = says;
  a.verdict = ch.length ? "redo" : "ok"; a.redo = ch.length ? redo : null; a.ch = ch;
}
const COLNAME = { skin: "peau", "hair.color": "cheveux", beardColor: "barbe", "top.color": "haut", trousers: "bas", shoeColor: "chaussures", accent: "couvre-chef", accent2: "accessoire" };
// what differs between two characters, in words: each piece, then the colours of what is still worn
function changes(from, to) {
  const out = [], cols = new Set(); if (from.skin !== to.skin) cols.add("skin");
  for (const sl of WSLOTS) {
    const it = pieceOf(sl, to); if (pieceOf(sl, from) !== it) out.push(sl.name === it.name ? it.name.toLowerCase() : `${sl.name.toLowerCase()} : ${it.name.toLowerCase()}`);
    if (sl.col && it.tint && it.id !== "none" && colOf(from, sl.col) !== colOf(to, sl.col)) cols.add(sl.col);
  }
  if (cols.size) out.push(`${cols.size > 1 ? "couleurs" : "couleur"} : ${[...cols].map((c) => COLNAME[c]).join(", ")}`);
  return out;
}

const thumb = (s, a, w, h, cam, yaw) => GARDE_VUES.thumb(s, bare(s) + "|" + a.id, w, h, cam, yaw);
const thImg = (s, a, w, h, cam, yaw) => html`<img class="th" src="${thumb(s, a, w, h, cam, yaw)}" width="${w}" height="${h}" alt="">`;
// a member's own picture as it is; the made-up ones are 16 points wide
const px = (a, size, cls = "") => html`<img class="px ${a.photo ? "photo" : ""} ${cls}" src="${a.photo?.url ?? a.url}" width="${size}" height="${size}" alt="">`;

// a component: its host carries it, clicks on [data-a] and keys are routed to the nearest one (99-main.js)
const keepFocus = (host, fn) => { const had = host.contains(gardeActive()), k = had ? gardeActive().closest("[data-fk]")?.dataset.fk : null; fn(); if (had) ((k && host.querySelector(`[data-fk="${k}"]`)) || host.closest(".stage"))?.focus({ preventScroll: true }); };


/* ---------- the wardrobe: three layouts of the same tool, on cream paper (what belongs to the player). Used in the entry and later in game ---------- */
// o: { a (avatar), start (skin), model (the model's skin, or null), modelNote (why there is none), onSave(skin), onClose(), saveCloses }
// The skin tone has no piece: it is a slot with a colour only, shown first.
const ESLOTS = [{ id: "skin", name: "Peau", p: null, col: "skin", cam: "head" }, ...WSLOTS];
// the game's leathers (20-figure.js LEATHER, the shoe, the hat's browns) and its ink
const SHOE_COLS = ["#2a2018", "#3a2a1c", "#5a3a1e", "#6b5a36", "#16161c"];
const WCOL = Object.assign({ skin: SKINS, "hair.color": HAIRS, "top.color": TOPS, trousers: TROUSERS, accent: SCARF, accent2: SCARF, shoeColor: SHOE_COLS, beardColor: HAIRS });
const BACKYAW = Math.PI - 0.5, FRONTYAW = 0.4;
const roy = (n) => n.toLocaleString("fr-FR").replace(/\s/g, " ") + " ROY";
// the beard takes the hair's colour until it is given its own (Léo, 27/12)
const colOf = (s, p) => getp(s, p) ?? (p === "beardColor" ? s.hair.color : undefined);
const slotOf = (id) => ESLOTS.find((s) => s.id === id) ?? ESLOTS[1];
const pieceOf = (sl, s) => (sl.p ? WITEMS[sl.id].find((i) => i.id === getp(s, sl.p)) ?? WITEMS[sl.id][0] : null);
// what the member bought: the game's own answer (wearOwns, 32-wear-6-joueur.js), asked each time: the shop may sell a piece while this is open
const owns = (E, sl, it) => wearOwns(sl.id, it.id);
// the pieces worn that are not bought: they can be tried on, not kept
const trials = (E) => WSLOTS.filter((sl) => !owns(E, sl, pieceOf(sl, E.cur)));

const edNew = (o) => ({ a: o.a, o, cur: clone(o.start), saved: clone(o.start), hist: [], model: o.model ?? null, slot: "hair", page: {}, live: false, });
const edPush = (E) => { E.hist.push(clone(E.cur)); };
const edMine = (E) => { E.cur.from = { ...E.cur.from, by: "member" }; };
function edSet(E, p, v) { if (getp(E.cur, p) === v) return; edPush(E); setp(E.cur, p, v); edMine(E); }
function edApply(E, s) { if (same(E.cur, s)) return; edPush(E); E.cur = clone(s); }
// at random: free and owned pieces only, colours from the picture and the game
function edRandom(E) {
  edPush(E); const s = E.cur, pal = E.a.pal;
  for (const sl of WSLOTS) setp(s, sl.p, pick(WITEMS[sl.id].filter((it) => owns(E, sl, it))).id);
  for (const p in WCOL) if (p !== "beardColor") setp(s, p, pick([...WCOL[p], ...(p === "skin" ? [] : pal)]));
  delete s.beardColor;
  s.hair.part = pick([-1, 1]); edMine(E);
}
const edDirty = (E) => !same(E.cur, E.saved);
function edAct(E, name, el, api) {
  switch (name) {
    case "undo": if (E.hist.length) E.cur = E.hist.pop(); break;
    case "rand": edRandom(E); break;
    case "tocode": edApply(E, E.a.code); break;
    case "tomodel": if (E.model) edApply(E, E.model); break;
    case "untry": { const t = trials(E); if (!t.length) break; edPush(E); for (const sl of t) { const was = pieceOf(sl, E.saved); setp(E.cur, sl.p, owns(E, sl, was) ? was.id : WITEMS[sl.id][0].id); } break; }
    case "save": if (!edDirty(E) || trials(E).length) return true; E.saved = clone(E.cur); E.o.onSave?.(clone(E.cur)); if (E.o.saveCloses) { E.o.onClose?.(); return true; } break;
    case "close": E.o.onClose?.(); return true;
    case "slot": E.slot = el.dataset.g; break;
    case "wear": { const [k, id] = el.dataset.g.split(":"); edSet(E, slotOf(k).p, id); break; }
    case "col": edSet(E, el.dataset.p, el.dataset.c); break;
    case "ashair": if (E.cur.beardColor != null) { edPush(E); delete E.cur.beardColor; edMine(E); } break;
    case "part": edSet(E, "hair.part", -E.cur.hair.part); break;
    case "pg": { const sl = slotOf(E.slot), n = Math.ceil(WITEMS[sl.id].length / +el.dataset.n); E.page[sl.id] = ((E.page[sl.id] ?? 0) + +el.dataset.g + n) % n; break; }
    default: return false;
  }
  api.draw(); return true;
}
function edKey(E, e, api) {
  const k = e.key, tag = e.target.tagName, i = ESLOTS.findIndex((s) => s.id === E.slot);
  if (k.toLowerCase() === "z") { edAct(E, "undo", null, api); return true; }
  if (k.toLowerCase() === "h") { edAct(E, "rand", null, api); return true; }
  if (k === "ArrowUp" || k === "ArrowDown") { E.slot = ESLOTS[(i + (k === "ArrowDown" ? 1 : -1) + ESLOTS.length) % ESLOTS.length].id; api.draw(); return true; }
  if (k === "Enter" && tag !== "BUTTON" && tag !== "INPUT") { edAct(E, "save", null, api); return true; }
  if (k === "Escape" && E.o.onClose) { edAct(E, "close", null, api); return true; }
  return false;
}
// a free colour moves the character while the picker is open; one undo step for the whole drag
function edFree(host, E, api) {
  host.addEventListener("input", (e) => { const t = e.target; if (t.type !== "color") return; if (!E.live) { edPush(E); E.live = true; } setp(E.cur, t.dataset.p, t.value); edMine(E); t.parentElement.style.setProperty("--c", t.value); api.refresh(); });
  host.addEventListener("change", (e) => { if (e.target.type === "color") { E.live = false; api.draw(); } });
}

/* ----- the parts the three layouts share ----- */
// a piece: a picture of the member's own character wearing it, framed on the slot. A paid piece carries its rarity and its price
function tile(E, sl, it, size) {
  const s = clone(E.cur); setp(s, sl.p, it.id);
  const on = pieceOf(sl, E.cur) === it, r = it.rar ? WRAR[it.rar] : null, own = owns(E, sl, it);
  return html`${[html`<button class="tile${on ? " on" : ""}${r ? " paid" : ""}" ${r ? html`data-css="--r:${r.color}"` : ""} data-a="wear" data-g="${sl.id}:${it.id}" data-fk="t-${sl.id}-${it.id}" aria-pressed="${String(on)}" title="${it.name}${r ? " (" + r.name + ")" : ""}">`,
    html`${thImg(s, E.a, size, size, sl.cam, sl.back ? BACKYAW : FRONTYAW)}<b>${it.name}</b>${r ? html`<i>${own ? "À toi" : roy(r.price)}</i>` : ""}</button>`]}`;
}
const freeOf = (sl) => WITEMS[sl.id].filter((i) => !i.rar), paidOf = (sl) => WITEMS[sl.id].filter((i) => i.rar);
// what tried-on pieces cost, and the one way out
function tryNote(E) {
  const t = trials(E); if (!t.length) return "";
  const sum = t.reduce((n, sl) => n + WRAR[pieceOf(sl, E.cur).rar].price, 0);
  return html`<div class="wtry"><div class="wtry-h"><b>${t.length > 1 ? t.length + " pièces à l'essai" : "1 pièce à l'essai"}</b><i>${roy(sum)}</i></div><span>${t.length > 1 ? "Elles s'achètent" : "Elle s'achète"} à la Boutique du bourg.</span><button class="b2 sm" data-a="untry" data-fk="untry">${t.length > 1 ? "Les retirer" : "La retirer"}</button></div>`;
}
// the tool's own actions, on ONE line and all of ONE shape (Léo, 27/12: « rien n'est pareil »): three groups, the one filled button last.
// A button that cannot act now keeps its place and its shape, with a dashed edge.
function wbar(E) {
  const dirty = edDirty(E), t = trials(E).length, bt = (a, label, key, off) => html`<button class="b2 sm" data-a="${a}" data-fk="${a}" ${off ? DIS : ""}>${key ? kc(key) : ""}${label}</button>`;
  return html`${[html`<footer class="wbar"><span class="wgrp">${bt("undo", "Annuler", "Z", !E.hist.length)}${bt("rand", "Au hasard", "H")}</span>`,
    html`<span class="wgrp"><span class="wl">Repartir de</span>${bt("tocode", "Celui du code", "", same(E.cur, E.a.code))}${E.model ? bt("tomodel", "Celui de l'IA", "", same(E.cur, E.model)) : ""}</span>`,
    html`<span class="sp"></span><span class="wgrp">`,
    E.o.onClose ? bt("close", "Fermer", "Échap") : "",
    html`<button class="b1 sm" data-a="save" data-fk="save" ${dirty && !t ? "" : DIS}>${kc("Entrée", "dk")}Enregistrer</button></span></footer>`]}`;
}
// the big character on its lit booth; a back piece is shown from behind
const booth = (w, h) => html`<div class="booth" data-css="width:${w}px;height:${h}px">${cvs("main", w, h)}<span class="turn">${kc("Glisser")}tourner</span></div>`;
function boothView(host, E) {
  const sl = slotOf(E.slot), v = v3(host, "main", [{ s: E.cur, a: E.a }], { plinth: "ground", drag: true, cam: "body" });
  if (v && sl.back) v.yaw = BACKYAW;
  return v;
}
// what a slot wears now, in words
const slotVal = (E, sl) => (sl.p ? pieceOf(sl, E.cur).name : "");
const slotChip = (E, sl) => (sl.col && (!sl.p || pieceOf(sl, E.cur).tint) ? html`<i class="chip" data-css="--c:${colOf(E.cur, sl.col)}"></i>` : "");
function editorOf(layout) {
  return (host, o) => {
    const E = edNew(o); let main;
    const api = { E, draw: () => keepFocus(host, draw), refresh: () => main?.set([{ s: E.cur, a: E.a }]), act: (n, g, el) => edAct(E, n, el, api), key: (e) => edKey(E, e, api) };
    host.__comp = api;
    function draw() { put(host, layout(E)); main = boothView(host, E); }
    edFree(host, E, api); draw(); return api;
  };
}

/* ----- A « Rayons » : the slots down the left, each with what it wears; the colour first, then the base and the market's pieces ----- */
// 7 tiles a row (7 × 84 px fill the column right of the booth): the fullest slot (14 free pieces, 8 paid) holds in 2 + 2 rows, nothing scrolls.
// What is tried on and not bought is said under the character, where the eye already is.
const COLSHORT = { skin: "de la peau", "hair.color": "des cheveux", beardColor: "de la barbe", "top.color": "du haut", trousers: "du bas", shoeColor: "des chaussures", accent: "du couvre-chef", accent2: "de l'accessoire et du dos" };
function coloursA(E, sl) {
  const it = pieceOf(sl, E.cur);
  if (!sl.col || (it && !it.tint)) return html`<div class="wcolA"><span class="wcl"><b>Couleur</b><em>${it && !it.tint && sl.col ? "cette pièce garde les siennes" : "rien à teindre ici"}</em></span></div>`;
  const p = sl.col, cur = colOf(E.cur, p), pal = sl.id === "skin" ? [] : E.a.pal, presets = WCOL[p] ?? [], known = pal.includes(cur) || presets.includes(cur);
  const sw = (c) => html`<button class="sw${c === cur ? " on" : ""}" data-a="col" data-g="${c.slice(1)}" data-p="${p}" data-c="${c}" data-fk="c-${c}" data-css="--c:${c}" aria-label="Couleur ${c}" aria-pressed="${String(c === cur)}"></button>`;
  const groups = [pal.length ? [E.a.avatar ? "De ta photo" : "De ton avatar", pal.map(sw)] : null, ["Du jeu", presets.map(sw)], ["Libre", html`<label class="sw free${known ? "" : " on"}" data-css="--c:${cur}"><input type="color" data-p="${p}" value="${cur}" aria-label="Couleur libre"></label>`]].filter(Boolean);
  // the beard follows the hair until one picks a colour for it; the header's button brings it back
  return html`<div class="wcolA"><span class="wcl"><b>Couleur</b><em>${COLSHORT[p]}</em></span>${groups.map(([l, h]) => html`<div class="swg"><span>${l}</span><div class="swr">${h}</div></div>`)}</div>`;
}
const estOf = (E) => { const t = trials(E).length, d = edDirty(E); return html`<span class="est${d || t ? " dirty" : ""}">${t ? "Retire les pièces à l'essai pour enregistrer" : d ? "Pas enregistré" : "Enregistré"}</span>`; };
const layA = (E) => {
  const sl = slotOf(E.slot), paid = sl.p ? paidOf(sl) : [], tsz = gardeTile(sl.p ? freeOf(sl).length : 0, paid.length), tr = new Set(trials(E).map((s) => s.id));
  return html`${[html`<div class="wd wA pap2"><header class="wh"><h2>Garde-robe</h2><span class="wsub">${sl.name}</span><span class="sp"></span>${estOf(E)}${sl.id === "hair" ? html`<button class="b2 sm" data-a="part" data-fk="part">Raie ${E.cur.hair.part > 0 ? "à droite" : "à gauche"} : inverser</button>` : ""}${sl.id === "beard" && E.cur.beardColor != null ? html`<button class="b2 sm" data-a="ashair" data-fk="ashair">Même couleur que les cheveux</button>` : ""}</header>`,
    html`<nav class="wrail">${ESLOTS.map((s) => html`<button class="${s.id === E.slot ? "on" : ""}${tr.has(s.id) ? " try" : ""}" data-a="slot" data-g="${s.id}" data-fk="s-${s.id}">${thImg(E.cur, E.a, 40, 40, s.cam, s.back ? BACKYAW : FRONTYAW)}<span><b>${s.name}</b><em>${slotChip(E, s)}${slotVal(E, s)}</em></span></button>`)}</nav>`,
    html`<div class="wstage">${booth(274, 372)}${tryNote(E)}</div>`,
    html`<section class="wpieces">${coloursA(E, sl)}${sl.p ? html`<h4>La base</h4><div class="tiles c7">${freeOf(sl).map((it) => tile(E, sl, it, tsz))}</div>` : ""}`,
    html`${paid.length ? html`<h4>Au marché</h4><div class="tiles c7">${paid.map((it) => tile(E, sl, it, tsz))}</div>` : ""}</section>${wbar(E)}</div>`]}`;
};


const EDITORS = { A: editorOf(layA) };
/* ---------- the entry: step by step, on cream paper (it is about the player). Three frames over the same steps and the same words ---------- */
// ctx: { a (the test avatar), ex (the case), scr (the 1120 × 640 screen the flow and its wardrobe share) }
// The player's own picture knows by itself whether the budget is reached; his cases: premier, change, and avis (from the Options: his character again)
// cases: premier, panne (model down), plafond (the vision cap is reached), retour (returning player), change / change-non (the profile picture changed)
// No visitor: the game is behind the Discord login like the rest of the site (Léo, 26/12).
const GAME_FACTS = [["Le château", "C'est moi : mes salles montrent ce que je fais de vos messages."], ["Le bourg", "Ce sont vos salons : une maison par salon, un villageois par membre."], ["Toi", "Tu t'y promènes, tu suis une lettre jusqu'aux archives, tu cherches ses secrets."]];
const KEYS = [["ZQSD", "marcher"], ["Glisser", "tourner"], ["M", "la carte"], ["B", "émotes"]];
// one line, never two (Léo, 27/12)
const keyRow = () => html`<div class="krow">${[...KEYS, ...(petOwned().length ? [[PET_KEY.toUpperCase(), "familiers"]] : [])].map(([k, l]) => html`<span>${kc(k)}<em>${l}</em></span>`)}</div>`;
// where a setting lives in the game: the two names of the path, as the game writes them
const PATH = html`<span class="path"><b>Options</b><i>›</i><b>Mon personnage</b></span>`;
// the Royaume's crown: Léo's own icon (couronne.svg, 27/12), its red ground taken off, cropped to the crown (14 × 11 points)
const CROWN = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 3 14 11" shape-rendering="crispEdges"><path fill="#4a2c06" d="M2 3h2v1h-2zM7 3h2v1h-2zM12 3h2v1h-2zM1 4h1v1h-1zM4 4h1v1h-1zM6 4h1v1h-1zM9 4h1v1h-1zM11 4h1v1h-1zM14 4h1v1h-1zM1 5h1v1h-1zM4 5h1v1h-1zM6 5h1v1h-1zM9 5h1v1h-1zM11 5h1v1h-1zM14 5h1v1h-1zM1 6h1v1h-1zM5 6h2v1h-2zM9 6h2v1h-2zM14 6h1v1h-1zM1 7h1v1h-1zM14 7h1v1h-1zM1 8h1v1h-1zM14 8h1v1h-1zM1 9h1v1h-1zM3 9h2v1h-2zM7 9h2v1h-2zM11 9h2v1h-2zM14 9h1v1h-1zM1 10h1v1h-1zM14 10h1v1h-1zM1 11h1v1h-1zM14 11h1v1h-1zM1 12h1v1h-1zM14 12h1v1h-1zM2 13h12v1h-12z"/><path fill="#ffde87" d="M2 4h1v1h-1zM7 4h1v1h-1zM12 4h1v1h-1zM2 5h1v1h-1zM7 5h1v1h-1zM12 5h1v1h-1zM2 6h1v1h-1zM7 6h1v1h-1zM11 6h1v1h-1zM2 7h1v1h-1z"/><path fill="#f2b632" d="M3 4h1v1h-1zM8 4h1v1h-1zM13 4h1v1h-1zM3 5h1v1h-1zM8 5h1v1h-1zM13 5h1v1h-1zM3 6h2v1h-2zM8 6h1v1h-1zM12 6h2v1h-2zM3 7h11v1h-11zM2 8h12v1h-12z"/><path fill="#b87d19" d="M2 9h1v1h-1zM5 9h2v1h-2zM9 9h2v1h-2zM13 9h1v1h-1zM2 10h1v1h-1zM5 10h2v1h-2zM9 10h2v1h-2zM13 10h1v1h-1zM2 11h1v1h-1zM5 11h2v1h-2zM9 11h2v1h-2zM13 11h1v1h-1zM2 12h12v1h-12z"/><path fill="#ffc0d0" d="M3 10h1v1h-1zM11 10h1v1h-1z"/><path fill="#ff2e57" d="M4 10h1v1h-1zM12 10h1v1h-1zM3 11h1v1h-1zM11 11h1v1h-1z"/><path fill="#d6ecff" d="M7 10h1v1h-1z"/><path fill="#2e9bff" d="M8 10h1v1h-1zM7 11h1v1h-1z"/><path fill="#b30f33" d="M4 11h1v1h-1zM12 11h1v1h-1z"/><path fill="#0d5cc4" d="M8 11h1v1h-1z"/></svg>`);
const crest = html`<div class="crest"><img src="${CROWN}" width="336" height="264" alt=""><b>Le Royaume</b></div>`;
// the request as the bot sends it (packages/ai/src/portrait.ts): the model answers with pieces of the free catalogue only, so it has their names (Léo, 27/12)
const PROMPT2 = PORTRAIT_PROMPT;
const answer2 = (a) => JSON.stringify({ verdict: a.verdict, subject: a.model.subject, says: a.says, ...(a.verdict === "redo" ? { skin: toLook(a.redo) } : {}) });
const PIECES = WSLOTS.reduce((n, sl) => n + WITEMS[sl.id].filter((i) => i.id !== "none").length, 0);

function onbState(ctx) {
  const ex = ctx.ex, a = ctx.a, chg = ex.startsWith("change") || ex === "avis";
  const st = { a, ex, chg, step: 0, max: 0, consent: null, wait: false, res: null, use: "code", base: "code", ideas: 0, edit: null, req: false, done: false, alert: chg && ex !== "avis", later: false, mine: null, prev: null };
  // the model is asked again for each picture: a yes was for the one shown then
  if (chg && a.real) { st.mine = clone(ctx.mine); st.prev = ctx.prev ? { photo: ctx.prev } : { url: thumb(st.mine, a, 96, 96, "head", FRONTYAW) }; st.use = st.base = "mine"; }
  // already answered about this picture, the page was loaded again: nothing to ask
  if (a.real && a.verdict) { st.consent = "yes"; st.res = a.verdict; st.asked = true; if (st.res === "redo" && !chg) st.use = st.base = "model"; }
  if (chg && !a.real) {
    // before the change: another of the test pictures, and a skin the member had retouched by hand
    st.prev = AVATARS[a === AVATARS[0] ? 1 : 0]; st.mine = clone(st.prev.redo ?? st.prev.code); st.mine.glasses = "square"; st.mine.head = "hat"; st.mine.from = { ...st.mine.from, by: "member" };
    st.use = st.base = "mine"; st.consent = ex === "change" && a.avatar ? "yes" : "no"; if (st.consent === "yes") st.res = a.verdict;
  }
  return st;
}
// why the model is not asked at all
const why = (st) => (!st.a.avatar ? "default" : st.a.off ? "off" : st.ex === "plafond" || st.a.cap ? "cap" : null);
const onbSkin = (st) => ({ mine: st.mine, edit: st.edit, model: st.a.redo, code: st.a.code })[st.use] ?? st.a.code;
// the characters the member can keep
function onbOpts(st) {
  const o = [];
  if (st.chg) o.push(["mine", "Le tien aujourd'hui", st.mine]);
  o.push(["code", st.chg ? "Le nouveau, par le code" : st.res === "redo" ? "Avant, par le code" : "Fait par le code", st.a.code]);
  if (st.res === "redo") o.push(["model", st.chg ? "Le nouveau, par l'IA" : "Après, par l'IA", st.a.redo]);
  if (st.edit) o.push(["edit", "Ta retouche", st.edit]);
  return o;
}
function onbAsk(st, yes, draw) {
  st.consent = yes ? "yes" : "no"; st.req = false;
  if (!yes) { st.res = null; if (st.use === "model") st.use = st.base = st.chg ? "mine" : "code"; return draw(); }
  st.wait = true; draw();
  if (st.a.real) {
    st.asked = true;
    return void st.a.send(toLook(st.a.code)).then((ans) => {
      st.wait = false; hear(st.a, ans);
      // they went in without waiting: it is for the wardrobe
      if (st.done) return;
      // nothing left: they said yes to nothing
      if (ans.state === "cap") { st.a.cap = true; st.consent = null; } else st.res = ["ok", "redo"].includes(ans.state) ? st.a.verdict : ans.state;
      if (st.res === "redo" && !st.chg && st.use === "code") st.use = st.base = "model";
      draw();
    });
  }
  // the canned model: 2.6 s (a real vision call takes a few seconds: the wait must be seen), then the verdict of the test avatar (or no answer in the « panne » case)
  setTimeout(() => { st.wait = false; st.res = st.ex === "panne" ? "down" : st.a.verdict; if (st.res === "redo" && !st.chg && st.use === "code") st.use = st.base = "model"; draw(); }, 2600);
}
function reqHtml(st) {
  const a = st.a, ans = st.consent === "yes" && (st.res === "ok" || st.res === "redo");
  return html`${[html`<div class="req"><header><h3>La requête</h3><button class="b2 sm" data-a="req" data-fk="reqx">Fermer</button></header><div class="req-g"><div><h4>Ce qui part</h4><div class="req-s">${px(a, a.photo ? 128 : 64)}<pre>Ta photo de profil, ${a.photo?.width ?? 512} × ${a.photo?.height ?? 512} px</pre></div><pre>${JSON.stringify(toLook(a.code))}</pre>`,
    html`<h4>À qui</h4><pre>DeepSeek, tâche « vision »</pre><h4>La réponse</h4><pre>${ans ? answer2(a) : st.res === "down" ? "Aucune réponse" : "Pas encore de réponse"}</pre></div><div><h4>La consigne</h4><pre>${PROMPT2}</pre></div></div></div>`]}`;
}
function openEd(ctx, st, done) {
  const layer = document.createElement("div"); layer.className = "edlayer"; ctx.scr.append(layer);
  const note = st.a.real && st.a.avatar && !st.res ? "Pas d'avis de l'IA sur cette photo" : st.res === "ok" ? "L'IA a validé celui du code" : st.res === "down" ? "L'IA n'a pas répondu" : why(st) === "default" ? "Pas de photo à envoyer" : st.consent === "no" ? "Photo non envoyée au modèle" : "Modèle pas encore consulté";
  EDITORS[ST.edk](layer, { a: st.a, start: onbSkin(st), model: st.res === "redo" ? st.a.redo : null, modelNote: note, saveCloses: true, onSave: (s) => { st.edit = s; st.use = "edit"; }, onClose: () => { layer.remove(); ctx.scr.closest(".stage")?.focus({ preventScroll: true }); done(); } });
}

// outfit ideas: the member's own head (skin, hair, beard, glasses stay) in three outfits drawn from the free pieces and the game's colours.
// Drawn from a number, not at random: « D'autres idées » moves the number, going back shows the same three again.
const baseSkin = (st) => ({ mine: st.mine, model: st.a.redo, code: st.a.code })[st.base] ?? st.a.code;
function idea(st, n) {
  const r = rng(hash(st.a.id + "-idee-" + n)), s = clone(baseSkin(st)), free = (k) => WITEMS[k].filter((i) => !i.rar);
  for (const k of ["head", "top", "legs", "shoes", "extra", "back"]) setp(s, WSLOTS.find((x) => x.id === k).p, pick(free(k), r).id);
  for (const p of ["top.color", "trousers", "accent", "accent2", "shoeColor"]) setp(s, p, pick([...WCOL[p], ...(p === "shoeColor" || p === "trousers" ? [] : st.a.pal)], r));
  s.from = { ...s.from, by: "member" }; return s;
}
const ideas = (st) => html`<div class="ideas">${[0, 1, 2].map((i) => { const n = st.ideas * 3 + i, s = idea(st, n), on = st.edit && same(st.edit, s); return html`<button class="tile${on ? " on" : ""}" data-a="idea" data-g="${n}" data-fk="idea-${i}" aria-pressed="${String(!!on)}">${thImg(s, st.a, 116, 150, "body", FRONTYAW)}<b>${on ? "Portée" : "Essayer"}</b></button>`; })}</div>`;
/* ----- the steps: what each one says and offers, whatever the frame ----- */
// the model's step: gone when nobody can be asked. With the budget spent it stays to say so, unless only the picture's change brought them here
const asks = (st) => { const w = why(st); return !w || (w === "cap" && (!st.chg || st.ex === "avis" || !!st.asked)); };
const stepsOf = (st) => [...(st.ex === "avis" ? [] : st.chg ? ["photo"] : ["jeu", "perso"]), ...(asks(st) ? ["modele"] : []), ...(st.chg ? ["choix"] : []), "retouche", "entrer"];
const STEP_NAME = (st) => ({ jeu: "Le jeu", perso: "Ton personnage", photo: "Ta nouvelle photo", modele: "L'IA", choix: "Lequel garder", retouche: "Garde-robe", entrer: st.chg ? "Reprendre" : "Entrer" });
// → { h, lead, body, figs: [[key, label, skin]], keep, pic, pri: [label, action, class], links: [[label, action]] }
function stepView(st, id) {
  const since = memberSince();
  const a = st.a, w = why(st), opts = onbOpts(st), me = [[st.use, "", onbSkin(st)]], next = ["Continuer", "next", ""];
  const own = !!a.real, left = w === "default" ? "Tu n'as plus de photo de profil : rien n'est parti." : st.asked && st.consent === "yes" ? "L'IA l'a déjà regardée : son avis vient juste après." : w === "cap" ? "Je n'ai plus de budget pour la montrer à l'IA aujourd'hui." : w === "off" ? "Je ne peux pas la montrer à l'IA pour l'instant." : "Je te demande juste après si je peux la montrer à l'IA.";
  const sent = own ? left : st.consent === "yes" ? "Comme tu l'avais accepté, ta nouvelle photo est partie une fois chez l'IA." : a.avatar ? "Tu avais refusé l'envoi à l'IA : ta nouvelle photo n'est pas partie." : "Tu n'as plus de photo de profil : rien n'est parti.";
  switch (id) {
    case "jeu": return { h: "Bienvenue au Royaume", lead: "Le Royaume, c'est le serveur en 3D.", body: html`<dl class="facts">${GAME_FACTS.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl><h4>Les touches</h4>${keyRow()}`, pic: true, figs: [], pri: next, links: [] };
    case "perso": return { h: "Voici ton personnage", lead: a.broken ? "Je n'arrive pas à lire ta photo de profil pour l'instant. Je t'ai habillé d'après ton identifiant." : w === "default" ? "Tu n'as pas de photo de profil sur Discord. Je t'ai habillé à la couleur de ton avatar par défaut, le reste vient de ton identifiant." : "Je l'ai fabriqué à partir de ta photo de profil.",
      body: html`<div class="src">${px(a, a.photo ? 128 : 96)}<div><h4>${w === "default" ? "Les couleurs de ton avatar" : "Les couleurs de ta photo"}</h4><div class="pal">${a.pal.map((c) => html`<i data-css="--c:${c}"></i>`)}</div></div></div><p>Tu pourras tout changer dans la garde-robe.</p>`, figs: [["code", "", a.code]], wave: true, pri: next, links: [] };
    case "photo": return { h: "Ta photo de profil a changé", lead: "Ton personnage ne bouge pas tant que tu n'as pas choisi.", sent, body: html`<div class="swap big">${px(st.prev, 96)}<i></i>${px(a, 96)}</div><p>J'ai refait un personnage par le code. ${sent}</p>`, figs: [["mine", "Le tien aujourd'hui", st.mine], ["code", "Le nouveau, par le code", a.code]], pri: next, links: [] };
    case "modele": {
      const mo = a.model, req = [["Voir la requête", "req"]];
      if (w === "cap" && st.consent !== "yes") return { h: "Plafond du jour atteint", lead: "Je n'ai plus de budget pour regarder ta photo aujourd'hui. Je ne l'envoie pas.", body: html`<p>Tu gardes ce personnage. Tu pourras demander l'avis de l'IA plus tard dans ${PATH}</p>`, figs: me, pri: next, links: [] };
      // the wait: the picture under a scanning line, squares travelling to the model
      if (st.wait) return { h: "L'IA regarde ta photo", lead: "", body: html`<div class="load">${px(a, 128)}<div><p>DeepSeek la compare à ton personnage.</p><div class="lbar">${Array.from({ length: 12 }, () => html`<i></i>`)}</div><p>Quelques secondes.</p></div></div>`, figs: me, spin: true, pri: null, links: [] };
      // the one real question. The cards only explain; what sends is a button that says so (Léo, 27/12: one did not see that a click sent the picture)
      if (st.consent === null) return { h: "Montrer ta photo à une IA ?", lead: "DeepSeek, l'IA qui regarde déjà pour moi les images du serveur, valide ce personnage ou le refait.",
        body: html`${[html`<div class="choices"><div class="choice"><h5>Oui${px(a, 40)}</h5><ul><li>Ta photo part chez l'IA au clic</li><li>Sans pseudo ni messages</li><li>Tu vois ce qu'elle propose</li></ul><button class="b1" data-a="yes" data-fk="yes">Envoyer à l'IA</button></div>`,
          html`<div class="choice"><h5>Non</h5><ul><li>Rien ne part</li><li>Tu gardes ce personnage</li><li>Pour changer d'avis : ${PATH}</li></ul><button class="b2" data-a="no" data-fk="no">Ne rien envoyer</button></div></div>`]}`, figs: me, pri: null, links: req };
      if (st.consent === "no") return { h: own ? "Je n'envoie pas ta photo" : "Ta photo n'est pas partie", lead: st.chg && !own ? "Tu avais refusé l'envoi à l'IA : ta nouvelle photo est restée ici." : "Tu gardes ce personnage.", body: html`<p>Tu peux changer d'avis maintenant, ou plus tard dans ${PATH}</p>`, figs: me, pri: next, links: [["Changer d'avis", "reask"]] };
      if (st.res === "down") return { h: "L'IA n'a pas répondu", lead: "Tu gardes ce personnage.", body: html`<p>Tu peux réessayer maintenant, ou plus tard dans ${PATH}</p>`, figs: me, pri: next, links: [["Réessayer", "yes"], ...req] };
      if (st.res === "many") return { h: "Assez pour aujourd'hui", lead: `Tu as déjà demandé ${PORTRAITS_A_DAY} fois en 24 heures : je n'envoie rien. Tu gardes ce personnage.`, body: html`<p>Tu pourras redemander demain dans ${PATH}</p>`, figs: me, pri: next, links: [] };
      if (st.res === "gone") return { h: "Ta photo vient de changer", lead: "Celle-ci n'est plus la tienne : elle n'est pas partie.", body: html`<p>Recharge la page pour repartir de la nouvelle.</p>`, figs: me, pri: next, links: [] };
      if (st.res === "forgotten") return { h: "Tu m'as demandé de t'oublier", lead: "Je n'envoie rien. Tu gardes ce personnage.", body: "", figs: me, pri: next, links: [] };
      const notP = mo.face === "none", seen = html`<h4>Ce qu'elle a vu</h4><p class="quote">${a.says}</p>`, pre = st.chg && !own ? "Tu avais accepté l'envoi : ta nouvelle photo est partie une fois chez l'IA. " : "";
      if (st.res === "ok") return { h: notP ? "Pas une personne, dit l'IA" : "Ça te ressemble, dit l'IA", lead: pre + (notP ? `Elle voit ${SUBJ[mo.subject]} : elle garde ce personnage, à tes couleurs.` : "Elle valide ce personnage. Rien ne change."), body: seen, figs: me, stamp: "Validé", pri: next, links: req };
      return { h: "L'IA l'a refait", lead: pre + "Garde celui que tu préfères.", body: html`<h4>Ce qu'elle change</h4><ul class="chg">${a.ch.map((c) => html`<li>${c}</li>`)}</ul>${seen}`, figs: opts.filter(([k]) => k === "code" || k === "model"), keep: !st.chg, pri: next, links: req };
    }
    case "choix": return { h: "Lequel tu gardes ?", lead: "Tu pourras encore le retoucher juste après.", body: "", figs: opts, keep: true, pri: next, links: [] };
    case "retouche": return { h: "Envie d'une autre tenue ?", lead: `${PIECES} pièces t'attendent dans la garde-robe. Trois idées pour commencer :`,
      body: html`${ideas(st)}<div class="row1"><button class="b2" data-a="edit" data-fk="edit">Ouvrir la garde-robe</button><button class="lk" data-a="ideas" data-fk="ideas">D'autres idées</button>${st.edit ? html`<button class="lk" data-a="forget" data-fk="forget">Revenir au mien</button>` : ""}</div>`, figs: me, pri: next, links: [] };
    // the last step is the pass: who enters, and what waits behind the gate. The game's own counts: places for today's channels
    default: return { h: st.chg ? "C'est réglé" : "Ton laissez-passer", lead: "", body: html`${[html`<div class="pass"><div class="pass-p">${thImg(onbSkin(st), a, 96, 96, "head", FRONTYAW)}</div><div class="pass-t"><b>${a.name ?? "Toi"}</b><span>${since}</span></div>${px(a, 48)}</div>`,
      st.chg ? "" : html`<h4>Ce qui t'attend</h4><div class="tally"><div><b>${SECRETS.length}</b>secrets à dévoiler</div><div><b>${SUBS.length}</b>lieux à découvrir</div><div><b>9</b>ARCHIVE à rencontrer</div></div>`]}`, figs: me, wave: true, pri: [st.chg ? "Reprendre le jeu" : "Entrer dans le Royaume", "enter", "red"], links: [] };
  }
}
// the characters of a step, each on its lit booth; with « keep » each has its button. W × H is the room they share
function figsHtml(st, V, W, H, bare) {
  const n = V.figs.length; if (!n) return "";
  const cols = n > 2 && !bare ? 2 : n, rows = Math.ceil(n / cols), gap = 10, lab = n > 1 ? (V.keep ? 74 : 26) : 0;
  const w = Math.floor((W - gap * (cols - 1)) / cols), h = Math.floor((H - gap * (rows - 1)) / rows) - lab;
  return html`<div class="figs${bare ? " bare" : ""}" data-css="grid-template-columns:repeat(${cols},${w}px)">${V.figs.map(([k, l]) => html`${[html`<div class="fg${V.keep && st.use === k ? " on" : ""}"><div class="booth" data-css="width:${w}px;height:${h}px">${cvs("f-" + k, w, h)}${V.stamp ? html`<i class="stampv">${V.stamp}</i>` : ""}</div>`,
    html`${l ? html`<b>${l}</b>` : ""}${V.keep ? html`<button class="${st.use === k ? "b1" : "b2"} sm" data-a="use" data-g="${k}" data-fk="use-${k}" aria-pressed="${String(st.use === k)}">${st.use === k ? "Gardé" : "Garder celui-ci"}</button>` : ""}</div>`]}`)}</div>`;
}
const figsViews = (host, st, V, plinth, hop) => { for (const [k, , s] of V.figs) v3(host, "f-" + k, [{ s, a: st.a }], { plinth, drag: true, wave: V.wave, hop, spin: V.spin }); };
// the foot of every step, on ONE line: going back is a quiet link on the left, side doors are links, the one way forward is the filled button
const foot = (st, V) => html`${[html`<footer class="efoot">${st.step ? html`<button class="lk" data-a="back" data-fk="back">${kc("←")}Retour</button>` : ""}<span class="sp"></span>${V.links.map(([l, x]) => html`<button class="lk" data-a="${x}" data-fk="l-${x}">${l}</button>`)}`,
  html`${V.pri ? html`<button class="b1 ${V.pri[2]}" data-a="${V.pri[1]}" data-fk="pri" data-pri>${kc("Entrée", "dk")}${V.pri[0]}</button>` : ""}</footer>`]}`;
const words = (V) => html`<h3>${V.h}</h3>${V.lead ? html`<p class="lead">${V.lead}</p>` : ""}${V.body}`;

/* ----- what the three frames share: the alert in game, the game once in, a returning player ----- */
function alertHtml(st) {
  const a = st.a;
  return html`<div class="game">${st.later ? html`<button class="pap2 alert min" data-a="see" data-fk="see">${px(a, 32)}<b>Photo de profil changée</b>${kc("Voir")}</button>`
    : html`${[html`<div class="pap2 alert"><h3>Ta photo de profil a changé</h3><div class="al-b"><div class="swap">${px(st.prev, 64)}<i></i>${px(a, 64)}</div><p>J'ai refait un personnage par le code. Le tien ne bouge pas tant que tu n'as pas choisi.</p></div>`,
      html`<div class="row1"><button class="b1" data-a="see" data-fk="see">Voir le nouveau</button><button class="b2" data-a="keepmine" data-fk="keepmine">Garder le mien</button><span class="sp"></span><button class="lk" data-a="later" data-fk="later">Plus tard</button></div></div>`]}`}</div>`;
}
// what every frame does the same way; returns true when it took the action
function onbAct(ctx, st, api, name, g) {
  const n = stepsOf(st).length;
  switch (name) {
    case "next": if (st.step < n - 1) { st.step++; st.max = Math.max(st.max, st.step); st.req = false; } break;
    case "back": if (st.step) st.step--; st.req = false; break;
    case "goto": if (+g <= st.max) st.step = +g; st.req = false; break;
    case "yes": onbAsk(st, true, api.draw); return true;
    case "no": onbAsk(st, false, api.draw); return true;
    case "reask": st.consent = null; st.res = null; break;
    case "req": st.req = !st.req; break;
    case "use": st.use = g; if (g !== "edit") st.base = g; break;
    case "idea": st.edit = idea(st, +g); st.use = "edit"; break;
    case "ideas": st.ideas++; break;
    case "edit": openEd(ctx, st, api.draw); return true;
    case "forget": st.edit = null; if (st.use === "edit") st.use = st.base; break;
    case "enter": st.done = true; st.alert = false; break;
    case "keepmine": st.use = st.base = "mine"; st.done = true; st.alert = false; break;
    case "see": st.alert = false; st.later = false; break;
    case "later": st.later = true; if (ctx.later) { ctx.later(); return true; } break;
    default: return false;
  }
  api.draw(); return true;
}
// a frame: (st, V, S, id) → html; fig: [width, height, bare, plinth] of the room the characters get
function entree(frame, fig) {
  return (host, ctx) => {
    const st = onbState(ctx), api = { draw: () => keepFocus(host, draw), act: (n, g) => onbAct(ctx, st, api, n, g), key }; host.__comp = api;
    function draw() {
      if (st.done) return ctx.done(st); // the game itself comes next (87-garde-3-jeu.js)
      if (st.alert) { put(host, alertHtml(st)); return; }
      const S = stepsOf(st), id = S[st.step], V = stepView(st, id), scr = id + "|" + V.h;
      put(host, frame(st, V, S, id, figsHtml(st, V, fig[0], fig[1], fig[2])));
      // a new screen: nothing slides in (a pixel game), the character hops
      const fresh = scr !== st.shown; if (fresh) { st.shown = scr; host.querySelector(".eA,.eB,.eC")?.classList.add("fresh"); }
      figsViews(host, st, V, fig[3], fresh);
    }
    function key(e) {
      if (st.done || st.alert) return false;
      if (e.key === "ArrowLeft") { api.act("back"); return true; }
      if (e.key === "Enter" && e.target.tagName !== "BUTTON") { host.querySelector("[data-pri]")?.click(); return true; }
      return false;
    }
    draw(); return api;
  };
}
const reqLayer = (st) => (st.req ? html`<div class="reqlayer">${reqHtml(st)}</div>` : "");

/* ----- A « Feuillet » : one sheet. The steps across the top, the character on the left where it never moves, the words on the right ----- */
const frameA = (st, V, S, id, figs) => { const N = STEP_NAME(st); return html`${[html`<div class="shade"></div><div class="eA pap2">`,
  html`<nav class="steps">${S.map((s, i) => html`<button data-a="goto" data-g="${i}" data-fk="g-${i}" class="${i === st.step ? "on" : i < st.step ? "past" : ""}" ${i > st.max ? DIS : ""}><i>${i + 1}</i>${N[s]}</button>`)}</nav>`,
  html`<div class="eA-l">${V.pic ? crest : figs}</div><section class="eA-r">${words(V)}</section>${foot(st, V)}${reqLayer(st)}</div>`]}`; };


const onbA = entree(frameA, [380, 440, false, "ground"]);
  // what entry/ draws in its own way: the same states, the same actions, the same words
  const core = { onbState, onbAct, stepView, stepsOf, STEP_NAME, why, onbOpts, answer2, PROMPT2, GAME_FACTS, KEYS, SUBJ, CROWN, PIECES, ESLOTS, WSLOTS, WCOL, BACKYAW, FRONTYAW, edNew, edAct, edKey, edFree, edDirty, trials, owns, pieceOf, slotOf, colOf, freeOf, paidOf, roy, thumb, clone, setp, same, kc, keepFocus, memberSince };
  return { AVATARS, ST, EDITORS, onbA, onbSkin, bare, WRAR, idea, meet, core };
})();
}
