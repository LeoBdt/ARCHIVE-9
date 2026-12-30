import { T, pick, rng } from "../engine/boot.js";
import { DOSSIERS, PEOPLE, seedOf } from "../data/server-data.js";
import { sh } from "../engine/three-setup.js";
import { MONTHS } from "../ui/fragment-card.js";

/* ---------- the members: one villager each, his looks read from his Discord avatar, the top of his dossier ---------- */
// prod: members where in_guild and not is_server (royaume.ts, members), each with members.avatar (the Discord hash, format.ts avatarUrl).
export let MEMBERS;
export let memberOf;

// The picture: the site shows the 16 × 16 Discord avatar drawn big with hard pixels (Avatar.tsx, size 16). The game reads the same 256 pixels.
// prod: img.crossOrigin = "anonymous", src = avatarUrl(id, hash, 16), drawn on a 16 × 16 canvas (the CDN must answer with CORS: to check in
// phase 2, else the site relays the picture). No hash or a failed load: the site's square in avatarColor(id) (format.ts), same derivation.
// Prototype: a stand-in picture drawn from the name (a background, a head, shoulders), so the derivation runs on something.
const AVA = 16, SKINS = ["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"];
export function mockAvatar(name) {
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
  const cvs = mockAvatar(name), lk = { ...looksFrom(cvs, seedOf(name)), cvs, url: cvs.toDataURL() }; MEMBER_LOOKS.set(name, lk); return lk;
}

// the bond: the three classes of the direct (apps/screen feed.ts: CLOSE = 20 on affinity -50..50; trust is not used). prod: GET /api/relations people[].affinity
export const BOND = { close: ["Proche", "#3ddc84"], neutral: ["Neutre", "#e9e4d6"], tense: ["Tendu", "#ff9b3d"] };
export const bondOf = (a) => (a >= 20 ? "close" : a >= 0 ? "neutral" : "tense");
// The top of a dossier, as the site's Dossier page shows it (GET /api/dossiers/:id: tagline, fragments, firstSeenAt, stats.peers over 90 days).
// Values made up, steady for a name.
const TAGLINES = ["Casse tout en voulant l'améliorer, puis répare en direct.", "Toujours la première à lancer un sondage.", "Répond dans la minute, même à 3 h du matin.", "Le plus calme du serveur, jusqu'à ce qu'on parle de Factorio.", "Poste une recette par semaine dans #cuisine, personne ne la fait.", "Classe tout en tier-list, même les grille-pains.", "Vient surtout le soir et repart avec le dernier mot.", "Parle peu, mais toujours au bon moment.", "A un avis sur chaque alim et le donne.", "Revient après chaque absence comme s'il n'était jamais parti."];
const AFFINITY = { Nico: 38, Lou: 44, Malik: 24, Kurt: -7, Inès: 12, Sacha: 27, Jade: 18, Théo: 9, Yanis: 21, Camille: 5, Bastien: -3, Zoé: 15, Tom: 31 };
const TOPS = new Map();
export function dossierTop(name) {
  if (TOPS.has(name)) return TOPS.get(name);
  const m = memberOf.get(name); if (!m || m.bot) return null;
  const r = rng(seedOf(name) + 11), n = m.ds.items.length, since = new Date(Date.UTC(2026, 7, 14) + Math.floor(r() * 125) * 86400000);
  const others = MEMBERS.filter((x) => !x.bot && x !== m).map((x) => [x, (x.ds.items.length + 4) * (0.3 + r())]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  let top = 40 + Math.round((n + 6) * 3 * (0.5 + r()));
  const peers = others.map(([x]) => { const k = top; top = Math.max(1, Math.round(top * (0.35 + r() * 0.4))); return [x.name, k]; });
  const t = { frag: n, msgs: Math.round((n + 3) * 37 + r() * 200), since, tagline: pick(TAGLINES, r), affinity: AFFINITY[name] ?? Math.round(-12 + r() * 52), peers };
  TOPS.set(name, t); return t;
}
export const dayFr = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`;

export function init() {
/* ---------- the members: one villager each, his looks read from his Discord avatar, the top of his dossier ---------- */
// prod: members where in_guild and not is_server (royaume.ts, members), each with members.avatar (the Discord hash, format.ts avatarUrl).
// on the server now: those with a dossier in its order, those without one yet, the bots (one may have a dossier: it stays a bot)
{
  const by = new Map(PEOPLE.map((p) => [p.id, p])), here = PEOPLE.filter((p) => p.inGuild), filed = new Set(DOSSIERS.map((ds) => ds.id)), one = (p, ds) => ({ id: p.id, name: p.name, bot: p.bot, ds, seen: p.last });
  MEMBERS = [...DOSSIERS.slice(1).map((ds) => [by.get(ds.id) ?? { ...ds, bot: false, inGuild: true, last: null }, ds]).filter(([p]) => p.inGuild && !p.bot).map(([p, ds]) => one(p, ds)),
    ...here.filter((p) => !p.bot && !filed.has(p.id)).map((p) => one(p, { id: p.id, name: p.name, items: [] })), ...here.filter((p) => p.bot).map((p) => one(p, null))];
}
memberOf = new Map(MEMBERS.map((m) => [m.name, m]));
}
