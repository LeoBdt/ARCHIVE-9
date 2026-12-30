import { $, T } from "./boot.js";
import { cam } from "./three-setup.js";
import { snd } from "../sound/sound.js";
import { olDraw } from "../ui/pointing.js";
import { html, put } from "../../ui/html.ts";
import { UI2 } from "../ui2/state.js";

/* ---------- labels (DOM, crisp over the pixel scene): only where they matter ---------- */
// a label shows when its `when()` is true: the station you look at, a visitor close by, an event
export const labels = new Set();
export function label(text, pos, cls = "", when = () => true, max = 60) {
  const el = document.createElement("div");
  el.className = "lb " + cls; el.textContent = text; el.style.display = "none";
  $("#labels").append(el);
  const l = { el, pos, max, when, obj: null, dy: 0, set(t) { if (el.textContent !== t) el.textContent = t; }, kill() { el.remove(); labels.delete(l); } };
  labels.add(l); return l;
}
export let tmp;
export let tmp2;
export function placeLabels() {
  for (const l of labels) {
    if (!l.when()) { l.el.style.display = "none"; continue; }
    l.tick?.(l);
    if (l.obj) tmp.copy(l.obj.position).y += l.dy; else tmp.copy(l.pos);
    const d = tmp.distanceTo(cam.position);
    tmp.project(cam);
    if (tmp.z > 1 || d > l.max) { l.el.style.display = "none"; continue; }
    l.el.style.display = "";
    if (UI2.label) { UI2.label(l, d); continue; } // [ui2]
    l.el.style.transform = `translate(${((tmp.x + 1) / 2) * innerWidth}px,${((1 - tmp.y) / 2) * innerHeight}px) translate(-50%,-100%)`;
  }
  olDraw(); // what can be clicked, outlined over the scene just drawn (66-point.js)
}
// the till roll: newest line on top, click to unfold
export let rollEl;
// a line's kind is its own first words (the game writes them that way), in its colour: the day's ledger's where that kind is in it (81-ledger.js)
const ROLL_KIND = { Réponse: "#ff4757", Action: "#ff6b78", Rangement: "#d98a3d", Fichier: "#6fb7ff", Recherche: "#6fb7ff", Réflexion: "#b48cff", Skill: "#b48cff", Analyse: "#3ddc84", Fragment: "#4fc3c3", Résumé: "#4fc3c3", Vocal: "#f5c542", Lien: "#f5d76e", Passe: "#f5d76e", Secret: "#f5d76e", Royaume: "#e9e9ee" };
function rollKind(t) {
  const m = /^(Rangement|Fichier|Réflexion|Analyse|Lien|Action|Skill|Secret|Résumé|Recherche|Passe)\b/.exec(t); if (m) return [m[1], t.startsWith(m[1] + " : ") ? t.slice(m[1].length + 3) : t];
  return [t.startsWith("Répondu") ? "Réponse" : t.startsWith("#") ? "Fragment" : /^ARCHIVE-7 accueille/.test(t) ? "Vocal" : "Royaume", t];
}
// under the last line: how many came before it (a click unfolds them), or the way to fold them back
function rollMore() { const n = rollEl.querySelectorAll(".l").length, open = rollEl.classList.contains("open"), m = rollEl.querySelector(".m"); m.style.display = n > 1 ? "" : "none"; m.classList.toggle("op", open); m.firstChild.textContent = open ? "Replier" : `${n - 1} avant`; }
export function feed(text) {
  if (text.startsWith("Rangement")) note("tidy", text.slice(12)); if (text.startsWith("Fichier")) note("print", text); if (text.startsWith("Répondu") || text.startsWith("Action") || text.startsWith("Réflexion")) note("keep", text);
  const d = document.createElement("div");
  const t = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
  const [kind, rest] = rollKind(text), ls = rollEl.querySelector(".ls");
  d.className = "l"; put(d, html`<time>${t}</time><span><small data-css="background:${ROLL_KIND[kind]}">${kind}</small></span>`); d.lastChild.append(rest.slice(0, 1).toUpperCase() + rest.slice(1));
  ls.prepend(d);
  while (ls.children.length > 8) ls.lastChild.remove();
  rollMore();
}

// what happened lately at a place: the panel of a « poste » shows its last lines
export const LOG = {};
export function note(key, text) { const t = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" }); (LOG[key] ??= []).unshift([t, text]); LOG[key].length = Math.min(LOG[key].length, 6); }

export function init() {
tmp = new T.Vector3();
tmp2 = new T.Vector3();
// the till roll: newest line on top, click to unfold
rollEl = $("#roll");
rollEl.onclick = () => { rollEl.classList.toggle("open"); rollMore(); snd("bookFlip2", null, 0.4); };
}
