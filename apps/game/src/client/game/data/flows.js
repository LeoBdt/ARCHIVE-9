import { SEW } from "../world/sewers-hook.js";
import { REDUCED, T, V, fr, short, usd } from "../engine/boot.js";
import { BOTS, DEC, DRAWERS, DRAWER_KEYS, FILES, HEALTH, MOODS, NAMES, OTHER_TASKS, OUT, PASS_CALLS, SEEN, SERVER, SKILLS, SKILL_IDS, SKILL_NAMES, STATUS, STEPS, TASKS, TIDY, TOOLS, TOOLS_SHOWN, WELL } from "./server-data.js";
import { HIT, MAT, S, UNIT, Vox, add, mesh, scene, simT } from "../engine/three-setup.js";
import { feed, label, note, tmp } from "../engine/labels.js";
import { SFX, snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { figThing } from "../actors/figures.js";
import { buildings, msgs } from "../world/buildings.js";
import { A9, OUT_ST, SLOTS_W, archives, atelier, bookAt, drawBin, drawCol, drawShelf, keep, pass, printery, set_PASS_EVERY, slotOf, spells, treasury, tri, waiting } from "../world/castle.js";
import { chainCall, chainLanded, routeLabel } from "../world/engine-room.js";
import { drawHeap } from "../world/surroundings.js";
import { grave } from "../world/graveyard.js";
import { UPDATE } from "../world/deployment-hook.js";
import { joinVoice, voiceNow } from "../world/square.js";
import { settleAll, walkOn } from "../actors/gait.js";
import { after, movers, person, said, stride, villagers } from "../actors/people.js";
import { depart, settle, wrote } from "../actors/villagers.js";
import { setCap } from "../camera/views.js";
import { MSG_OF, handTo, talkAnswer, talkNew } from "./replies.js";
import { ROAD, landed, pileOf, rackSpot } from "./piles.js";
import { parisHour } from "./snapshot.js";
import { hutFor } from "./huts.js";
import { count, houseOf, meet, nameOf, rereadWaiting, rereadWorld, roomName } from "./live.js";
import { kBead, kBond, kDrawBonds, kMoveOf } from "../world/keep-rooms.js";
import { bookLook, drawBooks } from "../world/waiting-room-spell-tower.js";
import { carriedBook } from "../world/skill-books.js";
import { mkBird } from "../world/built-details.js";
import { html } from "../../ui/html.ts";

/* ---------- moving things: letters, tickets, scrolls, coins ---------- */
export const flapWings = (b, a) => { b.userData.wings[0].rotation.z = -a; b.userData.wings[1].rotation.z = a; };
let GEO;
export function thing(kind, at, info) {
  const g = kind === "pigeon" ? mkBird() : (figThing(kind)) || GEO[kind].build(false); g.position.copy(at);
  const hit = new T.Mesh(new T.BoxGeometry(1.6, 1.2, 1.6), HIT); hit.userData.thing = g; g.add(hit);
  g.userData = { ...g.userData, kind, ...info, hit }; add(g); return g;
}
/* ---------- what you can follow: one definition per flow, one trace per thing ---------- */
// Each flow: its name, colour and pictogram (panel and halo), where the real game reads it (src), and its steps in order.
// A step: [id, label, place, unit, branch]. place: where it happens (null: the trace's own `where`); unit: the ARCHIVE-n at work;
// branch: the step only exists on that outcome (shown as a possibility until the outcome is known).
export let FLOWS;
export const hms = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" });
// a trace: what the follow panel reads. t: when each step began, r: what came out of it (text, or a function when it keeps changing)
export function trace(o, flow, title, facts = [], where = null) { const tr = { flow, def: FLOWS[flow], title, facts, where, t: {}, r: {}, cur: null, branch: null, end: null, made: [] }; o.userData.tr = tr; return tr; }
export function stage(tr, id, result) { tr.cur = id; tr.t[id] ??= hms(); if (result !== undefined) tr.r[id] = result; }
const res = (tr, id, result) => (tr.r[id] = result);
// something this flow produced, offered in the panel: another thing to follow, or a « poste » to look at
export const made = (tr, label, what) => tr.made.push({ label, ...what });
// when the next pass starts, on the wall clock (bot_state.jobs: the pass runs at fixed hours)
const passClock = () => (pass.step ? "en cours" : "à " + new Date(Date.now() + Math.max(0, pass.next - simT) * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" }));
// along a smooth curve through the waypoints (doors, lanes), never straight through walls
export function walk(o, pts, speed, done, hop = !o.userData.limbs && !o.userData.spin && !o.userData.unit) {
  const all = [o.position.clone(), ...pts].filter((q, i, a) => i === 0 || q.distanceTo(a[i - 1]) > 0.05);
  if (all.length < 2) { after(0, () => done?.()); return; }
  const curve = new T.CatmullRomCurve3(all, false, "centripetal");
  movers.add({ o, curve, len: curve.getLength(), s: 0, speed, done, hop, wob: Math.random() * 6 });
}
// a short throw: a curved arc, a bit to the side
export function fly(o, to, dur, h, done) {
  const from = o.position.clone(), mid = from.clone().lerp(to, 0.5); mid.y = Math.max(from.y, to.y) + h;
  mid.add(V(-(to.z - from.z), 0, to.x - from.x).multiplyScalar((Math.random() - 0.5) * 0.5));
  movers.add({ o, bez: [from, mid, to], t: 0, dur, done });
}
export function gone(o, final) { const tr = o.userData.tr; if (tr && final) tr.end = final; if (S.follow === o) setCap(final ?? o.userData.cap?.() ?? ""); o.traverse((m) => m.geometry !== UNIT && m.geometry?.dispose()); o.removeFromParent(); }
export function stepMovers(dt) {
  settleAll(dt);
  for (const m of movers) {
    const o = m.o;
    if (m.curve) {
      if (o.userData.villager) { walkOn(m, dt); continue; }
      m.s = Math.min(m.len, m.s + m.speed * dt); const u = m.s / m.len;
      m.curve.getPointAt(u, o.position); m.curve.getTangentAt(u, tmp);
      if (tmp.x || tmp.z) o.rotation.y = Math.atan2(tmp.x, tmp.z);
      if (m.hop && !REDUCED) { o.position.y += Math.abs(Math.sin(simT * 9 + m.wob)) * 0.3; o.rotation.z = Math.sin(simT * 6 + m.wob) * 0.3; }
      if (o.userData.limbs) stride(o, simT * m.speed * 1.4 + m.wob, 1);
      if (o.userData.spin) o.rotation.y = simT * 8;
      if (m.s >= m.len) { movers.delete(m); stride(o, 0, 0); o.rotation.z = 0; m.done?.(); }
    } else {
      m.t += dt; const k = Math.min(1, m.t / m.dur), [a, b, c] = m.bez, q = 1 - k;
      o.position.set(q * q * a.x + 2 * q * k * b.x + k * k * c.x, q * q * a.y + 2 * q * k * b.y + k * k * c.y, q * q * a.z + 2 * q * k * b.z + k * k * c.z);
      if (o.userData.spin) o.rotation.y = simT * 8;
      if (o.userData.kind === "pigeon") { o.lookAt(c); flapWings(o, Math.sin(simT * 18) * 0.9); }
      if (k >= 1) { movers.delete(m); m.done?.(); }
    }
  }
}
// sparks: a few glowing cubes that burst and fall (a fragment shelved, a stamp, a coin)
export const sparks = new Set(), SPARK = {};
export function burst(p, color, n = 7, sp = 2.2) {
  if (REDUCED) return; const mat = (SPARK[color] ??= new T.MeshBasicMaterial({ color }));
  for (let i = 0; i < n; i++) { const m = new T.Mesh(UNIT, mat); m.scale.setScalar(0.12); m.position.copy(p); m.userData.v = V((Math.random() - 0.5) * sp, 1 + Math.random() * sp, (Math.random() - 0.5) * sp); m.userData.life = 0.6 + Math.random() * 0.4; add(m); sparks.add(m); }
}
export const Y = 0.8, P = (x, z, y = Y) => V(x, y, z);
// from a salon door to the drawbridge, then right to the Tri; and the ways out
export const toTri = (b) => [b.door.clone().setY(Y), b.road.clone().setY(Y), P(0, b.road.z), P(0, 58), P(0, 44), P(8, 32), P(18, 28), P(26, 28), P(30, 28), tri.desk.clone()];
const TRI_OUT = () => [P(30, 28), P(25, 28), P(16, 26)];
const TO_KEEP = () => [P(5, 16), P(4.6, 10), P(1, 2), P(0, -10), P(0, -14), P(0, -25)];
const KEEP_OUT = () => [P(0, -20), P(0, -14), P(0, -9), P(4, -2)];
const fromKeep = (b) => [...KEEP_OUT(), P(4.6, 12), P(1, 30), P(0, 44), P(0, 58), P(0, b.road.z), b.road.clone().setY(Y), b.door.clone().setY(Y)];
export const nm = (b) => b.c?.name ?? `un ${b.bare}`;
export const salons = () => buildings.filter((b) => b.kind === "salon");
/* ---------- the flows ---------- */
// messages on their way, by their id (the bot decides while they walk), and what their letter says once it lies on its pile
export const LETTERS = new Map();
const wroteIn = (c, at, bot) => count(at, () => { c.n++; if (bot) c.hb++; else c.hp++; if (c.hours) c.hours.today[parisHour(Date.parse(at))]++; });
// someone wrote (event « message »): from their place in the salon to the Tri
export function newMessage(e) {
  // a private channel has no house, nor a DM once the three huts are taken: only its pile shows
  const who = nameOf(e.memberId) ?? e.name, b = e.room.startsWith("d") ? hutFor(e.room, who, Date.parse(e.at)) : houseOf(e.room); if (!b || e.room.startsWith("p")) return rereadWaiting();
  const priv = !who, inHut = !b.c;
  if (!inHut) wroteIn(b.c, e.at, BOTS.has(who) || e.memberId === null);
  const msg = priv ? null : talkNew(b, who, e);
  // the bots' letters only show when you ask for them
  if (!inHut && !S.bots && (BOTS.has(who) || e.memberId === null)) { wrote(b, who); rereadWaiting(); return; }
  const lead = inHut ? [] : said(b, who);
  const L = thing(priv ? "sealed" : "letter", (lead[0] ?? b.door).clone().setY(lead[0]?.y ?? Y), { b, who, id: e.id, room: e.room, at: Date.parse(e.at), stage: "en route vers le Tri" });
  L.userData.tip = () => priv ? fiche("Lettre scellée", "Message privé") : fiche(`Lettre de ${who}`, nm(b));
  L.userData.cap = () => html`${priv ? html`Lettre scellée, <span class=k>message privé</span>` : html`Lettre de <span class=k>${who}</span> dans ${nm(b)}`} : ${L.userData.stage}`;
  stage(trace(L, "message", priv ? "Lettre scellée" : `Lettre de ${who}`, priv ? [["Salon", nm(b)]] : [["Auteur", who], ["Salon", nm(b)]], nm(b)), "sent", "en route vers le Tri");
  if (msg) { msg.o = L; L.userData.msg = msg; } // its links: what it answers, what will answer it (data/replies.js)
  LETTERS.set(e.id, L); ROAD.set(e.id, { room: e.room, at: L.userData.at });
  walk(L, [...lead, ...toTri(b)], 12, () => decide(L));
}
const TO_WAIT = () => [P(28, 0), P(30.5, 0)];
// the bot decided (event « decision »): under the stamp once the letter is there
function decided(e) {
  if (e.room.startsWith("d")) hutFor(e.room, nameOf(e.memberId) ?? houseOf(e.room).who, Date.parse(e.at));
  const L = LETTERS.get(e.message), m = MSG_OF.get(e.message); if (m) m.dec = e.outcome;
  // written before you came, or its letter isn't shown: only the numbers
  if (!L) { decisionCounts(e); if (e.reply?.id && m) talkAnswer(m, null, e.reply.id); return; }
  L.userData.decision = e;
  // it takes a room's messages in order: those before this one that it said nothing of were read with it
  for (const [id, o] of LETTERS) { if (o === L) break; if (o.userData.room === e.room && !o.userData.decision) { o.userData.unsaid = true; if (o.userData.tray != null) decide(o); LETTERS.delete(id); } }
  if (L.userData.tray != null) decide(L);
}
// its answer is a message of the salon too, that no event « message » tells
function decisionCounts(e) { count(e.at, () => { DEC[e.outcome]++; if (e.outcome === "reacted" && inPublic(e.room)) used("addReaction"); }); const c = e.reply && houseOf(e.room)?.c; if (c) wroteIn(c, e.at, true); }
// a letter nobody said anything of after that long goes to wait like the others
const TRAY_S = 90;
function decide(L) {
  const tr = L.userData.tr, d = L.userData.decision;
  // one letter at a time under the stamp, and none before the bot has decided: the others wait their turn on the tray
  if (!L.userData.unsaid && (!d || simT < (tri.busy ?? 0))) {
    stage(tr, "tri", "sur la bannette, il attend son tour");
    if (L.userData.tray == null) { L.userData.tray = 1; tri.wait = (tri.wait ?? 0) + 1; L.position.set(33.65, 1.58 + Math.min(tri.wait - 1, 6) * 0.13, 29.95); L.rotation.set(0, 0, 0); if (!d) after(TRAY_S, () => { if (L.userData.tray != null && !L.userData.decision) { L.userData.unsaid = true; decide(L); } }); }
    if (d) after(tri.busy - simT + 0.02, () => { if (L.userData.tray != null) decide(L); });
    return;
  }
  if (L.userData.tray != null) { L.userData.tray = null; tri.wait--; }
  LETTERS.delete(L.userData.id);
  const { b } = L.userData, out = d?.outcome, reason = d?.reason ?? null, said_ = reason ? `, « ${reason} »` : "";
  // no word of it, a breakdown, or one of his units answering: no stamp for that at the Tri
  if (!OUT[out]) { if (d) decisionCounts(d); L.position.copy(tri.desk); L.userData.stage = "en route vers la salle d'attente"; res(tr, "tri", ""); stage(tr, "wait", "en route vers la salle d'attente"); walk(L, [...TRI_OUT(), P(14, 10), P(20, 0), ...TO_WAIT()], 9, () => toWaiting(L)); return; }
  tri.busy = simT + 0.95;
  L.userData.stage = "au Tri, ARCHIVE-1 décide"; stage(tr, "tri", "sous le tampon");
  // laid flat on the counter, right under the stamp: it comes down on the letter and leaves its mark
  const thick = L.userData.kind === "sealed" ? 0.21 : 0.16;
  L.position.copy(tri.desk); L.rotation.set(0, Math.PI / 2, 0); tri.stampDn = tri.desk.y + thick + 0.01;
  after(0.15, () => { tri.stampAt = simT; A9[1].userData.busyAt = simT; after(0.12, () => { snd("chop", tri.desk, 0.8); burst(tri.desk.clone().setY(1.5), OUT[out].col, 4, 1.4); const mk = mesh(0.34, 0.02, 0.34, OUT[out].col); mk.position.set(-0.22, thick - 0.03, 0.06); L.add(mk); }); });
  after(0.8, () => {
    decisionCounts(d); drawBin(out); tri.lastOut = out; tri.outAt = simT; note("tri", `${L.userData.who ? L.userData.who + ", " + short(nm(b)) : b.bare} : ${OUT[out].label}${said_}`);
    const because = reason ? [["Raison", reason]] : [];
    L.userData.out = out; tr.branch = out; res(tr, "tri", reason ? `${OUT[out].label} : « ${reason} »` : OUT[out].label); tr.facts.push(["Décision", OUT[out].label], ...because);
    L.userData.stage = `${OUT[out].label}${said_}`;
    const ticket = thing("ticket", tri.desk.clone(), {}), who_ = L.userData.who ? [["Auteur", L.userData.who]] : [], about = [...who_, ["Salon", nm(b)], ["Décision", OUT[out].label], ...because];
    ticket.userData.tip = () => `Ticket « ${OUT[out].label} »`; stage(trace(ticket, "ticket", `Ticket « ${OUT[out].label} »`, about), "stamp"); after(0.4, () => stage(ticket.userData.tr, "bin", `pile « ${OUT[out].label} » : ${fr(DEC[out])} aujourd'hui`)); ticket.traverse((m) => m.material === MAT && (m.material = new T.MeshLambertMaterial({ color: OUT[out].col })));
    fly(ticket, tri.bins[out].p.clone().add(V(0.9, 1.8, 0.7)), 0.8, 1.2, () => { snd("bookFlip3", ticket.position, 0.5); gone(ticket, `Sur la pile « ${OUT[out].label} »`); });
    if (out === "ignored") {
      const t2 = thing("wad", tri.desk.clone(), { spin: true }); t2.userData.tip = () => "Un message ignoré, froissé";
      t2.userData.cap = () => html`Un message <span class=k>ignoré</span> : froissé, il part aux égouts`;
      const tw = trace(t2, "ignored", "Décision « ignoré », froissée", about); stage(tw, "tri", reason ? `« ${reason} »` : ""); stage(tw, "chute"); made(tr, "Suivre la décision froissée", { thing: t2 });
      walk(t2, [P(36, 31, 1), P(43.5, 33.5)], 7, () => fly(t2, V(43.5, -1.5, 33.5), 0.4, 0, () => { stage(tw, "sewer", "par le gros tuyau"); t2.position.set(...SEW.out); snd("handleSmallLeather2", t2.position, 0.5); fly(t2, SEW.land(), 1, 1, () => { gone(t2, "Tombé aux égouts"); if (!(DEC.ignored % 4)) drawHeap(); }); }));
    }
    if (out === "reacted" && b.c) { const e = label("👍", b.door.clone().setY(5), "ev", () => !S.st, 90); after(3, () => e.kill()); }
    if (out === "replied") {
      L.userData.stage = `répondu${reason ? ` (« ${reason} »)` : ""}, elle monte au donjon`;
      stage(tr, "keep", "il monte au donjon");
      walk(L, [...TRI_OUT(), ...TO_KEEP()], 10, () => fly(L, keep.mouth.clone().add(V(0, -0.6, 0.8)), 0.8, 1.2, () => {
        L.userData.stage = "ARCHIVE-9 la lit et écrit sa réponse"; keep.readAt = simT; res(tr, "keep", "ARCHIVE-9 le lit et écrit sa réponse");
        after(2, () => {
          const who = L.userData.who, to = who ?? nm(b), r = d.reply, fallback = !!r?.fallback, viaPass = r != null && r.passUsd !== null, paid = !r ? "" : viaPass ? `${usd(r.passUsd)} du forfait` : usd(r.costUsd), model = r && routeLabel(r.link);
          const A = thing("reply", keep.mouth.clone(), { b }); burst(keep.mouth, "#ff4757", 6); snd(SFX.quill, keep.mouth, 0.8);
          A.userData.tip = () => `Réponse d'ARCHIVE-9 à ${to}`;
          A.userData.cap = () => html`Réponse d'<span class=k>ARCHIVE-9</span> à ${to}${fallback ? ", par le modèle de secours" : ""} : en route vers ${nm(b)}`;
          const ta = trace(A, "reply", `Réponse à ${to}`, [...(who ? [["Pour", who]] : []), ["Salon", nm(b)], ...(r?.link ? [["Modèle", fallback ? `${model}, en secours` : model]] : []), ...(r ? [["Coût", paid]] : [])], nm(b)); stage(ta, "write"); stage(ta, "road");
          res(tr, "keep", `répondu${fallback ? " par le modèle de secours" : ""}${paid && `, ${paid}`}`);
          // a Discord reply to the letter (the panel's « Échange » links them), handed to whoever wrote it: at their place, or on the salon's table if they left
          if (L.userData.msg && r?.id) { A.userData.msg = talkAnswer(L.userData.msg, A, r.id); ROAD.set(r.id, { room: L.userData.room, at: Date.parse(d.at) }); }
          const hand = handTo(b, who);
          fly(A, P(-0.8, -27), 0.7, 0.6, () => walk(A, [...fromKeep(b), ...hand.pts], 12, () => {
            const here = hand.p?.parent && hand.p.visible; res(ta, "post", here ? `${who}, à sa place` : who && b.c ? `${who} n'y est plus : Discord le lui signale` : b.c ? "dans le salon" : nm(b)); stage(ta, "post");
            if (here) { burst(hand.p.position.clone().setY(2.1), "#ff4757", 5, 1.2); snd(SFX.paper, A.position, 0.5); }
            feed(`Répondu à ${to}${who ? ` dans ${short(nm(b))}` : ""}${fallback ? ", par le secours" : ""}`); if (A.userData.msg) landed(A.userData.msg.id); gone(A, here ? `Remise à ${who}, à sa place dans ${nm(b)}` : who && b.c ? `Posée dans ${nm(b)} sous son message : ${who} n'y est plus, Discord le lui signale` : `Posée dans ${nm(b)}`);
          }));
          L.userData.stage = "lue, elle part attendre l'analyse"; stage(tr, "wait", "en route vers la salle d'attente");
          fly(L, P(0.8, -27), 0.7, 0.6, () => walk(L, [...KEEP_OUT(), P(12, 0), ...TO_WAIT()], 9, () => toWaiting(L)));
        });
      }));
      return;
    }
    stage(tr, "wait", "en route vers la salle d'attente");
    walk(L, [...TRI_OUT(), P(14, 10), P(20, 0), ...TO_WAIT()], 9, () => toWaiting(L));
  });
}
/* --- « En attente »: one pile per conversation, not per salon ---
   A conversation is the real rule (packages/core conversations.ts groupConversations): same salon, no silence longer than 15 min. The site groups
   them (GET /api/jeu/attente) and data/piles.js lays them out. A message still on its way isn't on its pile yet.
   A pile: { id, where, b, room, hidden, msgs (oldest first, the messages of data/replies.js), n, tokens, firstAt, lastAt (ms) }.
   hidden: a private salon, only its size shows (the site: « N messages : je n'en montre que le nombre »). */
// the weight of a message for the analysis (packages/core schedule.ts messageTokens: text cut at 600 characters, plus a 70-character header, 3 a token)
export const msgTokens = (text) => Math.ceil((Math.min(text.length, 600) + 70) / 3);
// the order they are read in (oldest first), the table each one gets, and where its pile stands (on its table, or in the rack: data/piles.js)
let TABLES;
export const waitOrder = () => [...waiting.convs.values()].sort((a, b) => a.firstAt - b.firstAt);
export function atTable(i) { return waitOrder()[i] ?? null; }
export const inRack = () => waitOrder().slice(TABLES);
export const pileAt = (cv, y) => { const i = waitOrder().indexOf(cv); return i < TABLES ? SLOTS_W[Math.max(0, i)].clone().add(V(0.8, y, 0.85)) : rackSpot(i - TABLES); };
const pileTop = (cv) => pileAt(cv, 0.9 + Math.min(cv.n, 26) * 0.07);
export function toWaiting(L) {
  const { id, tr } = L.userData, cv = pileOf(L); if (cv === undefined) return; // it waits by the door for the site to say which pile (data/piles.js)
  // the analysis took it while it was on the road
  // of a DM only its author knows whether it waits
  if (!cv && !L.userData.b.c) { landed(id); return gone(L, "Posée à la salle d'attente"); }
  if (!cv) { landed(id); L.userData.stage = "déjà à l'analyse"; return gone(L, "Sa conversation est déjà à l'analyse"); }
  const key = short(cv.where), dest = pileTop(cv);
  L.userData.stage = `dans la pile de ${key}, elle attend la passe`;
  (cv.traces ??= []).push(tr);
  res(tr, "wait", () => `pile de ${key} : ${msgs(cv.n)}${tr.cur !== "wait" ? "" : pass.step ? ", la passe est en cours" : `, prochaine passe ${passClock()}`}`); made(tr, "Voir sa pile", { pile: cv });
  fly(L, dest, 0.7, 1.2, () => { landed(id); snd(SFX.paper, dest, 0.6); gone(L, `Rangée dans la pile de ${key} (${msgs(cv.n)}), elle attend la passe de l'analyse`); });
}
const PAYER = { tri: () => V(36.2, 2.6, 28), keep: () => V(0, 9.4, -36.3), atelier: () => A9[2].position.clone().setY(2.8), printery: () => V(39.5, 2.8, -19.2) };
// the bot called a model (event « call »): the pass gives a token, OpenRouter or Groq a coin
function spend(e) {
  const t = TASKS.find((x) => x.id === e.task), other = OTHER_TASKS[e.task];
  if (!t) { if (other) count(e.at, () => (OTHER_TASKS[e.task].spent += e.costUsd)); return; } // no column of its own
  const cost = e.costUsd, link = chainCall(e), viaPass = link.pass, kind = viaPass ? "jeton" : "coin";
  const tip = () => (viaPass ? `Un appel (${t.label}) par le Token Pass : ${usd(link.debit)} du forfait` : `Un appel (${t.label}) : ${usd(cost)}`);
  const cap = () => (viaPass ? html`Jeton du Token Pass (${t.label}) : <span class=k>${usd(link.debit)}</span> du forfait` : html`Pièce de <span class=k>${usd(cost)}</span> : un appel au modèle pour ${t.label}`);
  const c = thing(kind, PAYER[t.at](), {}); Object.assign(c.userData, { spin: true, tip, cap });
  const tr = trace(c, "cost", viaPass ? "Jeton du Token Pass" : `Pièce de ${usd(cost)}`, [["Tâche", t.label], ["Modèle", link.reason ? `${link.label}, en secours : ${link.reason}` : link.label], ["Coût", viaPass ? `${usd(link.debit)} du forfait` : usd(cost)], ...(t.cap ? [["Plafond du jour", `${usd(t.spent)} sur ${usd(t.cap)}`]] : [])], { tri, keep, atelier, printery }[t.at].name); stage(tr, "call", `pour ${t.label}`);
  fly(c, c.position.clone().add(V(0, 1.5, 0)), 1, 0.2, () => gone(c));
  const col = treasury.cols.find((x) => (viaPass ? x.t.id === "pass" : x.t === t)), top = V(col.p.x + 0.4, 1.7, col.p.z + 0.4);
  const d = thing(kind, link.at.clone(), {}); Object.assign(d.userData, { spin: true, tip, cap, tr }); made(tr, viaPass ? "Suivre le jeton jusqu'au réservoir" : "Suivre la pièce sur sa colonne", { thing: d }); made(tr, "Voir l'or du jour", { st: treasury.gold });
  fly(d, top, viaPass ? 1.3 : 0.6, viaPass ? 0.8 : 0, () => { stage(tr, "count", viaPass ? "réservoir du forfait" : `colonne « ${t.label} »`); tr.end = viaPass ? `Compté : ${usd(link.debit)} de plus au forfait` : `Compté : ${usd(cost)} de plus pour ${t.label}`; treasury.paidAt = simT; count(e.at, () => { if (viaPass) PASS_CALLS.n++; t.spent += cost; }); chainLanded(link); drawCol(col); snd(SFX.coin, d.position, 0.5); burst(d.position, viaPass ? "#4aa3ff" : "#f5d76e", 4, 1.4); note("gold", viaPass ? `${t.label} : un appel au forfait` : `${t.label} : ${usd(cost)}`); gone(d); });
}

/* --- the pass (bot_state.jobs): six steps, analysis in packets, fragments to the archives --- */
function lamp(i, state, quiet = false) { const b = atelier.benches[i]; if (state !== b.state && state !== "off" && !quiet) note("pass", `${b.st} : ${{ on: "en cours", done: "fini", idle: "rien à faire" }[state]}`); b.lamp.material.color.set({ off: "#3a3a44", on: "#f5d76e", done: "#3ddc84", idle: "#6b6b75" }[state]); if (state === "on" && b.state !== "on" && !quiet) snd(SFX.lamp, b.p, 0.6); b.state = state; }
let reading = []; // the conversations this analysis has taken so far
// where the bot's round stands (event « pass »). quiet: how it was when you came in
export function showPass(p, quiet = false) {
  const was = pass.step; pass.at = p.next && Date.parse(p.next); set_PASS_EVERY(p.tickMs / 1000); pass.step = p.step;
  if (p.step && !was) {
    STEPS.forEach((_, i) => lamp(i, "off", true)); atelier.crates.forEach((c) => c.material.color.set("#3a3a44")); reading = [];
    if (!quiet) { snd("beltHandle1", atelier.door, 0.9); feed("Passe lancée"); }
  }
  for (const d of p.done) lamp(STEPS.indexOf(d.step), d.worked ? "done" : "idle", quiet);
  if (p.step) lamp(STEPS.indexOf(p.step), "on", quiet);
  showPackets(p, quiet);
  // what it did is written now: the piles it read, the day's numbers
  if (was && !p.step) { rereadWorld(); rereadWaiting(); }
}
// the analysis reads in packets; there are three crates, so the last one holds the rest
const crate = (k) => atelier.crates[Math.min(k, atelier.crates.length) - 1];
function showPackets(p, quiet) {
  const was = pass.packet, now = p.packet && p.packet.index > 0 ? [p.packet.index, p.packet.of] : null;
  if (was && was[0] !== now?.[0]) { crate(was[0]).material.color.set("#3ddc84"); rereadWaiting(); }
  if (was && !now) feed(`Analyse finie : ${reading.length} conversation${reading.length > 1 ? "s" : ""} en ${was[1]} paquet${was[1] > 1 ? "s" : ""}`);
  pass.packet = now; if (!now) return;
  crate(now[0]).material.color.set("#f5d76e");
  for (const r of p.reading) {
    const from = Date.parse(r.from), to = Date.parse(r.to);
    for (const cv of waiting.convs.values()) if (cv.room === r.room && cv.firstAt <= to && cv.lastAt >= from && !reading.includes(cv)) { reading.push(cv); cv.read = true; if (!quiet) toAnalysis(cv, now); }
  }
}
// a few letters of a pile go to the Greffier's bench
function toAnalysis(cv, [k, of]) {
  for (let f = 0; f < Math.min(4, cv.n); f++) { const l = thing("letter", pileAt(cv, 1.2), {}); l.userData.cap = () => `Une lettre de ${short(cv.where)} part à l'analyse`; l.userData.tip = () => `Lettre de ${short(cv.where)}, à l'analyse`;
    const tl = trace(l, "analysis", `Lettre de ${short(cv.where)}`, [["Conversation", cv.where], ["Messages", fr(cv.n)], ["Paquet", `${k} sur ${of}`]], cv.where); stage(tl, "pile");
    after(f * 0.5, () => walk(l, [P(30.5, 0), P(27, 0), P(10, 1), P(-10, 1), P(-26, 0), P(-29, 0), P(-36, 3), atelier.benches[3].p.clone()], 14, () => { stage(tl, "read"); gone(l, "Lue par le Greffier : il en tire des fragments"); })); }
  for (const tr of cv.traces ?? []) stage(tr, "pass", `paquet ${k} sur ${of}`);
}
// its conversation left the waiting room: what the analysis drew from it
export function analysed(cv) {
  if (!cv.read) return; const n = cv.frs ?? 0;
  for (const tr of cv.traces ?? []) { stage(tr, "frag", `${n} fragment${n > 1 ? "s" : ""} tiré${n > 1 ? "s" : ""} de cette conversation`); tr.end = "Analysé : sa conversation est devenue des fragments"; }
}
// a dossier's summary was written again (event « summary »): its portrait lights up in the gallery
function rewrite(e) {
  const pt = keep.portraits.find((x) => x.ds.id === e.memberId); A9[4].userData.busyAt = simT; if (!pt) return;
  pt.ds.summaryAt = Date.parse(e.at); pt.glow.visible = true; after(4, () => (pt.glow.visible = false)); feed(`Résumé du dossier de ${pt.ds.name} réécrit`);
}
// new fragments (event « fragment »): ARCHIVE-2 takes up to eight at a time
const NEW_FR = []; let leaving = false;
function newFragment(e) {
  const cv = e.room && reading.findLast((c) => c.room === e.room); if (cv) cv.frs = (cv.frs ?? 0) + 1;
  const s_ = archives.shelves.find((s) => s.ds.id === e.memberId), dr = DRAWER_KEYS.indexOf(e.drawer);
  if (!s_ || dr < 0) { feed(`#${e.ref} ajouté au dossier de ${nameOf(e.memberId) ?? "quelqu'un"}`); return; } // a dossier opened since you came: its shelf isn't built
  NEW_FR.push({ e, cv, s_, dr }); if (!leaving) { leaving = true; after(1.5, carry); } // those written together leave together
}
// ARCHIVE-2 carries the fragments he just wrote to the archives, a stack of scrolls above him; each one flies to its shelf
const A2_WAY = () => [V(-38, 0, 3), V(-30, 0, 0), V(-25, 0, 0), V(-20, 0, -4), V(-20, 0, -13), ...archives.inWay()];
function carry() {
  const u = A9[2], frs = NEW_FR.splice(0, 8);
  const items = frs.map(({ e, cv, s_, dr }, j) => {
    const where = roomName(e.room), ref = e.ref;
    const s = thing("scroll", V(0, 2.35 + j * 0.27, 0), {}); u.add(s);
    s.userData.tip = () => fiche(`Fragment #${ref}`, DRAWERS[dr][0]);
    s.userData.cap = () => html`Fragment <span class=k>#${ref}</span>${where ? `, né dans ${where}` : ""} : ARCHIVE-2 le porte au tiroir ${DRAWERS[dr][0]} du dossier de ${s_.ds.name}`;
    const tr = trace(s, "fragment", `Fragment #${ref}`, [...(where ? [["Né dans", where]] : []), ["Tiroir", DRAWERS[dr][0]], ["Dossier", s_.ds.name]]); stage(tr, "born"); stage(tr, "carry", "sur la pile du Greffier"); made(tr, "Voir son étagère", { st: s_.st });
    for (const t of cv?.traces ?? []) made(t, `Suivre #${ref}`, { thing: s });
    return { s, s_, ref, dr, at: e.at };
  });
  walk(u, A2_WAY(), 7, () => {
    items.forEach(({ s, s_, ref, dr, at }, j) => after(j * 0.35, () => {
      scene.attach(s); s.rotation.set(0, 0, 0); stage(s.userData.tr, "shelf", `tiroir ${DRAWERS[dr][0]}, dossier de ${s_.ds.name}`);
      fly(s, slotOf(s_, dr), 0.7, 1.2, () => { count(at, () => s_.ds.items.push(dr)); drawShelf(s_); snd(SFX.shelf, s.position, 0.7); burst(s.position, "#e9e4d6", 4, 1.2); feed(`#${ref} ajouté au dossier de ${s_.ds.name}`); note("sh" + archives.shelves.indexOf(s_), `#${ref} rangé, tiroir ${DRAWERS[dr][0]}`); note("frag", `#${ref} porté au dossier de ${s_.ds.name}`); gone(s, `Fragment #${ref} rangé dans le dossier de ${s_.ds.name} (${s_.ds.items.length} fragments)`); });
    }));
    after(items.length * 0.35 + 1, () => walk(u, [...A2_WAY().reverse().slice(1), atelier.home.clone()], 8, () => { u.rotation.y = 0; leaving = NEW_FR.length > 0; if (leaving) carry(); }));
  });
}
// its mood or its line changed: the flag, the banners, the bubble; the weather reads MOODS by itself (world/weather.js)
export function showMood() { const c = MOODS[S.mood][1]; keep.flag.material.color.set(c); keep.moodFlags.forEach((m) => m.material.color.set(c)); keep.bubble.set(STATUS[S.status]); }
// a new version of its mind (data/refresh.js)
export function reflected() {
  showMood(); snd("cloth1", keep.mouth, 0.9); burst(keep.mouth, "#ff4757", 12, 3); keep.readAt = simT;
  feed(`Réflexion : humeur ${MOODS[S.mood][0]}`);
}
// rangement (fact_operations): ARCHIVE-3 goes from shelf to shelf: move, merge, delete
const HUB = () => archives.hub.clone();
const front = (s) => archives.front(s);
const between = (a, b) => [...(a ? front(a).reverse().slice(1) : []), HUB(), ...front(b)];
// the Concierge turns to what he works on: across the aisle to the shelf's face (north or south side), or to the fire
const faceTo = (u, p) => (u.rotation.y = Math.atan2(p.x - u.position.x, p.z - u.position.z));
const faceShelf = (u, s) => faceTo(u, V(u.position.x, 0, s.p.z));
const OPS = []; let tidying = false;
const lose = (ds, dr) => { const i = ds.items.lastIndexOf(dr); if (i >= 0) ds.items.splice(i, 1); };
// the tidy did something (event « tidy »): he does the same, one thing after the other
function tidy(e) {
  const from = archives.shelves.find((s) => s.ds.id === e.memberId), dr = DRAWER_KEYS.indexOf(e.drawer), dr2 = DRAWER_KEYS.indexOf(e.to);
  const did = () => count(e.at, () => { TIDY[e.op]++; if (!from || dr < 0) return; if (e.op !== "move") lose(from.ds, dr); else if (dr2 >= 0) { lose(from.ds, dr); from.ds.items.push(dr2); } });
  if (!from || dr < 0 || (e.op === "move" && dr2 < 0)) { did(); if (e.grave) grave(e, nameOf(e.grave.memberId)); return; } // no shelf or no drawer for it here
  OPS.push({ ...e, from, dr, dr2, did }); if (!tidying) { tidying = true; tidyNext(null); }
}
function tidyNext(at) {
  const u = A9[3], o = OPS.shift();
  if (!o) return walk(u, [...front(at).reverse().slice(1), HUB(), archives.home.clone()], 6, () => { u.rotation.y = 0; tidying = false; if (OPS.length) { tidying = true; tidyNext(null); } });
  const e_ = o, { op, from, dr, dr2, did } = o, ref = o.ref, name = from.ds.name, next = () => after(0.6, () => tidyNext(from));
  walk(u, at === from ? [] : between(at, from), 6, () => {
    faceShelf(u, from); did(); drawShelf(from);
    const s = thing("scroll", slotOf(from, dr), {}); s.userData.tip = () => `Rangement par ARCHIVE-3`; snd("bookFlip2", s.position, 0.6);
    const tr = trace(s, "tidy", { move: "Fragment déplacé", merge: "Fragments fusionnés", delete: "Fragment retiré" }[op], [...(ref ? [["Fragment", `#${ref}`]] : []), ["Dossier", name], ["Tiroir", DRAWERS[dr][0]], ...(op === "move" ? [["Vers", DRAWERS[dr2][0]]] : [])]); tr.branch = op; stage(tr, "take", `dossier de ${name}`);
    if (op === "merge") { s.userData.cap = () => `Rangement : deux fragments de ${name} fusionnés en un`; feed(`Rangement : 2 fragments de ${name} fusionnés`); stage(tr, "merge", "deux fragments qui disaient la même chose"); grave(e_, name); return fly(s, slotOf(from, dr), 1.2, 1, () => { burst(s.position, "#f5d76e", 5, 1.2); gone(s, `Fusionnés en un seul dans le dossier de ${name}`); next(); }); }
    fly(s, u.position.clone().setY(u.position.y + 2.4), 0.5, 0.4, () => {
      if (op === "move") { s.userData.cap = () => `Rangement : un fragment de ${name} passe du tiroir ${DRAWERS[dr][0]} au tiroir ${DRAWERS[dr2][0]}`; feed(`Rangement : déplacé de ${DRAWERS[dr][0]} vers ${DRAWERS[dr2][0]}`); stage(tr, "move", `vers le tiroir ${DRAWERS[dr2][0]}`); made(tr, "Voir son étagère", { st: from.st }); return fly(s, slotOf(from, dr2), 0.6, 0.6, () => { drawShelf(from); snd("bookFlip1", s.position, 0.6); gone(s, `Rangé dans le tiroir ${DRAWERS[dr2][0]} du dossier de ${name}`); next(); }); }
      u.attach(s); s.userData.cap = () => `Rangement : un fragment de ${name} retiré, à la cheminée`; feed(`Rangement : un fragment de ${name} retiré`); stage(tr, "burn", "en route vers la cheminée"); walk(u, [...front(from).reverse().slice(1), HUB(), ...archives.fireSpot.way], 6, () => { faceTo(u, archives.hearth); scene.attach(s); fly(s, archives.hearth.clone(), 0.6, 0.8, () => { burst(archives.hearth, "#ff9b3d", 9, 2); snd("cloth3", archives.hearth, 0.9); grave(e_, name); res(tr, "burn", "brûlé"); stage(tr, "grave", "une pierre de plus"); made(tr, "Voir le cimetière", { st: OUT_ST.graves }); gone(s, "Retiré pour de bon : il garde sa pierre au cimetière"); after(0.6, () => tidyNext(archives.fireSpot)); }); });
    });
  });
}

/* --- the other events of the direct --- */
const OUT_WAY = (b) => [P(18, -18, 1), P(18, -2, 1), P(6, 6, 1), P(4.6, 14, 1), P(1, 30, 1), P(0, 44, 1), P(0, 58, 1), P(0, b.road.z, 1), b.road.clone().setY(1), b.door.clone().setY(1)];
// a relation moved: a thread between someone and the keep, the portrait blinks
function bond(e) {
  const name = nameOf(e.memberId), v = villagers.find((x) => x.userData.name === name); if (!name) return;
  const mv = kMoveOf(e), sgn = mv.txt, up = mv.sum >= 0, noted = () => count(e.at, () => kBond(e, name));
  const pt = keep.portraits.find((x) => x.ds.id === e.memberId); if (pt) { pt.glow.visible = true; after(5, () => (pt.glow.visible = false)); }
  feed(`Lien avec ${name} : ${sgn}`);
  if (!v || (!S.bots && BOTS.has(name))) { noted(); kDrawBonds(); return; } // nobody by that name outdoors or at a table: nothing leaves from them
  const bead = thing(up ? "plus" : "minus", v.position.clone().setY(2.6), {}); bead.userData.spin = true;
  bead.userData.tip = () => fiche(`Lien avec ${name}`, ["variation", sgn]); { const tr = trace(bead, "link", `Lien avec ${name}`, [["Membre", name], ["Variation", sgn]]); tr.def = { ...tr.def, col: up ? "#3ddc84" : "#b3202f" }; stage(tr, "seen"); stage(tr, "keep", "il monte vers l'œil du donjon"); } bead.userData.cap = () => html`Le lien entre <span class=k>${name}</span> et ARCHIVE-9 bouge : ${sgn}`;
  fly(bead, V(0, 15.7, -13.2), 3.4, 14, () => { burst(bead.position, up ? "#3ddc84" : "#b3202f", 8, 2.4); snd("handleSmallLeather", bead.position, 0.6); kBead(bead, name, mv, noted); });
  const l = label(`${sgn} ${name}`, v.position.clone().setY(3.2), "ev", () => !S.st, 90); after(5, () => l.kill());
}
// one more use today: a tool that had no place on the table of orders takes the next one, if there is one left
// only what it does in a public channel counts, as on the site: what is told of a DM is for who may read it
const inPublic = (room) => /^\d+$/.test(room ?? "");
function used(tool) {
  const known = TOOLS.find((t) => t[0] === tool); if (known) known[1]++; else if (TOOLS.length < TOOLS_SHOWN) TOOLS.push([tool, 1]);
}
// what came since the castle was built is laid on the table of orders and hung on the drying line
export function layTools() {
  for (const [b, put] of [[keep, "lay"], [printery, "hang"]]) { const v = new Vox(); b[put](v); if (v.bx) add(v.build()); }
}
// it used a tool: makeFile and searchWeb have their own way, any other is an order that leaves the throne for the salon
function tool(e) {
  const b = e.room && houseOf(e.room);
  if (inPublic(e.room)) count(e.at, () => { used(e.tool); if (e.tool === "makeFile") { SEEN.files++; if (e.file) FILES.push(e.file); while (FILES.length > 5) FILES.shift(); } }); layTools();
  if (e.tool === "makeFile") { // ARCHIVE-6 prints it, it leaves for the salon
    const name = e.file ?? "un fichier"; printery.pressAt = simT; A9[6].userData.busyAt = simT; snd("metalPot1", V(39.5, 1, -21.5), 0.9); after(0.7, () => snd("creak2", V(39.5, 1, -21.5), 0.7));
    if (b?.c) after(1.2, () => { const f = thing("file", V(39.5, 1.2, -21.4), {}); f.userData.tip = () => `Fichier ${name}`; f.userData.cap = () => html`<span class=k>${name}</span>, tiré par ARCHIVE-6, part vers ${b.c.name}`; const tr = trace(f, "file", name, [["Fichier", name], ["Salon", b.c.name], ["Outil", "makeFile"]], b.c.name); stage(tr, "print"); stage(tr, "road"); walk(f, [P(36, -18, 1), P(30, -18, 1), ...OUT_WAY(b)], 11, () => { stage(tr, "post"); gone(f, `${name} posé dans ${b.c.name}`); }); });
    feed(`Fichier tiré par ARCHIVE-6 : ${name}`);
  } else if (e.tool === "searchWeb") { // ARCHIVE-5 sends a pigeon, it comes back to the keep
    const pg = thing("pigeon", V(52, 14.5, 48), {}); pg.userData.tip = () => "Le pigeon d'ARCHIVE-5"; pg.userData.cap = () => html`Recherche sur le web : le pigeon d'<span class=k>ARCHIVE-5</span>`;
    const tr = trace(pg, "web", "Le pigeon de l'Éclaireur", [["Outil", "searchWeb"], ["Demandé par", "ARCHIVE-9"]]); stage(tr, "send"); stage(tr, "search");
    A9[5].userData.busyAt = simT; snd("cloth2", pg.position, 1.2); if (inPublic(e.room)) count(e.at, () => SEEN.web++); feed("Recherche sur le web par ARCHIVE-5");
    fly(pg, V(170, 60, 150), 4, 20, () => { stage(tr, "back", "il revient vers le donjon"); fly(pg, V(0, 27, -27), 5, 30, () => { burst(pg.position, "#e9e9ee", 6); gone(pg, "Le pigeon est rentré au donjon avec sa réponse"); }); });
  } else {
    keep.readAt = simT; snd("knifeSlice", keep.mouth, 0.7); feed(b?.c ? `Action : ${e.tool} dans ${short(b.c.name)}` : `Action : ${e.tool}`); if (!b?.c) return; // nowhere to go that may be told
    const o = thing("order", keep.mouth.clone(), {}); o.userData.tip = () => `Ordre : ${e.tool}`; o.userData.cap = () => html`Ordre d'<span class=k>ARCHIVE-9</span> : l'outil ${e.tool}, vers ${b.c.name}`;
    const tr = trace(o, "tool", `Ordre : ${e.tool}`, [["Outil", e.tool], ["Salon", b.c.name]], b.c.name); stage(tr, "order"); stage(tr, "road");
    fly(o, P(0, -27), 0.7, 0.6, () => walk(o, fromKeep(b), 12, () => { stage(tr, "use"); gone(o, `L'outil ${e.tool} a servi dans ${b.c.name}`); }));
  }
}
// a new book for the tower
function skill(e) {
  const { name } = e, who = nameOf(e.memberId) ?? "ARCHIVE-9";
  const bk = thing("book", keep.mouth.clone(), {}); carriedBook(bk, bookLook(SKILLS.n)); bk.userData.tip = () => `Skill « ${name} »`; bk.userData.cap = () => html`Nouveau skill <span class=k>« ${name} »</span> appris par ${who}`;
  const tr = trace(bk, "skill", `Skill « ${name} »`, [["Skill", name], ["Appris par", who]]); stage(tr, "learn"); stage(tr, "road"); made(tr, "Voir les grimoires", { st: spells.books });
  // listed by the site already, or put in its place now: those of private channels, never named, stay last
  const shelve = () => { if (SKILL_IDS.includes(e.skillId)) return; SKILLS.n++; SKILL_NAMES.splice(SKILL_IDS.length, 0, name); SKILL_IDS.push(e.skillId); };
  walk(bk, [V(0, 2, -25), V(0, 2, -12), V(-8, 2, 10), V(-20, 2, 26), V(-36, 1.6, 28), V(-40, 1.6, 28), bookAt(SKILLS.n).add(V(0.4, 0.3, 0.2))], 9, () => { stage(tr, "shelf"); count(e.at, shelve); spells.newAt = simT; drawBooks(); snd("bookPlace1", bk.position, 0.8); burst(bk.position, "#c4a0ff", 6); gone(bk, `Skill « ${name} » rangé dans la tour (${SKILLS.n} skills)`); }); feed(`Skill « ${name} » appris par ${who}`);
}
// gap or wish: a coin in the well
function well(e) {
  const { wish } = e, c = thing("coin", V(0, 6, -13), {}); c.userData.tip = () => (wish ? "Un vœu" : "Une chose qu'il n'a pas su faire"); c.userData.cap = () => (wish ? "Un vœu noté, il tombe au puits" : "Une chose qu'il n'a pas su faire, notée au puits");
  const tr = trace(c, "well", wish ? "Un vœu" : "Une chose qu'il n'a pas su faire", [["Nature", wish ? "vœu d'un membre" : "manque constaté"]]); stage(tr, "note"); stage(tr, "well", "il tombe vers le puits"); made(tr, "Voir le puits", { st: OUT_ST.well });
  fly(c, V(0, 0.4, 12), 2.2, 6, () => { count(e.at, () => (wish ? WELL.wish++ : WELL.gap++)); burst(c.position, "#9fd0f0", 6); snd("metalPot2", c.position, 0.8); gone(c, wish ? `Au puits : ${WELL.wish} vœux` : `Au puits : ${WELL.gap} manques`); }); feed(wish ? "Un vœu noté au puits" : "Il n'a pas su faire quelque chose : noté au puits");
}
// ARCHIVE-7 greets someone in voice from the balcony: his welcome goes down to the tents, and the one who came in stands there (world/square.js)
function voice(e) {
  const n = nameOf(e.memberId); if (!n) return; A9[7].userData.busyAt = simT; count(e.at, () => SEEN.voice++); burst(V(0.9, 7, 51.4), "#ff4757", 8, 2.6); snd("clothBelt", V(0, 7, 51), 1.2);
  feed(`ARCHIVE-7 accueille ${n} en vocal`); joinVoice(n, e.channelId);
}
// a new version of ARCHIVE-9 reaches the host: the console says it, and the page of the day
const DEPLOY = { pulled: "les images sont téléchargées", restarting: "le bot redémarre", up: "tout répond", failed: "le nouveau site n'a pas démarré, l'ancien reste" };
function deploy(e) {
  UPDATE.told?.(e);
  if (e.step === "restarting") HEALTH[0][1] = "déconnecté, il redémarre"; else if (e.step !== "pulled") rereadWorld();
  // told again when you come in: it is news for a minute
  if (Date.now() - Date.parse(e.at) < 60000) feed(`Mise à jour : ${e.version && e.step === "pulled" ? `${e.version}, ` : ""}${DEPLOY[e.step]}`);
}
// a new member walks in through the wicket of the south pass
function arrival(e) {
  const back = NAMES.has(e.memberId), n = meet(e.memberId, e.name); if (e.isBot) { BOTS.add(n); return; }
  // one more member on the zero stone and the board
  count(e.at, () => { SERVER.members++; if (!back) SERVER.last = [n, new Date(e.at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" })]; });
  const p = person(n); p.position.set(0, 0, 204); add(p); snd(SFX.open, p.position, 0.7);
  Object.assign(p.userData, { tip: () => `${n}, nouveau venu`, cap: () => html`<span class=k>${n}</span> arrive sur le serveur` });
  const hit = new T.Mesh(new T.BoxGeometry(1.4, 2, 1.4), HIT); hit.userData.thing = p; p.add(hit);
  const tr = trace(p, "member", `${n}, nouveau venu`, [["Membre", n]]); stage(tr, "gate");
  walk(p, [V(0, 0, 90), V(1.5, 0, 60)], 6, () => { stage(tr, "town"); after(8, () => { gone(p, `${n} a rejoint le serveur`); settle(e.memberId, n); }); }); feed(`${n} arrive sur le serveur`);
}
// someone left the Discord server: no villager any more, the dossier stays
function departure(e) {
  const n = nameOf(e.memberId); if (!n) return; if (!BOTS.has(n)) count(e.at, () => SERVER.members--); depart(n);
}
// who shows what (packages/game-protocol/src/live.ts)
export const FLOW_OF = { message: newMessage, decision: decided, call: spend, pass: showPass, summary: rewrite, fragment: newFragment, tidy, relation: bond, tool, skill, gap: well, voice, voiceRooms: (e) => voiceNow(e.rooms), deploy, member: arrival, left: departure };

export function init() {
GEO = {
  letter: (() => { const v = new Vox(); v.box(-0.45, 0, -0.3, 0.9, 0.12, 0.6, "#f3f0e7").box(-0.12, 0.12, -0.1, 0.24, 0.04, 0.2, "#b3202f"); return v; })(),
  reply: (() => { const v = new Vox(); v.box(-0.45, 0, -0.3, 0.9, 0.12, 0.6, "#ff4757").box(-0.12, 0.12, -0.1, 0.24, 0.04, 0.2, "#e9e9ee"); return v; })(),
  sealed: (() => { const v = new Vox(); v.box(-0.45, 0, -0.3, 0.9, 0.14, 0.6, "#2b2b45").box(-0.45, 0.14, -0.3, 0.9, 0.02, 0.08, "#4a4a70").box(-0.45, 0.14, 0.22, 0.9, 0.02, 0.08, "#4a4a70").box(-0.14, 0.14, -0.14, 0.28, 0.07, 0.28, "#f5d76e", true); return v; })(),
  wad: (() => { const v = new Vox(); v.box(-0.2, 0, -0.2, 0.4, 0.34, 0.4, "#d8d0ba").box(-0.28, 0.08, -0.1, 0.2, 0.2, 0.24, "#c2baa4").box(0.08, 0.14, -0.26, 0.22, 0.22, 0.2, "#e6dfcc").box(-0.1, 0.3, 0.02, 0.24, 0.12, 0.2, "#b3ab96"); return v; })(),
  ticket: (() => { const v = new Vox(); v.box(-0.25, 0, -0.15, 0.5, 0.08, 0.3, "#8d8d98"); return v; })(),
  scroll: (() => { const v = new Vox(); v.box(-0.35, 0, -0.12, 0.7, 0.24, 0.24, "#e9e4d6").box(-0.4, -0.02, -0.14, 0.1, 0.28, 0.28, "#b3202f").box(0.3, -0.02, -0.14, 0.1, 0.28, 0.28, "#b3202f"); return v; })(),
  coin: (() => { const v = new Vox(); v.box(-0.25, 0, -0.25, 0.5, 0.12, 0.5, "#f5d76e", true); return v; })(),
  plus: (() => { const v = new Vox(); v.box(-0.22, 0, -0.22, 0.44, 0.44, 0.44, "#3ddc84", true); return v; })(),
  minus: (() => { const v = new Vox(); v.box(-0.22, 0, -0.22, 0.44, 0.44, 0.44, "#b3202f", true); return v; })(),
  jeton: (() => { const v = new Vox(); v.box(-0.25, 0, -0.25, 0.5, 0.12, 0.5, "#4aa3ff", true); return v; })(),
  book: (() => { const v = new Vox(); v.box(-0.3, 0, -0.2, 0.6, 0.7, 0.4, "#3d2a4f").box(-0.25, 0.05, 0.2, 0.5, 0.6, 0.02, "#f5d76e"); return v; })(),
  file: (() => { const v = new Vox(); v.box(-0.35, 0, -0.45, 0.7, 0.08, 0.9, "#e9e4d6").box(-0.25, 0.08, -0.3, 0.5, 0.02, 0.08, "#33333b").box(-0.25, 0.08, -0.1, 0.4, 0.02, 0.08, "#33333b").box(0.05, 0.08, 0.2, 0.22, 0.03, 0.18, "#b3202f"); return v; })(),
  order: (() => { const v = new Vox(); v.box(-0.35, 0, -0.12, 0.7, 0.24, 0.24, "#ff4757").box(-0.4, -0.02, -0.14, 0.1, 0.28, 0.28, "#e9e9ee").box(0.3, -0.02, -0.14, 0.1, 0.28, 0.28, "#e9e9ee"); return v; })(),
};
/* ---------- what you can follow: one definition per flow, one trace per thing ---------- */
// Each flow: its name, colour and pictogram (panel and halo), where the real game reads it (src), and its steps in order.
// A step: [id, label, place, unit, branch]. place: where it happens (null: the trace's own `where`); unit: the ARCHIVE-n at work;
// branch: the step only exists on that outcome (shown as a possibility until the outcome is known).
FLOWS = {
  // messages + decisions (author, channel, outcome, reason: what the Journal shows; never the text); the pass: bot_state.jobs
  message: { name: "Message", col: "#f3f0e7", pic: "letter", steps: [["sent", "Envoyé dans son salon"], ["tri", "Le Portier décide", tri.name, 1], ["keep", "ARCHIVE-9 le lit et répond", keep.name, 9, "replied"], ["wait", "En attente d'analyse", waiting.name, 2], ["pass", "Analysé à la passe", atelier.name, 2], ["frag", "Ses fragments portés aux archives", archives.name, 2]] },
  // decisions (outcome = ignored, reason)
  ignored: { name: "Décision", col: "#8d8d98", pic: "wad", steps: [["tri", "Tamponné « ignoré »", tri.name, 1], ["chute", "Jeté dans la trappe", tri.name, 1], ["sewer", "Tombé aux égouts", "Les égouts"]] },
  // decisions (one row per message)
  ticket: { name: "Décision", col: "#bdbdc8", pic: "ticket", steps: [["stamp", "Tamponné par le Portier", tri.name, 1], ["bin", "Rangé sur sa pile du jour", tri.name, 1]] },
  // decisions (outcome = replied) + ai_usage (task reply, fallback model); feed.ts: reply, fallback
  reply: { name: "Réponse", col: "#ff4757", pic: "reply", steps: [["write", "Écrite par ARCHIVE-9", keep.name, 9], ["road", "En route vers le salon"], ["post", "Remise à qui l'a écrit"]] },
  // bot_state.jobs (analysis: packet k of n)
  analysis: { name: "Analyse", col: "#f5d76e", pic: "letter", steps: [["pile", "Sorti de sa pile", waiting.name, 2], ["read", "Lu par le Greffier", atelier.name, 2]] },
  // profile_facts (ref, drawer, dossier, source channel); feed.ts: fragment
  fragment: { name: "Fragment", col: "#e9e4d6", pic: "scroll", steps: [["born", "Écrit par le Greffier", atelier.name, 2], ["carry", "Porté aux archives", "La cour du château", 2], ["shelf", "Rangé dans son tiroir", archives.name, 3]] },
  // fact_operations (move, merge, delete); feed.ts: tidy
  tidy: { name: "Rangement", col: "#c9a36a", pic: "scroll", steps: [["take", "Pris sur son étagère", archives.name, 3], ["move", "Porté à un autre tiroir", archives.name, 3, "move"], ["merge", "Fusionné avec un autre", archives.name, 3, "merge"], ["burn", "Brûlé à la cheminée", archives.name, 3, "delete"], ["grave", "Une pierre au cimetière", "Le cimetière des fragments", 3, "delete"]] },
  // ai_usage (task, cost, paid by the Token Pass or not)
  cost: { name: "Coût", col: "#f5d76e", pic: "coin", steps: [["call", "Appel au modèle"], ["count", "Compté sur sa colonne", treasury.name, 8]] },
  // relations (member, delta); feed.ts: relation
  link: { name: "Lien", col: "#3ddc84", pic: "heart", steps: [["seen", "Remarqué chez ce membre"], ["keep", "Noté par ARCHIVE-9", keep.name, 9], ["week", "Posé sur le fil « Cette semaine »", "La chambre d'ARCHIVE-9", 9]] },
  // tool calls (makeFile); the Journal's file line (name, size, channel)
  file: { name: "Fichier", col: "#e9e4d6", pic: "file", steps: [["print", "Tiré par l'Imprimeur", printery.name, 6], ["road", "En route vers le salon"], ["post", "Posé dans le salon"]] },
  // tool calls (searchWeb); feed.ts: action
  web: { name: "Recherche web", col: "#9fd0f0", pic: "bird", steps: [["send", "Envoyé par l'Éclaireur", "Le mirador de l'Éclaireur", 5], ["search", "Parti chercher sur le web"], ["back", "Rentré au donjon avec sa réponse", keep.name, 9]] },
  // tool calls (any other tool); feed.ts: action
  tool: { name: "Action", col: "#ff4757", pic: "order", steps: [["order", "Ordre donné par ARCHIVE-9", keep.name, 9], ["road", "En route vers le salon"], ["use", "Outil utilisé dans le salon"]] },
  // skills (name, author); feed.ts: skill
  skill: { name: "Skill", col: "#c4a0ff", pic: "book", steps: [["learn", "Appris d'un membre", keep.name, 9], ["road", "Porté à la tour"], ["shelf", "Rangé parmi les grimoires", spells.name, 9]] },
  // gaps and wishes; feed.ts: gap
  well: { name: "Puits", col: "#9fd0f0", pic: "drop", steps: [["note", "Noté par ARCHIVE-9", keep.name, 9], ["well", "Tombé au puits", "Le puits"]] },
  // members (joined_at); feed.ts: member
  member: { name: "Arrivée", col: "#4aa3ff", pic: "person", steps: [["gate", "Passe le guichet du col", "Le col du Sud"], ["town", "Arrive au bourg", "Le bourg des salons"]] },
};
// the order they are read in (oldest first), the table each one gets, and where its pile stands (on its table, or in the rack: 68-piles.js)
TABLES = SLOTS_W.length;
// costs: a coin (a blue token when the Token Pass pays) pops above whoever called the model,
// and the same one drops from the pipe onto its column in the machine room. Nothing crosses the courtyard.
TASKS.find((t) => t.id === "vision").at = "printery";

}
