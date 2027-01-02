import "../../style-update.css";
import { sprite } from "../ui2/art.js";
import { addRules, html, update } from "../../ui/html.ts";
import { lasted, last, has, over, stages } from "./steps.ts";

/* ---------- the follow-up of an update: four stages, what each took, and what ARCHIVE-9 says ----------
   Only what was told: a stage that runs says for how long it has, never how much is left. Eight seconds after a stage began it folds to one line, out
   of your way; a click folds it or opens it. */
const FOLD_MS = 8_000;
const HEAD = ["..WWWWWWWWWW..", ".WSSSSSSSSSSs.", ".WSkkkkkkkkSs.", "sWSk______kSss", "tWSk_1__1_kSst", "sWSk______kSss", ".WSk_2222_kSs.", ".WSk______kSs.", ".WSkkkkkkkkSs.", ".WSSSSSSSrSSs.", "..ssssssssss.."];
const face = (eyes, mouth, screen = "n") => sprite(HEAD.map((r) => r.replaceAll("_", screen).replaceAll("1", eyes).replaceAll("2", mouth)));
const ICONS = {
  // a crate on its strap, the bot's socket, two houses changing places, a flag, a cross
  pulled: [".....GG.....", ".....GG.....", ".bbbbGGbbbb.", ".bBBBGGBBBb.", ".bBBBGGBBBb.", ".bbbbGGbbbb.", ".GGGGGGGGGG.", ".bBBBGGBBBb.", ".bBBBGGBBBb.", ".bBBBGGBBBb.", ".bbbbbbbbbb.", "............"],
  restarting: ["............", ".....rr.....", ".....rr.....", "..rr.rr.rr..", ".rr..rr..rr.", ".rr..rr..rr.", ".rr......rr.", ".rr......rr.", "..rr....rr..", "...rrrrrr...", "....rrrr....", "............"],
  site: ["............", "...yy.......", "..yyyy......", ".yyyyyy.....", ".yYYYYy.GG..", ".yYkkYyGGGG.", ".yYkkYGGGGGG", ".......GooG.", "....y..GkkG.", "..yyyy.GkkG.", "....y.......", "............"],
  end: ["............", "..WEEEEEE...", "..WEEEEEEE..", "..WEEEEEE...", "..WEEEEE....", "..WEEEEEE...", "..WEEEEEEE..", "..W.........", "..W.........", "..W.........", ".SSS........", "............"],
  failed: ["............", ".rr......rr.", ".rrr....rrr.", "..rrr..rrr..", "...rrrrrr...", "....rrrr....", "....rrrr....", "...rrrrrr...", "..rrr..rrr..", ".rrr....rrr.", ".rr......rr.", "............"],
};
const NAME = { pulled: "Livraison", restarting: "Redémarrage", site: "Le site change", end: "En ligne" };
const NOW = { pulled: "Livrée", restarting: "Il redémarre", awake: "Le site change", up: "En ligne", failed: "Pas cette fois" };
const SAY = {
  pulled: (r) => `${r.version ? `${r.version} vient d'arriver` : "Ma nouvelle version vient d'arriver"}. Je redémarre dans quelques secondes.`,
  restarting: () => "Je m'absente le temps de redémarrer. Le Royaume garde tout en place jusqu'à mon retour.",
  awake: () => "Me revoilà ! Le site passe à la nouvelle version à son tour.",
  up: (r) => `C'est fini, tout répond${r.version ? ` en ${r.version}` : ""}. Merci de m'avoir attendu.`,
  failed: (r) => (has(r, "awake") ? "Le nouveau site n'a pas démarré, l'ancien reste. Moi, je suis bien revenu." : "La mise à jour n'est pas allée au bout. Le site reste comme avant, rien n'est perdu."),
};
const LOST = "Je n'ai plus de nouvelles de cette mise à jour. Le Royaume reprend sans l'attendre.";
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const took = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`);

let el = null, folded = null, openedAt = 0, shown = null;
function build() {
  const url = (rows) => `url(${sprite(rows)})`;
  addRules(`:root{${Object.entries(ICONS).map(([k, rows]) => `--upd-${k}:${url(rows)}`).join(";")};--upd-f-pulled:url(${face("r", "r")});--upd-f-restarting:url(${face("n", "n")});--upd-f-awake:url(${face("h", "G")});--upd-f-up:url(${face("E", "E")});--upd-f-failed:url(${face("o", "o")})}`);
  el = document.createElement("button"); el.type = "button"; el.id = "upd"; el.className = "hud";
  // (never focused by a click: the space bar would fold it while you jump)
  el.onmousedown = (e) => e.preventDefault(); el.onclick = () => { folded = !el.classList.contains("small"); draw(); };
  document.body.append(el);
}
function draw() {
  const { run, now, lost, mine } = shown, id = last(run), small = folded ?? now - openedAt > FOLD_MS, st = stages(run, now), total = clock(lasted(run, now)), bad = lost || id === "failed";
  el.classList.toggle("small", small); el.classList.toggle("bad", bad); el.classList.toggle("good", id === "up"); el.setAttribute("aria-expanded", String(!small)); el.dataset.step = id;
  const title = run.version ?? "Nouvelle version";
  if (small) { update(el, html`<i class="face"></i><b>${title}</b><span class="dots">${st.map((s) => html`<i class="${s.state}"></i>`)}</span><span class="what">${lost ? "Plus de nouvelles" : NOW[id]}</span><time>${total}</time>`); return; }
  const icon = (s) => (s.state === "failed" ? "failed" : s.id);
  update(el, html`<span class="top"><i class="face"></i><span class="ti"><small>${mine ? "Mise à jour rejouée, pour toi seul" : "ARCHIVE-9 se met à jour"}</small><b>${title}</b></span><time>${total}</time></span>
<span class="road">${st.map((s) => html`<span class="${s.state}"><i class="ic" data-css="--ic:var(--upd-${icon(s)})"></i><b>${s.id === "end" && s.state === "failed" ? "Échec" : NAME[s.id]}</b><em>${s.seconds === null ? (s.id === "pulled" ? "reçue" : s.state === "todo" ? "à venir" : s.state === "failed" ? "arrêté" : "fait") : s.state === "now" ? `depuis ${took(s.seconds)}` : took(s.seconds)}</em></span>`)}</span>
<span class="say">${lost ? LOST : SAY[id](run)}</span>`);
}
// run: where it stands; fresh: a new stage began, the panel opens again
export function showPanel(run, now, { fresh = false, lost = false, mine = false } = {}) {
  if (!el) build();
  if (fresh || !el.classList.contains("on")) { openedAt = now; folded = null; } shown = { run, now, lost, mine };
  el.classList.add("on"); if (over(run) || lost) openedAt = now; draw();
}
export function hidePanel() { el?.classList.remove("on"); }
