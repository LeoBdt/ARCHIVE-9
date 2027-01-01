import { hv } from "../engine/three-setup.js";
import { ME } from "../world/waiting-room-spell-tower.js";
import { html } from "../../ui/html.ts";
import { icon } from "./art.js";
import { TXT } from "./texts.js";
import { GARDE_UI } from "../ui/wardrobe-screens.js";

/* ---------- the few pieces the entry's screens are made of ----------
   en-book: the open booklet (leather, two pages, the red thread in the fold) · en-photo: a picture stuck on the page, held by its corners ·
   en-b1, en-b2, en-lk: the three weights of a button, never more on a row · en-key: a key of the keyboard · en-stamp: red ink ·
   en-steps: the way through, stamped as it goes · en-slip: a slip of lighter paper */
export const cap = (key) => html`<kbd class="en-key" data-k="${key.toLowerCase()}">${key}</kbd>`;
export const b1 = (label, act, o = {}) => html`<button type="button" class="en-b1${o.red ? " red" : ""}" data-a="${act}" data-g="${o.g ?? ""}" data-fk="${o.fk ?? act}" aria-disabled="${String(!!o.off)}"${o.main ? html` data-pri` : ""}>${label}${o.key ? cap(o.key) : ""}</button>`;
export const b2 = (label, act, o = {}) => html`<button type="button" class="en-b2${o.small ? " small" : ""}" data-a="${act}" data-g="${o.g ?? ""}" data-fk="${o.fk ?? act}" aria-disabled="${String(!!o.off)}">${label}${o.key ? cap(o.key) : ""}</button>`;
export const link = (label, act, o = {}) => html`<button type="button" class="en-lk" data-a="${act}" data-fk="${o.fk ?? act}" aria-disabled="${String(!!o.off)}">${o.back ? html`<img src="${icon("left")}" alt="">` : ""}<span>${label}</span>${o.key ? cap(o.key) : ""}</button>`;
export const stamp = (word) => html`<i class="en-stamp">${word}</i>`;
export const photo = (inside, cls = "") => html`<div class="en-photo ${cls}">${inside}<s></s><s></s><s></s><s></s></div>`;
/** The member's own picture as it is; the made-up ones are 16 points wide. */
export const avatar = (a, size) => html`<img class="en-px${a.photo ? " real" : ""}" src="${a.photo?.url ?? a.url}" width="${size}" height="${size}" alt="">`;
/** The member's name, as it is shown everywhere in the game: their own once the site said who they are. */
export const myName = (a) => a?.name ?? hv("moi") ?? ME.name;
/** Since when the bot knows them; a test avatar keeps the sample line. */
export const since = (a) => (a?.real ? GARDE_UI.core.memberSince() : TXT.since);
const size = (name) => (name.length > 24 ? "xs" : name.length > 14 ? "sm" : "");
/** Who the booklet belongs to: the picture, the name, the day. */
export const holder = (a) => html`<div class="en-holder">${avatar(a, 56)}<div><b class="${size(myName(a))}">${myName(a)}</b><span>${since(a)}</span></div></div>`;
export const nameSize = size;
export const steps = (list, at, max, names, fresh) => html`<nav class="en-steps">${list.map((s, i) => html`<button type="button" data-a="goto" data-g="${i}" data-fk="g-${i}" class="${i === at ? "on" : i < at ? "past" : ""}${fresh && i === at - 1 ? " new" : ""}" aria-disabled="${String(i > max)}"${i === at ? html` aria-current="step"` : ""}><i><img src="${icon(s, i < at ? "#c8232f" : i === at ? "#fbf8ee" : "#26221d")}" alt=""></i><span>${names[s]}</span></button>`)}</nav>`;
