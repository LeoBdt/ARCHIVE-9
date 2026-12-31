import "../../style-full-screen.css";
import { $ } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { html, put } from "../../ui/html.ts";
import { snd } from "../sound/sound.js";
import { init as holdMouse } from "./pointer-lock.js";

/* ---------- the mouse held as in ui/pointer-lock.js, and the full screen offered (a trial: trial/trials/souris.ts) ----------
   The browser says how to get the mouse back each time the game takes it. The offer comes with the first of these messages, once;
   its button stays in the top bar. */
const KEY = "a9-full-screen"; // the answer, kept in this browser
const ICON = ["WWWW....WWWW", "W..........W", "W..........W", "W..........W", "............", "............", "............", "............", "W..........W", "W..........W", "W..........W", "WWWW....WWWW"];
const icon = () => { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = 12; g.fillStyle = "#e9e9ee"; ICON.forEach((r, y) => [...r].forEach((k, x) => k === "W" && g.fillRect(x, y, 1, 1))); return c.toDataURL(); };
const can = () => !!document.documentElement.requestFullscreen && document.fullscreenEnabled;
const answered = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };
const keep = (v) => { try { localStorage.setItem(KEY, v); } catch { /* asked again at the next visit */ } };

export function init() {
  holdMouse(); if (!can()) return;
  const b = document.createElement("button"), offer = document.createElement("div"); b.id = "bfull"; offer.id = "fulloffer"; offer.hidden = true;
  const say = () => { const on = !!document.fullscreenElement; b.dataset.l = on ? "Quitter le plein écran" : "Plein écran"; b.setAttribute("aria-label", b.dataset.l); if (on) offer.hidden = true; };
  const toggle = () => { snd("metalClick", null, 0.5); (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" })).catch(() => { /* the browser refuses: nothing changes */ }); };
  put(b, html`<img src="${icon()}" alt="">`); b.onclick = toggle; $("#bopt").after(b); say();
  put(offer, html`<b>Jouer en plein écran\u00a0?</b><p>Le message du navigateur sur la souris y gêne moins.</p><div><button type="button" class="go">Plein écran</button><button type="button" class="no">Non merci</button></div>`);
  document.body.append(offer);
  offer.querySelector(".go").onclick = () => { keep("yes"); offer.hidden = true; toggle(); };
  offer.querySelector(".no").onclick = () => { keep("no"); offer.hidden = true; };
  document.addEventListener("fullscreenchange", say);
  document.addEventListener("pointerlockchange", () => { if (document.pointerLockElement && !document.fullscreenElement && !answered() && !S.intro) offer.hidden = false; });
}
