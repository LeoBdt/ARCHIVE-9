import { bookOpen } from "../world/places.js";
import { mapOpen } from "../camera/views.js";
import { $ } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { onRelease } from "../engine/keys.js";
import { EMW, emoOpen } from "../emotes/emotes.js";
import { emoPages } from "../emotes/premium.js";
import { snd } from "../sound/sound.js";
import { html } from "../../ui/html.ts";
import { player } from "../actors/people.js";
import { PET_KEY } from "./pets-panel.js";
import { wheelNames } from "../ui/window-looks-late.js";
import { PETS, ROY, SHOPUI, SHOP_FAM, SHOP_GIVEN, SHOP_RAR, petFloor, petFollow, petMine, petOf, petPics, petPrice, petPuff, roy } from "./shop.js";

/* ---------- the pets on the emotes' wheel: P held, a page a rarity, letting go calls the one you point at. P pressed: yours plays its gesture ----------
   The wheel is the emotes' own (emoOpen, emotes/emotes.js): the same aim, digits and pages. Its button in the top bar opens it too: a click chooses then. */
// PET_HOLD_MS: P let go before that is a press, after it the wheel is up. A key you tap is down about 0.1 s: twice that and a margin, so a tap never
// opens it and the wheel comes as soon as it can. (B needs none: it only opens a wheel. HOLD_S, 0.75 s, guards against a skip by accident)
export const PET_HOLD_MS = 250;
const FACE = 56; // px on screen, one of the wheel's pixels for one of the picture's
const faces = new Map();
// the wheel asks for its pages many times a frame, and their markup carries the pictures: written once, then again when a picture comes
let PAGES = [];

/** The shop's picture of a pet, cut out of its cream paper and brought to the wheel's pixels. */
export function cutOut({ data, width: w, height: h }) {
  const n = w * h, bg = [data[0], data[1], data[2]], paper = (i) => Math.abs(data[i * 4] - bg[0]) + Math.abs(data[i * 4 + 1] - bg[1]) + Math.abs(data[i * 4 + 2] - bg[2]) < 36;
  const near = (i) => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < n);
  // from the edges only: what is cream inside the pet stays
  const out = new Uint8Array(n), todo = []; for (let i = 0; i < n; i++) if ((i < w || i >= n - w || i % w === 0 || i % w === w - 1) && paper(i)) { out[i] = 1; todo.push(i); }
  while (todo.length) for (const j of near(todo.pop())) if (!out[j] && paper(j)) { out[j] = 1; todo.push(j); }
  // what stands apart, on the edge, and small, is something of its scene (the flower of a few of them), not the pet
  const seen = out.slice(), parts = [];
  for (let i = 0; i < n; i++) if (!seen[i]) { const part = [i]; let edge = false; seen[i] = 1; for (const k of part) { edge ||= k % w === 0 || k % w === w - 1 || k < w || k >= n - w; for (const j of near(k)) if (!seen[j]) { seen[j] = 1; part.push(j); } } parts.push({ part, edge }); }
  const big = Math.max(0, ...parts.map((p) => p.part.length)); for (const p of parts) if (p.edge && p.part.length < big / 3) for (const i of p.part) out[i] = 1;
  for (let i = 0; i < n; i++) if (out[i]) data[i * 4 + 3] = 0;
}
async function face(id) {
  if (faces.has(id) || !PETS.pics[id]) return; faces.set(id, null);
  const im = new Image(); im.src = PETS.pics[id]; await im.decode();
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = im.width; c.height = im.height; g.drawImage(im, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height); cutOut(px); g.putImageData(px, 0, 0);
  const s = document.createElement("canvas"); s.width = s.height = FACE; const k = s.getContext("2d"); k.imageSmoothingEnabled = false; k.drawImage(c, 0, 0, FACE, FACE);
  faces.set(id, s.toDataURL());
}
/** The pictures are drawn the first time, a few a frame: the wheel is up meanwhile, and each comes in its place. */
async function fill() {
  petPics();
  while (EMW.open && EMW.src?.of === "pets" && SHOP_FAM.some((d) => !faces.get(d.id))) {
    const had = [...faces.values()].filter(Boolean).length; await Promise.all(SHOP_FAM.map((d) => face(d.id)));
    if (EMW.src?.of === "pets" && [...faces.values()].filter(Boolean).length > had) { PAGES = pages(); wheelNames(); }
    await new Promise((r) => requestAnimationFrame(r));
  }
}

const slice = (d) => ({ id: d.id, name: d.name, d, face: html`<img src="${faces.get(d.id) ?? ""}" width="${FACE}" height="${FACE}" alt="">`, ...(ROY.st.pet === d.id ? { tag: html`<small class="with">Avec toi</small>` } : {}) });
export function pages() {
  return Object.entries(SHOP_RAR).flatMap(([rar, r]) => { const L = SHOP_FAM.filter((d) => d.rar === rar), n = Math.ceil(L.length / 8); return Array.from({ length: n }, (_, i) => ({ k: 1, acc: r.color, name: n > 1 ? `${r.name} ${i + 1}` : r.name, list: L.slice(i * 8, i * 8 + 8).map(slice) })); });
}
export function says(it) {
  if (!it) return html`<strong>Annuler</strong>`; const name = html`<strong>${it.name}</strong>`;
  if (petMine(it.d)) return html`<small>${ROY.st.pet === it.id ? "Ranger" : "Appeler"}</small>${name}`;
  return html`<small>Bloqué</small>${name}<small class="pr">${petPrice(it.d) ? html`${roy(petPrice(it.d))}<br>à la boutique` : SHOP_GIVEN[it.id]?.[0]}</small>`;
}
// the one you call arrives beside you, on your left, in its puff
function petCall(id) { const p = player.position, y = player.rotation.y, x = p.x - Math.cos(y) * 0.9, z = p.z + Math.sin(y) * 0.9, at = [x, petFloor(x, z, p.y + 0.5), z]; petFollow(id, at); petPuff(...at); }
function pick({ id }) {
  if (ROY.st.pet !== id) { petCall(id); return; }
  const o = PETS.mate?.o.root.position; if (o) petPuff(o.x, o.y, o.z); petFollow(null); snd("metalClick", null, 0.3);
}
const can = () => !S.intro && !S.tp && !S.st && !S.follow && !SHOPUI.open && !mapOpen() && !bookOpen() && $("#veil").style.display !== "flex";
function open(held) {
  if (EMW.open || !can()) return;
  const at = petOf(ROY.st.pet) ?? SHOP_FAM.find(petMine);
  const src = { of: "pets", key: PET_KEY, click: !held, can, pages: () => PAGES, page: 0, locked: (it) => !petMine(it.d), says, pick,
    line: () => html`<kbd>Souris</kbd> ou <kbd>1</kbd> à <kbd>${EMW.open ? emoPages()[EMW.page].list.length : 8}</kbd> choisir${held ? "" : html` <kbd>Clic</kbd> valider`} <kbd>A</kbd> <kbd>E</kbd> ou <kbd>Molette</kbd> changer de rareté <kbd>Échap</kbd> annuler` };
  PAGES = pages(); src.page = Math.max(0, PAGES.findIndex((p) => p.list.some((it) => it.id === at?.id)));
  emoOpen(src); void fill();
}

/* --- P: a short press, or held --- */
let press = 0; // the timer of a P that is down and hasn't chosen yet
const unpress = () => { clearTimeout(press); press = 0; };
function down() { if (EMW.open || !can()) return; unpress(); press = setTimeout(() => { press = 0; open(true); }, PET_HOLD_MS); }
// its own gesture; the others see it too (net/others.js, mine). One at a time: pressed again meanwhile, it finishes
function play() { const m = PETS.mate; if (!m || m.s.act >= 0 || !can()) return; m.s.act = 0; PETS.playedAt = performance.now(); }

/** held: by its key, which is still down. Otherwise by its button, and a click chooses. */
export const petWheel = (held) => { if (held) down(); else open(false); };
export function initPetWheel() {
  // (typing in a field never gets here: engine/keys.js)
  addEventListener("keyup", (e) => { if (press && e.key.toLowerCase() === PET_KEY) { unpress(); play(); } });
  onRelease(unpress);
}
