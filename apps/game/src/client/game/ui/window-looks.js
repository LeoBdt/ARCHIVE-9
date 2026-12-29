import { groundPoint } from "../world/land.js";
import { kc } from "./info-sheet.js";
import { drawOpts, toggleOpts, set_drawOpts } from "./options.js";
import { BOOK, ZONES, drawBook, locate, set_drawBook } from "../world/places.js";
import { birdFound, mapLine } from "./map.js";

/* ---------- the chosen looks of the interface (Léo's picks of 25/12), laid over what each window already builds ---------- */
// Each window keeps its own code and data (70-options.js, 75-places.js, 80-map.js…): what is here only lays out what it has just drawn,
// so a choice added there, a secret more, a new page show up without a word here.

/* --- the menu bar: icons by groups; the value beside the icon, the name under it when pointed at --- */
// each button's own text stays the source (« Ciel : matin », « Carnet 7/8 », « Son coupé »): its name goes to data-l, its value to data-v
function menuSync() {
  for (const b of document.querySelectorAll(".hud.tr button")) {
    const t = b.querySelector("span")?.textContent ?? "", m = /^(Ciel|Météo) : (.*)$/.exec(t) ?? /^(Carnet|Pixels) (.*)$/.exec(t), l = m ? m[1] : t, v = m ? m[2].slice(0, 1).toUpperCase() + m[2].slice(1) : "";
    if (b.dataset.l !== l) b.dataset.l = l; if (b.dataset.v !== v) b.dataset.v = v;
  }
}
function optsLayout() {
  const el = document.querySelector("#opts"), tabs = el.querySelector(".tabs"); if (!tabs) return;
  const left = document.createElement("div"), main = document.createElement("div"), esc = document.createElement("button");
  left.className = "ot"; left.innerHTML = "<h2>Options</h2>"; left.append(...tabs.children); tabs.remove();
  esc.className = "foot esc"; esc.innerHTML = `${kc("Échap", "rd")}fermer`; esc.onclick = toggleOpts; left.append(esc);
  main.className = "om"; main.append(...el.childNodes); el.append(left, main); el.dataset.tab = left.querySelector("[aria-pressed=true]")?.dataset.tab ?? "";
  // a row of choices: boxes on three columns at most (the longest name, a music's, fills a third of the window); any other row: plain buttons
  for (const r of main.querySelectorAll(".row")) { const n = r.querySelectorAll("button[data-k]").length; if (n) { r.classList.add("rdo"); r.style.setProperty("--n", Math.min(3, n)); } else r.classList.add("btn"); }
  // the mixing desk: each title and its sliders, side by side
  const mx = [...main.querySelectorAll(":scope > .mx")];
  if (mx.length > 1) { const cols = document.createElement("div"); cols.className = "cols"; mx[0].previousElementSibling.before(cols); for (const m of mx) { const g = document.createElement("div"); g.append(m.previousElementSibling, m); cols.append(g); } }
  main.querySelectorAll("input[type=range]").forEach(optsFill);
  // measured once the later files have added their own rows; the lights keep a narrow window, the picture is what is tuned
  el.classList.remove("two"); queueMicrotask(() => el.classList.toggle("two", el.dataset.tab !== "lum" && main.scrollHeight > main.clientHeight + 1));
}
// a slider shows how full it is (--v), and where 100 % stands
const optsFill = (x) => x.style.setProperty("--v", `${((+x.value - +x.min) / (+x.max - +x.min)) * 100}%`);
// one segment a thing while a segment keeps 6 px (the tab is 204 wide, 2 px between two: 25 at most); past that, a plain bar
const bookBar = (n, of) => (of <= 25 ? `<u>${Array.from({ length: of }, (_, i) => `<i class="${i < n ? "ok" : ""}"></i>`).join("")}</u>` : `<u class="one"><i class="ok" style="flex:0 0 ${(n / of) * 100}%"></i><i></i></u>`);
function bookLayout() {
  const el = document.querySelector("#book .in"), tabs = el.querySelector(".tabs"), act = el.querySelector(".act"); if (!tabs || !act) return;
  const left = document.createElement("div"), right = document.createElement("div"), top = document.createElement("div"), h3 = [...el.querySelectorAll("h3")];
  left.className = "bl"; left.append(el.querySelector("h2"));
  for (const b of [...tabs.children]) { const m = /^(.*) (\d+)\/(\d+)$/.exec(b.textContent); if (m) b.innerHTML = `<small>${m[1]}</small><b>${m[2]} / ${m[3]}</b>${bookBar(+m[2], +m[3])}`; left.append(b); }
  const forget = el.querySelector("#bforget"), close = el.querySelector("#bclose"); left.append(forget); close.innerHTML = `${kc("Échap", "dk")}fermer`;
  // the page's title: the lands' own count on the page of places (the tab counts the places), else the page's name
  top.className = "top"; top.innerHTML = `<b>${{ sec: "Secrets", arch: "Les ARCHIVE" }[BOOK.page] ?? h3[0]?.textContent ?? ""}</b>`; top.append(close);
  tabs.remove(); act.remove(); h3.forEach((h) => h.remove());
  right.className = "br"; right.append(top, ...el.childNodes); el.append(left, right);
  for (const b of right.querySelectorAll(".s:not(.ok) > b")) b.textContent = "Indice"; // a secret not found yet shows its hint, said as one
}

/* --- the map: beside it, the place under the mouse (its land, what a click does), then the lands --- */
// pl: a place of the map (80-map.js) or null; zone: the land under the mouse when the zones are shown; knock: a click without the bird
export function mapSay(pl, zone = "", knock = false) {
  const hv = document.querySelector("#maphv"), lg = document.querySelector("#maplg"), bird = birdFound();
  if (!lg.innerHTML) lg.innerHTML = `<h4>Contrées</h4>${ZONES.map((z) => `<div><i style="background:${z.color}"></i>${z.name}<b>${z.subs.length}</b></div>`).join("")}`;
  if (!pl) { hv.innerHTML = bird ? `<span>${mapLine(null)}</span>` : `<p class="no">${mapLine(null)}</p>`; return; }
  const q = pl[2]?.mid ?? pl[1], land = locate(groundPoint(q.x, q.z)).zone?.name ?? "";
  hv.innerHTML = `<small>Lieu</small><b>${pl[0]}</b><span>${land}</span>` + (bird ? `<div class="do">${kc("Clic", "dk")}y voler</div>` : `<p class="no">Il manque l'oiseau pour y voler${knock ? ". Il est caché quelque part dans le Royaume" : ""}</p>`);
}

export function init() {
new MutationObserver(menuSync).observe(document.querySelector(".hud.tr"), { subtree: true, childList: true, characterData: true }); menuSync();

/* --- options: a wide window, its tabs on the left, each choice a row of boxes to tick --- */
{ const draw0 = drawOpts; set_drawOpts(() => { draw0(); optsLayout(); }); }
document.querySelector("#opts").addEventListener("input", (e) => { if (e.target.type === "range") optsFill(e.target); });
document.querySelector("#opts").addEventListener("click", (e) => { if (e.target.id === "opts") toggleOpts(); }); // a click on the veil closes it

/* --- the notebook: a double page, how far you are on the left (one tab a page, its count, its bar), the list on the right --- */
{ const draw0 = drawBook; set_drawBook(() => { draw0(); bookLayout(); }); }
}
