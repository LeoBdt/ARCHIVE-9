import { GARDE_UI } from "../ui/wardrobe-screens.js";
import { html, put } from "../../ui/html.ts";
import { icon } from "./art.js";
import { TXT } from "./texts.js";
import { b1, b2, link, photo } from "./parts.js";
import { canvas, figure } from "./stage.js";

/* ---------- the wardrobe of the entry: the character on the left page, the pieces on the right one ----------
   en-rail2: what can be changed, each with a picture of yours. en-shelf: what is free (« La base ») and what the town's shop sells (« Au marché »),
   one at a time, so that a piece is shown large. en-tile: a piece, worn by you. Under the pointer it is tried on at once on the left; a click keeps it on.
   The camera goes to what is being changed: the head, the legs, your back. The rules (what is owned, on trial, saved) are the wardrobe's own. */
const NEAR = { skin: "bust", hair: "bust", beard: "bust", glasses: "bust", head: "bust", top: "torso", extra: "torso", back: "torso", legs: "legs", shoes: "legs" };
const STAGE = [372, 400];
// few pieces: large ones. Two rows: taller pictures, so that the page is always full. [columns, picture w, picture h]
const grid = (n) => (n <= 3 ? [3, 180, 250] : n <= 6 ? [3, 180, 146] : n <= 8 ? [4, 133, 146] : n <= 10 ? [5, 104, 146] : n <= 12 ? [6, 84, 146] : [6, 84, 80]);

const shelfGrid = (list, paid) => { const [cols, w, h] = grid(list.length); return [cols, w, paid ? h - 13 : h]; }; // (the price has its line)
// hair and skin are chosen bare-headed: the hat is off as long as the page is open, in the pictures and on the left
const bare = (C, sl, s) => { if (sl.id === "hair" || sl.id === "skin") C.setp(s, "head", "none"); return s; };
const worn = (C, E, sl, it) => { const s = C.clone(E.cur); C.setp(s, sl.p, it.id); return bare(C, sl, s); };
const picture = (C, E, k, s, sl, w, h) => C.thumb(s, E.a, Math.round(w * k), Math.round(h * k), sl.cam + (h < 70 ? "+1.4" : h < 100 ? "+1.25" : "+1.08"), sl.back ? C.BACKYAW : C.FRONTYAW);
/** Asks for the pictures of every page of the wardrobe, as it would open on this character: the page it opens on first. */
export function closetPictures(o, k) {
  const C = GARDE_UI.core, E = C.edNew(o);
  for (const sl of [C.slotOf(E.slot), ...C.ESLOTS.filter((s) => s.id !== E.slot)]) {
    if (!sl.p) { for (const c of C.WCOL.skin) picture(C, E, k, Object.assign(bare(C, sl, C.clone(E.cur)), { skin: c }), sl, 104, 190); continue; }
    for (const m of [false, true]) { const list = m ? C.paidOf(sl) : C.freeOf(sl), [, w, h] = shelfGrid(list, m); for (const it of list) picture(C, E, k, worn(C, E, sl, it), sl, w, h); }
  }
}

export function closet(host, o) {
  const C = GARDE_UI.core, E = C.edNew(o), shelf = {}; let k = o.k, main = null, over = null, timer = 0;
  const api = { E, k, draw: (z) => { if (z) { k = z; mount(); } C.keepFocus(host, draw); }, refresh: () => main?.set([{ s: now() }]), act, key: (e) => C.edKey(E, e, api) }; host.__comp = api;
  const slot = () => C.slotOf(E.slot), price = (it) => (it?.rar ? GARDE_UI.WRAR[it.rar] : null);
  const onMarket = (sl) => shelf[sl.id] ?? !!C.pieceOf(sl, E.cur)?.rar;
  const pic = (s, sl, w, h) => picture(C, E, k, s, sl, w, h), now = () => bare(C, slot(), C.clone(E.cur)), wearing = (sl, it) => worn(C, E, sl, it);

  function mount() {
    put(host, html`<div class="en-book closet"><div class="en-cover"><i></i><i></i><i></i><i></i></div><div class="en-pages">
<header class="en-head"></header><div class="en-l">${photo(html`${canvas("main", STAGE[0], STAGE[1], k)}<button type="button" class="en-turn" data-a="turn" data-g="-1" data-fk="tl" aria-label="${TXT.turnLeft}"><img src="${icon("left")}" alt=""></button><button type="button" class="en-turn r" data-a="turn" data-g="1" data-fk="tr" aria-label="${TXT.turnRight}"><img src="${icon("right")}" alt=""></button>`, "sky")}<div class="en-plate"></div></div>
<nav class="en-rail2"></nav><section class="en-pieces"></section><div class="en-fold"></div><footer class="en-foot"></footer></div></div>`);
    main = figure(host, "main", now(), { frame: NEAR[E.slot] ?? "body", back: slot().back, hop: true });
  }
  const at = (sel) => host.querySelector(sel);

  /* --- the parts, written again when something changes; the character stays where it is --- */
  function rail() {
    const tr = new Set(C.trials(E).map((s) => s.id));
    put(at(".en-rail2"), C.ESLOTS.map((s) => html`<button type="button" class="${s.id === E.slot ? "on" : ""}${tr.has(s.id) ? " try" : ""}" data-a="slot" data-g="${s.id}" data-fk="s-${s.id}" aria-pressed="${String(s.id === E.slot)}"><i><img src="${icon(s.id)}" alt=""></i><b>${s.name}</b></button>`));
  }
  function colours(sl) {
    const it = C.pieceOf(sl, E.cur), p = sl.col; if (!p || (it && !it.tint)) return html`<div class="en-colours none"><h4>Couleur</h4><span>${p ? "cette pièce garde les siennes" : "rien à teindre ici"}</span></div>`;
    const cur = C.colOf(E.cur, p), own = sl.id === "skin" ? [] : E.a.pal, game = C.WCOL[p] ?? [], sw = (c) => html`<button type="button" class="en-sw${c === cur ? " on" : ""}" data-a="col" data-g="${c.slice(1)}" data-p="${p}" data-c="${c}" data-fk="c-${c}" data-css="--c:${c}" aria-label="Couleur ${c}" aria-pressed="${String(c === cur)}"></button>`;
    const free = html`<label class="en-sw free${own.includes(cur) || game.includes(cur) ? "" : " on"}" data-css="--c:${cur}"><input type="color" data-p="${p}" value="${cur}" aria-label="Couleur libre"></label>`;
    return html`<div class="en-colours">${own.length ? html`<div><h4>${E.a.avatar ? "De ta photo" : "De ton avatar"}</h4><p>${own.map(sw)}</p></div>` : ""}<div><h4>Du jeu</h4><p>${game.map(sw)}</p></div><div><h4>Libre</h4><p>${free}</p></div></div>`;
  }
  // what can still be said of it, at the end of the shelves
  const aside = (sl) => (sl.id === "hair" ? link(`Raie ${E.cur.hair.part > 0 ? "à droite" : "à gauche"} : inverser`, "part") : sl.id === "beard" && E.cur.beardColor != null ? link("Même couleur que les cheveux", "ashair") : "");
  const tile = (sl, it, w, h) => {
    const on = C.pieceOf(sl, E.cur) === it, r = price(it), own = C.owns(E, sl, it);
    return html`<button type="button" class="en-tile${on ? " on" : ""}${r ? (own ? " mine" : " sold") : ""}" data-a="wear" data-g="${sl.id}:${it.id}" data-fk="t-${sl.id}-${it.id}" aria-pressed="${String(on)}"${r ? html` data-css="--r:${r.color}"` : ""}><img src="${pic(wearing(sl, it), sl, w, h)}" width="${w}" height="${h}" alt=""><b>${it.name}</b>${r ? html`<em>${own ? "À toi" : html`<img src="${icon("coin")}" alt="">${C.roy(r.price).replace(/\s*ROY$/, "")}`}</em>` : ""}</button>`;
  };
  function pieces() {
    const sl = slot(), el = at(".en-pieces");
    // the skin has no piece: the same face in each of the game's five tones
    if (!sl.p) return put(el, html`${colours(sl)}<div class="en-tiles faces" data-css="--n:5">${C.WCOL.skin.map((c) => { const s = now(); s.skin = c; return html`<button type="button" class="en-tile${E.cur.skin === c ? " on" : ""}" data-a="col" data-g="f${c.slice(1)}" data-p="skin" data-c="${c}" data-fk="f-${c}" aria-label="Couleur ${c}" aria-pressed="${String(E.cur.skin === c)}"><img src="${pic(s, sl, 104, 190)}" width="104" height="190" alt=""></button>`; })}</div>`);
    const free = C.freeOf(sl), paid = C.paidOf(sl), m = onMarket(sl), list = m ? paid : free, [cols, w, h] = shelfGrid(list, m), tab = (on, name, list, g) => html`<button type="button" class="${on ? "on" : ""}" data-a="shelf" data-g="${g}" data-fk="sh-${g}" aria-pressed="${String(on)}">${g === "1" ? html`<img src="${icon("coin")}" alt="">` : ""}${name}<i>${list.length}</i></button>`;
    put(el, html`${colours(sl)}<div class="en-shelves">${tab(!m, "La base", free, "0")}${paid.length ? tab(m, "Au marché", paid, "1") : ""}${aside(sl)}</div><div class="en-tiles" data-css="--n:${cols}">${list.map((it) => tile(sl, it, w, h))}</div>`);
  }
  // under the character: the piece looked at, and what is on trial with the one way out
  function plate() {
    const sl = slot(), it = over ?? C.pieceOf(sl, E.cur), r = price(it), t = C.trials(E), many = t.length > 1, sum = t.reduce((n, s) => n + price(C.pieceOf(s, E.cur)).price, 0);
    put(at(".en-plate"), html`<div class="en-what"><span>${sl.name}</span><b>${it ? it.name : html`<i class="en-chip" data-css="--c:${E.cur.skin}"></i>`}</b>${r ? html`<em data-css="--r:${r.color}">${r.name}</em>` : ""}</div>${t.length ? html`<div class="en-try"><p><b>${many ? t.length + " pièces à l'essai" : "1 pièce à l'essai"}</b><b>${C.roy(sum)}</b></p><p>${many ? "Elles s'achètent" : "Elle s'achète"} à la Boutique du bourg.</p>${b2(many ? "Les retirer" : "La retirer", "untry", { small: true })}</div>` : ""}`);
  }
  function draw() {
    const t = C.trials(E).length, d = C.edDirty(E);
    put(at(".en-head"), html`<h3>Garde-robe</h3><div class="en-again"><span>Repartir de</span>${link("Celui du code", "tocode", { off: C.same(E.cur, E.a.code) })}${E.model ? link("Celui de l'IA", "tomodel", { off: C.same(E.cur, E.model) }) : ""}</div>`);
    rail(); pieces(); plate();
    put(at(".en-foot"), html`${link("Annuler", "undo", { key: "Z", off: !E.hist.length })}${link("Au hasard", "rand", { key: "H" })}<span class="en-sp"></span><span class="en-state${t || d ? " open" : ""}" role="status">${t ? "Retire les pièces à l'essai pour enregistrer" : d ? "Pas enregistré" : "Enregistré"}</span>${b2("Fermer", "close", { key: "Échap" })}${b1("Enregistrer", "save", { key: "Entrée", off: !d || t > 0 })}`);
  }

  /* --- tried on under the pointer: 60 ms on a piece is a look, less is a passage --- */
  function look(it) {
    clearTimeout(timer); timer = setTimeout(() => { if (over === it || !host.isConnected) return; over = it; const sl = slot(); main?.set([{ s: it ? wearing(sl, it) : now() }]); plate(); }, it ? 60 : 120);
  }
  host.addEventListener("pointerover", (e) => { const b = e.target.closest?.(".en-tile[data-a=wear]"); look(b ? C.pieceOf(slot(), wearing(slot(), { id: b.dataset.g.split(":")[1] })) : null); });
  host.addEventListener("pointerleave", () => look(null));
  function act(name, g, el) {
    if (name === "turn") { main?.turnBy(+g * (Math.PI / 4)); return true; }
    if (name === "shelf") { shelf[E.slot] = g === "1"; C.keepFocus(host, draw); return true; }
    const was = E.slot, cur = E.cur, before = JSON.stringify(cur); clearTimeout(timer); over = null;
    const done = C.edAct(E, name, el, api); if (!host.isConnected) return done;
    if (E.slot !== was) { main?.look(NEAR[E.slot] ?? "body", slot().back); main?.set([{ s: now() }]); }
    // SOUND: cloth, when something new is put on
    if (JSON.stringify(E.cur) !== before) { main?.set([{ s: now() }]); if (main && name !== "col") main.t0 = performance.now() / 1000; }
    return done;
  }
  api.key = (e) => { const was = E.slot, before = JSON.stringify(E.cur), took = C.edKey(E, e, api); if (took && host.isConnected) { if (E.slot !== was) main?.look(NEAR[E.slot] ?? "body", slot().back); if (E.slot !== was || JSON.stringify(E.cur) !== before) main?.set([{ s: now() }]); } return took; };
  C.edFree(host, E, api); mount(); draw(); return api;
}
