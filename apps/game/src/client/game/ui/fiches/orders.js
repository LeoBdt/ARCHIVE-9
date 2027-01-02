import { fr } from "../../engine/boot.js";
import { TOOLS } from "../../data/server-data.js";
import { Vox, add, dispose, simT } from "../../engine/three-setup.js";
import { keep } from "../../world/castle.js";
import { hot } from "../../world/buildings.js";
import { critters } from "../../world/surroundings.js";
import { PIXFONT, paintedPlane } from "../../world/square.js";
import { fiche } from "../info-sheet.js";

/* The table of orders, with its counters: behind each scroll a slate says the tool in plain words and how many times it was used today.
   The six are those it used most in 30 days (toolsToday, packages/db), the count is today's: a zero is a real zero. */
const NAMES = {
  addReaction: "réactions", askUnit: "questions à l'équipe", callColleague: "collègues appelés", callMeeting: "réunions", callUnit: "missions à l'équipe", correctMyFact: "fragments corrigés",
  createChannel: "salons créés", createPoll: "sondages", createSkill: "skills créées", createThread: "fils ouverts", deleteSkill: "skills retirées", fileMyFact: "fragments rangés", findMember: "membres cherchés",
  forgetMyFacts: "fragments oubliés", forgetMyPreference: "préférences retirées", howIWork: "notices relues", listSkills: "skills consultées", makeFile: "fichiers créés", myCode: "code relu", myFacts: "fragments listés",
  myHealth: "bilans de santé", myPreferences: "préférences lues", myStats: "chiffres lus", myTeam: "équipe consultée", noteFeedback: "retours notés", noteForCreator: "notes au créateur", pinMessage: "messages épinglés",
  queryMyDatabase: "requêtes à la base", readChannel: "salons relus", readDossier: "dossiers lus", readFragment: "fragments lus", readPage: "pages lues", remember: "souvenirs notés", renameChannel: "salons renommés",
  renameMember: "membres renommés", searchArchives: "archives fouillées", searchWeb: "recherches web", setMyPreference: "préférences notées", setReminder: "rappels", setRole: "rôles donnés", takeOrder: "ordres reçus", whyDidI: "décisions relues",
};
const COLOURS = ["#4a90c8", "#3da673", "#d09a2a", "#9a7ac0", "#ff4757", "#5c90a8"]; // the scrolls' own, lighter: they are read on slate
const nameOf = (tool) => NAMES[tool] ?? tool;
const X = 9.12, Y = 1.04, W = 1.14, H = 1.0, zOf = (i) => -27.65 + i * 1.32;

function slate(i) {
  const p = paintedPlane(Math.round(W * 64), Math.round(H * 64), W, H), { g, cvs } = p;
  p.m.position.set(X - 0.01, Y + 0.08 + H / 2, zOf(i)); p.m.rotation.y = -Math.PI / 2; p.m.raycast = () => { /* the pointer goes through */ };
  p.show = (n, name) => {
    g.fillStyle = "#1c1c24"; g.fillRect(0, 0, cvs.width, cvs.height); g.fillStyle = COLOURS[i]; g.fillRect(0, 0, cvs.width, 4); g.textAlign = "center"; g.textBaseline = "middle";
    const text = (t, y, px, colour) => { g.fillStyle = colour; g.font = PIXFONT(px, true); const w = g.measureText(t).width; g.save(); g.translate(cvs.width / 2, y); g.scale(Math.min(1, (cvs.width - 6) / w), 1); g.fillText(t, 0, 0); g.restore(); };
    text(fr(n), 24, 32, n ? "#ffffff" : "#c9c9d4"); const words = name.toUpperCase().split(" "), two = words.length > 1 ? [words[0], words.slice(1).join(" ")] : words;
    two.forEach((t, k) => text(t, (two.length > 1 ? 46 : 50) + k * 10, 8, "#f5d76e")); p.tex.needsUpdate = true;
  };
  return p;
}

export function startOrders() {
  const st = keep.orders, slates = [], title = paintedPlane(320, 40, 5, 0.625); let frames = null, key = "", at = -9;
  title.m.position.set(9.72, 3.75, -24.2); title.m.rotation.y = -Math.PI / 2; title.m.raycast = () => { /* the pointer goes through */ }; add(title.m);
  const head = () => { const { g } = title; g.fillStyle = "#3a2a18"; g.fillRect(0, 0, 320, 40); g.fillStyle = "#f3f0e7"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = PIXFONT(24, true); const w = g.measureText("OUTILS DU JOUR").width; g.save(); g.translate(160, 20); g.scale(Math.min(1, 304 / w), 1); g.fillText("OUTILS DU JOUR", 0, 0); g.restore(); title.tex.needsUpdate = true; };
  head();
  const board = new Vox(); board.box(9.74, 3.38, -26.78, 0.14, 0.74, 5.16, "#6b4527"); add(board.build());
  hot(st, 9.6, 3.4, -26.7, 0.2, 0.7, 5, { quiet: true, tip: () => fiche("Outils du jour", "Combien de fois chaque outil a servi depuis minuit") });
  const draw = () => {
    const now = TOOLS.map(([t, n]) => t + n).join(); if (now === key) return; key = now;
    if (slates.length < TOOLS.length) {
      dispose(frames); const v = new Vox();
      TOOLS.forEach((_, i) => { const z = zOf(i); v.box(X, Y, z - W / 2 - 0.05, 0.1, H + 0.14, W + 0.1, "#4a2f18").box(X - 0.12, Y, z - 0.3, 0.3, 0.07, 0.6, "#6b4527"); slates[i] ??= (() => { const s = slate(i); add(s.m); return s; })(); });
      frames = add(v.build());
    }
    TOOLS.forEach(([t, n], i) => slates[i].show(n, nameOf(t)));
    // the scroll and its slate answer together
    st.hots.filter((m) => !m.userData.hot.item.quiet).forEach((m) => { const i = Math.round((m.position.z + 27.65) / 1.32), item = m.userData.hot.item; m.scale.set(1.4, 1.35, 1.24); m.position.set(8.6, 1.6, zOf(i)); item.quiet = true; item.tip = () => fiche(nameOf(TOOLS[i][0]), ["fois aujourd'hui", fr(TOOLS[i][1])]); });
  };
  document.fonts?.load?.(PIXFONT(32, true)).then(() => { key = ""; head(); }, () => { /* the fallback font stays */ });
  Object.defineProperty(st, "line", { get: () => (TOOLS.length ? `Les ${TOOLS.length} outils qu'ARCHIVE-9 a le plus utilisés en 30 jours, et combien de fois aujourd'hui.` : "ARCHIVE-9 n'a utilisé aucun outil depuis 30 jours.") });
  st.chart = () => TOOLS.map(([t, n], i) => [nameOf(t), n, COLOURS[i]]);
  critters.push({ tick: () => { if (simT - at < 0.5 && simT >= at) return; at = simT; draw(); } });
  draw();
}
