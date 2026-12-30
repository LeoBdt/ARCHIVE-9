import { S } from "../engine/three-setup.js";

/* What moves in the interface: a window that opens, the notebook and the purse when they gain something. Only transform and opacity, 80 to 180 ms, in steps. */
const steps = (n) => `steps(${n}, end)`;
const pop = (el, from = "translateY(-8px)") => el?.animate?.([{ transform: from, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 140, easing: steps(4) });
const bump = (el) => el?.animate?.([{ transform: "none" }, { transform: "translateY(-4px)" }, { transform: "translateY(2px)" }, { transform: "none" }], { duration: 180, easing: steps(6) });
const $ = (q) => document.querySelector(q);
function watch() {
  // the panel is written again twice a second: it only slides in when another « poste » opens
  let st = null, on = false; const panel = $("#panel"), track = $("#track");
  new MutationObserver(() => { const s = S?.st; if (s && s !== st) pop(panel, "translateX(12px)"); st = s; }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => { const s = S?.st; if (s && s !== st) pop(panel, "translateX(12px)"); st = s; }).observe(panel, { childList: true });
  new MutationObserver(() => { const o = track.classList.contains("on"); if (o && !on) pop(track, "translateX(12px)"); on = o; }).observe(track, { attributes: true, attributeFilter: ["class"] });
  for (const [q, inner] of [["#opts", "#opts"], ["#map", "#map .in"], ["#book", "#book .in"], ["#veil", "#veil .card"], ["#emow", "#emow .in"]]) {
    const el = $(q); if (!el) continue; let was = getComputedStyle(el).display !== "none";
    new MutationObserver(() => { const now = getComputedStyle(el).display !== "none"; if (now && !was) pop($(inner)); was = now; }).observe(el, { attributes: true, attributeFilter: ["style", "class"] });
  }
  // what the notebook and the purse hold: up when it grows
  const kept = new Map(), num = (b) => +(b.dataset.v ?? "").replace(/\/.*/, "").replace(/\D/g, "") || 0;
  new MutationObserver((l) => { for (const { target: b } of l) if (b.id === "bbook" || b.id === "broy") { const n = num(b), p = kept.get(b); kept.set(b, n); if (p && n > p) { bump(b.querySelector(".ic,.coin")); b.classList.remove("gain"); requestAnimationFrame(() => b.classList.add("gain")); setTimeout(() => b.classList.remove("gain"), 1400); } } }).observe($(".hud.tr"), { subtree: true, attributes: true, attributeFilter: ["data-v"] });
}
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", watch);
  else watch();
}
