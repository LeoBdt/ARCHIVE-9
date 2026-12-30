import { html, put } from "../../../ui/html.ts";
import { LOAD2 } from "./switch.js";
import { STEPS, layout } from "./layout.js";
import { SPEAKER, askSpeaker } from "./speaker.js";

/* ---------- the loading screen of ?chargement=2: the page's side ----------
   The texts stay in the page (real text, a real button), over a canvas drawn by a worker. Same words, same steps, same times as the first screen. */
const NAMES = { engine: "Le moteur 3D", land: "Le terrain et les montagnes", castle: "Le château et les salons", around: "Les alentours", image: "La première image", sounds: "Les sons" };
const $ = (s) => document.querySelector(s), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let chimes = null, going = false; // its sounds, once their file is there
let send = () => { /* nothing drawn yet */ }, L, started = false, leaving = false, gone = false;

function place() {
  L = layout(innerWidth, innerHeight, devicePixelRatio || 1); const el = $("#load"), px = (n) => `${n * L.u}px`;
  const vars = { u: px(1), fs: `${L.fs}px`, px: `${L.silk}px`, bpx: `${L.button}px`, lh: `${L.line}px`, cw: px(L.W), ch: px(L.H), hy: px(L.head.y), hx: px(L.head.x), hw: px(L.head.w), vy: px(L.v.y), vh: px(L.v.h), vw: px(L.v.w), mx: px(L.m.x), my: px(L.m.y), mw: px(L.m.w), mh: px(L.m.h), sx: px(L.slot.x), sy: px(L.slot.y), sw: px(L.slot.w) };
  for (const k in vars) el.style.setProperty(`--${k}`, vars[k]);
}
function open() {
  const el = $("#load"), dev = import.meta.env.DEV ? new URL(document.URL).searchParams : null, full = dev?.get("vue") === "plein"; el.classList.add("l2"); if (still) el.classList.add("still"); if (full) el.classList.add("full"); place();
  put(el, html`<i class="slit"></i><canvas aria-hidden="true"></canvas><h1>ARCHIVE-9 · LE JEU</h1>
    <div class="mouth"><div class="bar"></div><p class="nw"><b>${NAMES.engine}</b><span>1 sur ${STEPS.length}</span></p><button id="enter" hidden>Entrer dans le Royaume</button><p class="bad" role="alert" hidden><b></b><button>Recharger</button></p></div>
    <div class="paper"><ol>${STEPS.map((s) => html`<li data-s="${s}" class="${s === "engine" ? "now" : ""}"><b>${NAMES[s]}</b><span></span></li>`)}</ol></div>`);
  const canvas = el.querySelector("canvas"), first = { k: "start", L, date: Date.now(), sky: dev?.get("ciel") ?? null, still, full };
  const said = (m) => { if (m === "gone") end(); };
  if (canvas.transferControlToOffscreen && typeof Worker !== "undefined") {
    const w = new Worker(new URL("./worker.js", import.meta.url), { type: "module" }), off = canvas.transferControlToOffscreen();
    w.onmessage = (e) => said(e.data); w.onerror = () => { started = false; if (leaving) end(); }; send = (m) => w.postMessage(m); w.postMessage({ ...first, canvas: off }, [off]); started = true;
  } else void import("./show.js").then(({ Show }) => { // no thread to draw on: the page draws, and stops while it builds
    const show = new Show(canvas, first); let live = false; const run = (now) => { live = false; if (show.frame(now)) return said("gone"); if (!still || show.left !== null) ask(); }, ask = () => { if (!live) { live = true; requestAnimationFrame(run); } };
    send = (m) => { show.tell(m); ask(); }; started = true; for (const s of STEPS) if (LOAD2.v[s]) send({ k: "at", step: s, v: LOAD2.v[s] }); ask();
  });
  addEventListener("resize", () => { if (gone || leaving) return; place(); send({ k: "size", L }); });
  addEventListener("pointermove", (e) => { if (!gone && !still) send({ k: "look", x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 }); }, { passive: true });
  // heard here, before the game's own gate on keys and clicks (GATEKEEP), which lets nothing through while it loads
  addEventListener("click", (e) => { if (e.target instanceof Element && e.target.closest("#load .bad button")) location.reload(); }, { capture: true });
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, (e) => { if (leaving && !gone && !e.repeat && performance.now() - leaving > 120) send({ k: "skip" }); }, { capture: true });
}
// the sounds come in a file of their own, so nothing waits for them
function listen() {
  void import("./sound.js").then(({ Chimes }) => {
    chimes = new Chimes(still); for (const s of STEPS) if (LOAD2.v[s]) chimes.at(s, LOAD2.v[s]);
    // every kind of press a browser may count as one, seen before the game's gate stops it
    for (const type of ["pointerdown", "pointerup", "touchend", "keydown", "click"]) addEventListener(type, (e) => { if (!gone && chimes.wake(leaving || onButton(e))) send({ k: "heard" }); }, { capture: true, passive: true });
  });
}
const onButton = (e) => e.target instanceof Element && !!e.target.closest("#enter");
// what stops the game from starting is said here: the page used to stay on its bar for ever
function fail() {
  const drawn = document.createElement("canvas").getContext("webgl2");
  const el = $("#load"), box = el.querySelector(".bad"); if (!box.hidden) return; el.classList.add("failed"); box.hidden = false; el.querySelector(".nw").hidden = true;
  box.querySelector("b").textContent = drawn ? "Le jeu n'a pas démarré" : "La 3D est coupée dans ce navigateur"; send({ k: "fail" }); chimes?.fail();
}
function end() { gone = true; $("#load").style.display = "none"; }

if (LOAD2.on) {
  LOAD2.v = {}; const sounds = { n: 0, of: 1, lost: 0 };
  LOAD2.at = (step, v) => { LOAD2.v[step] = v; send({ k: "at", step, v }); chimes?.at(step, v); };
  LOAD2.set = (id, state, text) => {
    if (id === "sounds") { const m = /^(\d+) sur (\d+)$/.exec(text ?? ""); if (m) { sounds.of = +m[2]; sounds.n = +m[1] - sounds.lost; } else if (state === "done") { sounds.n = sounds.of - sounds.lost; const li = $('#load li[data-s="sounds"] span'); if (sounds.lost) li.textContent = `${sounds.n} sur ${sounds.of} · ${text.split(" · ")[1] ?? ""}`; } send({ k: "snd", ...sounds }); if (state === "done") { LOAD2.v.sounds = 1; chimes?.at("sounds", 1); } }
    else if (state === "done") LOAD2.at(id, 1);
    // everything has run, the server has not answered yet: its own word for it (notice.ts)
    const nw = $("#load .nw"); if (!LOAD2.open && ![...document.querySelectorAll("#load li")].some((li) => li.className !== "done")) { nw.style.display = ""; put(nw, html`<b>Connexion…</b>`); }
  };
  LOAD2.fail = fail; LOAD2.lost = () => { sounds.lost++; };
  LOAD2.ready = () => { LOAD2.open = true; $("#load").classList.add("ready"); $("#load .nw").hidden = true; send({ k: "ready" }); chimes?.ready(); };
  // a click on the button, or Enter and Space when it has the focus (the browser makes a click of them). Nowhere else, no other key
  LOAD2.enters = (e) => e.type === "click" && onButton(e);
  LOAD2.lets = (e) => e.type === "click" && e.target instanceof Element && !!e.target.closest("#notice button"); // a notice over the screen keeps its own button
  // the press: the texts go, one picture is let through, then the world starts under the way in
  LOAD2.leave = (go) => {
    if (going) return false; if (leaving) return true; chimes?.enter(); if (!started || still) { going = true; leaving = performance.now(); $("#load").classList.add("off"); setTimeout(end, still ? 300 : 0); return false; }
    leaving = performance.now(); $("#load").classList.add("leaving"); send({ k: "leave" }); let once = false; const on = () => { if (once) return; once = going = true; go(); }; requestAnimationFrame(() => setTimeout(on, 0)); setTimeout(on, 60);
    setTimeout(() => { if (!gone) end(); }, 3000); // a drawing that stopped never keeps the world covered
    return true;
  };
  // only if it is let through: the short rest before the land waits for the loudspeaker, or the first steps would play to nobody
  LOAD2.rest = () => SPEAKER.allowed && Promise.race([SPEAKER.there.then(() => chimes?.again()), new Promise((r) => setTimeout(r, 150))]);
  open(); listen(); askSpeaker();
}
