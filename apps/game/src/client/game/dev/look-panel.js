import { addRules, html, put } from "../../ui/html.ts";
import { R } from "../engine/three-setup.js";
import { install, measures } from "../look/index.js";
import { FAMILIES, ST, U, setFamilies, setTier } from "../look/state.js";
import { LOOK } from "../look/hook.js";

/* ---------- the look under trial (?beau=1 or complet, leger, avant), and its panel ----------
   Before, light, full, and each family by itself. F8 shows the game as it was, F8 again comes back. __look: the same by hand, for the tools. */
export function start(tier) { install(tier); initPanel(); requestAnimationFrame(panelFrame); globalThis.__look = { ST, U, setFamilies, setTier, measures, draw: (dt) => LOOK.draw(dt) }; }
let el, back = "complet", t0 = 0, n = 0, ms = 0, open = !/[?&](ui|chargement|accueil|arrivee)=/.test(location.search); // folded beside another trial: it would lie over it
const TIER = [["avant", "Avant"], ["leger", "Léger"], ["complet", "Complet"]];
function drawPanel() {
  put(el, html`<div class="lkh"><b>Le jeu en beau</b><button data-fold="1">${open ? "Réduire" : "Ouvrir"}</button></div><div class="lkt">${TIER.map(([id, l]) => html`<button data-tier="${id}" aria-pressed="${String(ST.tier === id)}">${l}</button>`)}</div>
    ${open ? html`<div class="lkf">${FAMILIES.map((f) => html`<button data-fam="${f.id}" aria-pressed="${String(ST.on[f.id])}">${f.name}</button>`)}</div><p><kbd>F8</kbd> avant / après</p>` : ""}<p class="lkm">${ms ? `${ms.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ms par image, ${R.info.render.calls} dessins` : ""}</p>`);
}
function panelFrame() { requestAnimationFrame(panelFrame); const now = performance.now(); n++; if (now - t0 < 1000) return; ms = (now - t0) / n; t0 = now; n = 0; const m = el.querySelector(".lkm"); if (m) m.textContent = `${ms.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} ms par image, ${R.info.render.calls} dessins`; }
function initPanel() {
  addRules("#look{left:14px;bottom:14px;z-index:4;width:236px;padding:9px 11px;font-size:11px;line-height:1.35}#look .lkh{display:flex;justify-content:space-between;align-items:center}#look .lkh b{color:#ff4757;font-weight:700}#look button{background:none;border:0;padding:3px 5px;cursor:pointer;text-align:left}#look button:hover{color:#ff4757}#look .lkt{display:flex;gap:4px;margin:6px 0}#look .lkt button{flex:1;text-align:center;border:1px solid #e9e9ee}#look .lkt button[aria-pressed=true]{background:#e9e9ee;color:#0a0a0d}#look .lkf{display:grid;gap:1px}#look .lkf button::before{content:'';display:inline-block;width:8px;height:8px;margin-right:7px;border:1px solid #e9e9ee}#look .lkf button[aria-pressed=true]::before{background:#ff4757;border-color:#ff4757}#look p{margin:6px 0 0}#look kbd{font:inherit;background:#e9e9ee;color:#0a0a0d;padding:0 4px}");
  el = document.createElement("aside"); el.id = "look"; el.className = "hud win"; document.body.append(el); drawPanel();
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.fold) open = !open; else if (b.dataset.tier) { if (b.dataset.tier !== "avant") back = b.dataset.tier; setTier(b.dataset.tier); } else { ST.tier = "main"; setFamilies({ [b.dataset.fam]: !ST.on[b.dataset.fam] }); } b.blur(); drawPanel(); });
  addEventListener("keydown", (e) => { if (e.key !== "F8" || e.repeat) return; e.preventDefault(); if (ST.tier === "avant") setTier(back); else { if (ST.tier === "leger" || ST.tier === "complet") back = ST.tier; setTier("avant"); } drawPanel(); });
}
