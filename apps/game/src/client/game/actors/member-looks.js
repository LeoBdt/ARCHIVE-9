import { DEVTOOLS, T, pick, rng } from "../engine/boot.js";
import { BONDS, DOSSIERS, PEOPLE, seedOf } from "../data/server-data.js";
import { sh } from "../engine/three-setup.js";
import { MONTHS } from "../ui/fragment-card.js";
import { SQUARE } from "../world/square.js";
import { photoOf, photoUrl } from "../../net/photos.ts";
import { html } from "../../ui/html.ts";

/* ---------- the members: one villager each, his looks read from his Discord avatar, the top of his dossier ---------- */
// prod: members where in_guild and not is_server (royaume.ts, members), each with members.avatar (the Discord hash, format.ts avatarUrl).
export let MEMBERS;
export let memberOf;

// The picture: the site shows the 16 × 16 Discord avatar drawn big with hard pixels (Avatar.tsx, size 16). The game reads the same 256 pixels.
// Until it is there, or for someone who has none: a stand-in drawn from their id (a background, a head, shoulders). Their clothes keep its colours.
const AVA = 16, SKINS = ["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"];
export function standIn(name) {
  const r = rng(seedOf(name) + 5), c = document.createElement("canvas"); c.width = c.height = AVA; const g = c.getContext("2d");
  const bg = pick(["#1f4a5c", "#5c3a1f", "#2a4a2a", "#3a2a4a", "#4a2a33", "#3b2a5c", "#b3202f", "#1d4f7a", "#1f6a45", "#e0782a", "#7a5ab8", "#d9b84a", "#2a8a8a", "#c2527a", "#e9e4d6", "#26404f"], r);
  const skin = pick(SKINS, r), hair = pick(["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20", "#8a2a33"], r), top = pick(["#f3f0e7", "#16161c", "#b3202f", "#4aa3ff", "#3ddc84", "#f5d76e", "#6b6b75"], r);
  g.fillStyle = bg; g.fillRect(0, 0, AVA, AVA);
  g.fillStyle = top; g.fillRect(2, 12, 12, 4); g.fillRect(4, 11, 8, 1);
  g.fillStyle = skin; g.fillRect(5, 4, 6, 7); g.fillRect(7, 11, 2, 1);
  g.fillStyle = hair; g.fillRect(4, 2, 8, 3); g.fillRect(4, 5, 1, 3); g.fillRect(11, 5, 1, r() < 0.5 ? 5 : 2);
  g.fillStyle = "#16161c"; g.fillRect(6, 7, 1, 1); g.fillRect(9, 7, 1, 1);
  return c;
}
// The colours of a picture, the fullest first: 256 pixels sorted into 512 boxes (3 bits a channel), each box's mean colour.
// clothes: the first (the colour you know him by from afar); hair and trousers: the darkest of the four main colours after it;
// skin: the palette tone closest to one of the main colours when one is close (a face), otherwise drawn from the id (a logo, a cat)
function looksFrom(cvs, seed) {
  const d = cvs.getContext("2d").getImageData(0, 0, AVA, AVA).data, bins = new Map();
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = ((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5); const b = bins.get(k) ?? bins.set(k, [0, 0, 0, 0]).get(k); b[0]++; b[1] += d[i]; b[2] += d[i + 1]; b[3] += d[i + 2]; }
  const cols = [...bins.values()].sort((a, b) => b[0] - a[0]).map(([n, r, g, b]) => [n, r / n, g / n, b / n]), rgb = (h) => { const c = new T.Color(h); return [0, c.r * 255, c.g * 255, c.b * 255]; };
  const hex = (c) => "#" + [c[1], c[2], c[3]].map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""), dist = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]), lum = (c) => c[1] * 0.3 + c[2] * 0.59 + c[3] * 0.11;
  if (!cols.length) return null;
  const main = cols.slice(0, 4), first = main[0];
  let skin = null, best = 40; for (const c of main) for (const t of SKINS) { const e = dist(c, rgb(t)); if (e < best) { best = e; skin = t; } }
  const rest = main.slice(1).filter((c) => dist(c, first) > 50 && (!skin || dist(c, rgb(skin)) > 40)).sort((a, b) => lum(a) - lum(b));
  return { shirt: hex(first), hair: rest.length ? hex(rest[0]) : sh(hex(first), 0.5), skin: skin ?? pick(SKINS, rng(seed)) };
}
const MEMBER_LOOKS = new Map();
// a member's looks and portrait (computed once); null for a name that is not a member (you, a newcomer of the sample)
export function looks(name) {
  if (MEMBER_LOOKS.has(name)) return MEMBER_LOOKS.get(name);
  const m = memberOf.get(name); if (!m || m.bot) { MEMBER_LOOKS.set(name, null); return null; }
  const cvs = standIn(name), lk = { ...looksFrom(cvs, seedOf(name)), cvs, url: cvs.toDataURL() }; MEMBER_LOOKS.set(name, lk);
  if (m.avatar) picture(m, lk);
  return lk;
}
function repaint(lk, img) { const g = lk.cvs.getContext("2d"); g.clearRect(0, 0, AVA, AVA); g.drawImage(img, 0, 0, AVA, AVA); lk.url = lk.cvs.toDataURL(); SQUARE.key = null; }
// their picture on Discord, which lets any page read it
function picture(m, lk, missing) {
  const { avatar } = m, img = new Image(), then = (draw) => () => { if (m.avatar === avatar) draw?.(); };
  img.crossOrigin = "anonymous"; img.onload = then(() => repaint(lk, img)); img.onerror = then(missing); img.src = photoUrl(m, AVA);
}
// the snapshot, read again, gives them another picture, or none
export function newPicture(m, avatar) {
  if ((m.avatar ?? null) === avatar) return; m.avatar = avatar;
  const lk = MEMBER_LOOKS.get(m.name), drawn = () => repaint(lk, standIn(m.name)); if (!lk) return;
  if (avatar) picture(m, lk, drawn); else drawn();
}
// the face in someone's sheet: their Discord picture once it is there, until then the portrait they have in the game
const BOT_FACES = new Map();
const botFace = (name) => BOT_FACES.get(name) ?? BOT_FACES.set(name, standIn(name).toDataURL()).get(name);
export function faceOf(m) {
  const photo = photoOf(m); if (photo) return html`<img class="real" src="${photo.url}" alt="Photo de profil de ${m.name}">`;
  return html`<img src="${m.bot ? botFace(m.name) : looks(m.name).url}" alt="Portrait de ${m.name}">`;
}

// the bond: the three classes of the direct (apps/screen feed.ts: CLOSE = 20 on affinity -50..50; trust is not used). prod: GET /api/relations people[].affinity
export const BOND = { close: ["Proche", "#3ddc84"], neutral: ["Neutre", "#e9e4d6"], tense: ["Tendu", "#ff9b3d"] };
export const bondOf = (a) => (a >= 20 ? "close" : a >= 0 ? "neutral" : "tense");
/** What it feels for them, -50 to 50. Null: it has no bond with them yet. */
export const affinityOf = (name) => (DEVTOOLS.affinity ? DEVTOOLS.affinity(name) : BONDS.people.find((p) => p.name === name)?.affinity ?? null);
export const dayFr = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`;

export function init() {
/* ---------- the members: one villager each, his looks read from his Discord avatar, the top of his dossier ---------- */
// prod: members where in_guild and not is_server (royaume.ts, members), each with members.avatar (the Discord hash, format.ts avatarUrl).
// on the server now: those with a dossier in its order, those without one yet, the bots (one may have a dossier: it stays a bot)
{
  const by = new Map(PEOPLE.map((p) => [p.id, p])), here = PEOPLE.filter((p) => p.inGuild), filed = new Set(DOSSIERS.map((ds) => ds.id)), one = (p, ds) => ({ id: p.id, name: p.name, bot: p.bot, avatar: p.avatar ?? null, wrote: p.today ?? 0, messages: p.messages ?? 0, ds, seen: p.last, played: p.played });
  MEMBERS = [...DOSSIERS.slice(1).map((ds) => [by.get(ds.id) ?? { ...ds, bot: false, inGuild: true, last: null }, ds]).filter(([p]) => p.inGuild && !p.bot).map(([p, ds]) => one(p, ds)),
    ...here.filter((p) => !p.bot && !filed.has(p.id)).map((p) => one(p, { id: p.id, name: p.name, items: [] })), ...here.filter((p) => p.bot).map((p) => one(p, null))];
}
memberOf = new Map(MEMBERS.map((m) => [m.name, m]));
}
