import { REDUCED, T, V, fr, newRef, pick, short, usd } from "../engine/boot.js";
import { BOTS, DEC, DRAWERS, FILES, MOODS, OUT, PASS_CALLS, SEEN, SERVER, SKILLS, SKILL_NAMES, STATUS, STEPS, TASKS, TIDY, TOOLS, WELL } from "./server-data.js";
import { HIT, MAT, S, UNIT, Vox, add, mesh, scene, simT } from "../engine/three-setup.js";
import { feed, label, note, tmp } from "../engine/labels.js";
import { SFX, snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { figThing } from "../actors/figures.js";
import { buildings, msgs } from "../world/buildings.js";
import { A9, OUT_ST, PACKET_TOKENS, PASS_EVERY, SLOTS_W, archives, atelier, bookAt, drawBin, drawCol, drawShelf, drawTables, keep, pass, printery, slotOf, spells, treasury, tri, waiting } from "../world/castle.js";
import { chainCall, chainLanded } from "../world/engine-room.js";
import { drawHeap } from "../world/surroundings.js";
import { grave, gyMerge } from "../world/graveyard.js";
import { joinVoice } from "../world/square.js";
import { memberOf } from "../actors/member-looks.js";
import { after, movers, person, said, stride, villagers } from "../actors/people.js";
import { strollersOf } from "../actors/villagers.js";
import { today } from "../ui/fragment-card.js";
import { setCap } from "../camera/views.js";
import { CONV_GAP_MS, handTo, talkAnswer, talkNew } from "./replies.js";
import { chatLine, rackSpot, replyLine } from "./piles.js";
import { kBead, kMoveNew, kReflect } from "../world/keep-rooms.js";
import { drawBooks } from "../world/waiting-room-spell-tower.js";
import { ledDecision, ledFragment, ledPacket, ledReflection, ledSummary, ledTidy, ledTool, ledVoice, lgCall } from "../ui/day-ledger.js";
import { deployAuto } from "../world/deployment.js";

/* ---------- moving things: letters, tickets, scrolls, coins ---------- */
// a bird whose two wings really beat (the scout's pigeon, the one that carries you, the flocks)
export function mkBird(c = "#e9e9ee", c2 = "#bdbdc8") {
  const g = new T.Group(), v = new Vox(); v.box(-0.2, 0, -0.35, 0.4, 0.35, 0.7, c).box(-0.15, 0.3, 0.2, 0.3, 0.3, 0.3, c).box(-0.05, 0.4, 0.5, 0.1, 0.08, 0.15, "#ff9b3d").box(-0.12, 0.1, -0.62, 0.24, 0.08, 0.3, c2); g.add(v.build(false));
  g.userData.wings = [-1, 1].map((s) => { const pv = new T.Group(), w = new Vox(); w.box(s > 0 ? 0 : -0.75, 0, -0.22, 0.75, 0.06, 0.46, c2); pv.add(w.build(false)); pv.position.set(s * 0.2, 0.28, 0); g.add(pv); return pv; });
  return g;
}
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
  for (const m of movers) {
    const o = m.o;
    if (m.curve) {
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
export const nm = (b) => b.c?.name ?? "un salon privé";
export const salons = () => buildings.filter((b) => b.kind === "salon");
/* ---------- the flows ---------- */
// who can write in a salon right now: those at its table, and those who left it a moment ago (strollersOf, 52-villagers.js), never a player.
// A member writes from where he is (nobody hops from salon to salon); a stroller also writes at a door he stops at (stroll), and whoever writes goes in
export const writersOf = (b) => [...(b.guests ?? []), ...strollersOf(b)].filter((n) => (S.bots || !BOTS.has(n)) && !memberOf.get(n)?.playing);
export function newMessage(at = null, by = null) {
  // weighted by the last hour of each salon (people, plus bots if shown); sometimes a private one
  const priv = !at && Math.random() < 0.08;
  let b = at; if (priv) b = pick(buildings.filter((x) => x.kind === "private"));
  else if (!b) { const list = salons().map((x) => [x, writersOf(x).length ? x.c.hp + (S.bots ? x.c.hb : 0) : 0]).filter(([, w]) => w > 0); let r = Math.random() * list.reduce((s, [, w]) => s + w, 0); for (const [x, w] of list) if ((r -= w) <= 0) { b = x; break; } }
  if (!b) return;
  const who = priv ? null : by ?? pick(writersOf(b));
  if (!priv && !who) return;
  const lead = priv ? [] : said(b, who);
  const L = thing(priv ? "sealed" : "letter", (lead[0] ?? b.door).clone().setY(lead[0]?.y ?? Y), { b, who, stage: "en route vers le Tri" });
  L.userData.tip = () => priv ? fiche("Lettre scellée d'un salon privé") : fiche(`Lettre de ${who}`, nm(b));
  L.userData.cap = () => (priv ? "Lettre scellée d'un <span class=k>salon privé</span>" : `Lettre de <span class=k>${who}</span> dans ${nm(b)}`) + ` : ${L.userData.stage}`;
  stage(trace(L, "message", priv ? "Lettre scellée" : `Lettre de ${who}`, priv ? [["Salon", "un salon privé"]] : [["Auteur", who], ["Salon", nm(b)]], nm(b)), "sent", "en route vers le Tri");
  if (!priv) { L.userData.msg = talkNew(b, who, L); L.userData.msg.text = chatLine(b, who); } // its links: what it answers, what will answer it (67-replies.js)
  walk(L, [...lead, ...toTri(b)], 12, () => decide(L));
}
const TO_WAIT = () => [P(28, 0), P(30.5, 0)];
function decide(L) {
  // one letter at a time under the stamp: the others wait their turn on the tray
  const tr = L.userData.tr;
  if (simT < (tri.busy ?? 0)) { stage(tr, "tri", "sur la bannette, il attend son tour"); tri.wait = (tri.wait ?? 0) + 1; L.position.set(33.65, 1.58 + Math.min(tri.wait - 1, 6) * 0.13, 29.95); L.rotation.set(0, 0, 0); after(tri.busy - simT + 0.02, () => { tri.wait--; decide(L); }); return; }
  tri.busy = simT + 0.95;
  const { b } = L.userData, agents = b.c?.cat === "AGENTS", r = Math.random(), toMe = !!L.userData.msg?.reply?.bot;
  // a Discord reply to one of its own messages is spoken to it (pipeline: repliesToSelf)
  const out = toMe ? "replied" : agents ? (r < 0.45 ? "replied" : r < 0.55 ? "silent" : r < 0.95 ? "ignored" : "reacted") : r < 0.8 ? "ignored" : r < 0.88 ? "silent" : r < 0.95 ? "replied" : "reacted";
  const reason = toMe ? "réponse à son message" : pick(OUT[out].reasons); if (L.userData.msg) L.userData.msg.dec = out;
  L.userData.stage = "au Tri, ARCHIVE-1 décide"; stage(tr, "tri", "sous le tampon");
  { const cost = 0.00004 + Math.random() * 0.00004; L.userData.triCall = lgCall("triage", cost, spend("triage", cost)); } // its line in the day's ledger (81-ledger.js)
  // laid flat on the counter, right under the stamp: it comes down on the letter and leaves its mark
  const thick = L.userData.kind === "sealed" ? 0.21 : 0.16;
  L.position.copy(tri.desk); L.rotation.set(0, Math.PI / 2, 0); tri.stampDn = tri.desk.y + thick + 0.01;
  after(0.15, () => { tri.stampAt = simT; A9[1].userData.busyAt = simT; after(0.12, () => { snd("chop", tri.desk, 0.8); burst(tri.desk.clone().setY(1.5), OUT[out].col, 4, 1.4); const mk = mesh(0.34, 0.02, 0.34, OUT[out].col); mk.position.set(-0.22, thick - 0.03, 0.06); L.add(mk); }); });
  after(0.8, () => {
    DEC[out]++; drawBin(out); tri.lastOut = out; tri.outAt = simT; note("tri", `${L.userData.who ? L.userData.who + ", " + short(nm(b)) : "salon privé"} : ${OUT[out].label}, « ${reason} »`);
    if (out !== "replied") ledDecision(L, out, reason);
    L.userData.out = out; tr.branch = out; res(tr, "tri", `${OUT[out].label} : « ${reason} »`); tr.facts.push(["Décision", OUT[out].label], ["Raison", reason]);
    L.userData.stage = `${OUT[out].label}, « ${reason} »`;
    const ticket = thing("ticket", tri.desk.clone(), {}), who_ = L.userData.who ? [["Auteur", L.userData.who]] : [], about = [...who_, ["Salon", nm(b)], ["Décision", OUT[out].label], ["Raison", reason]];
    ticket.userData.tip = () => `Ticket « ${OUT[out].label} »`; stage(trace(ticket, "ticket", `Ticket « ${OUT[out].label} »`, about), "stamp"); after(0.4, () => stage(ticket.userData.tr, "bin", `pile « ${OUT[out].label} » : ${fr(DEC[out])} aujourd'hui`)); ticket.traverse((m) => m.material === MAT && (m.material = new T.MeshLambertMaterial({ color: OUT[out].col })));
    fly(ticket, tri.bins[out].p.clone().add(V(0.9, 1.8, 0.7)), 0.8, 1.2, () => { snd("bookFlip3", ticket.position, 0.5); gone(ticket, `Sur la pile « ${OUT[out].label} »`); });
    if (out === "ignored") {
      const t2 = thing("wad", tri.desk.clone(), { spin: true }); t2.userData.tip = () => "Un message ignoré, froissé";
      t2.userData.cap = () => "Un message <span class=k>ignoré</span> : froissé, il part aux égouts";
      const tw = trace(t2, "ignored", "Décision « ignoré », froissée", about); stage(tw, "tri", `« ${reason} »`); stage(tw, "chute"); made(tr, "Suivre la décision froissée", { thing: t2 });
      walk(t2, [P(36, 31, 1), P(43.5, 33.5)], 7, () => fly(t2, V(43.5, -1.5, 33.5), 0.4, 0, () => { stage(tw, "sewer", "par le gros tuyau"); t2.position.set(64.3, -1.2, 28); snd("handleSmallLeather2", t2.position, 0.5); fly(t2, V(67.5 + Math.random() * 9, -2.4, 24 + Math.random() * 8), 1, 1, () => { gone(t2, "Tombé aux égouts"); DEC.ignored % 4 || drawHeap(); }); }));
    }
    if (out === "reacted" && b.c) { const e = label("👍", b.door.clone().setY(5), "ev", () => !S.st, 90); after(3, () => e.kill()); }
    if (out === "replied") {
      L.userData.stage = `répondu (« ${reason} »), elle monte au donjon`;
      stage(tr, "keep", "il monte au donjon");
      walk(L, [...TRI_OUT(), ...TO_KEEP()], 10, () => fly(L, keep.mouth.clone().add(V(0, -0.6, 0.8)), 0.8, 1.2, () => {
        L.userData.stage = "ARCHIVE-9 la lit et écrit sa réponse"; keep.readAt = simT; res(tr, "keep", "ARCHIVE-9 le lit et écrit sa réponse");
        after(2, () => {
          const cost = 0.0015 + Math.random() * 0.002, link = spend("reply", cost);
          const fallback = link.k > 0;
          ledDecision(L, "replied", reason, lgCall("reply", cost, link));
          const A = thing("reply", keep.mouth.clone(), { b }); burst(keep.mouth, "#ff4757", 6); snd(SFX.quill, keep.mouth, 0.8);
          A.userData.tip = () => `Réponse d'ARCHIVE-9 à ${L.userData.who}`;
          A.userData.cap = () => `Réponse d'<span class=k>ARCHIVE-9</span> à ${L.userData.who}${fallback ? ", par le modèle de secours" : ""} : en route vers ${nm(b)}`;
          const ta = trace(A, "reply", `Réponse à ${L.userData.who}`, [["Pour", L.userData.who], ["Salon", nm(b)], ["Modèle", fallback ? `${link.label}, en secours` : link.label], ["Coût", link.pass ? `${usd(link.debit)} du forfait` : usd(cost)]], nm(b)); stage(ta, "write"); stage(ta, "road");
          res(tr, "keep", `répondu${fallback ? " par le modèle de secours" : ""}, ${link.pass ? `${usd(link.debit)} du forfait` : usd(cost)}`);
          // a Discord reply to the letter (the panel's « Échange » links them), handed to whoever wrote it: at their place, or on the salon's table if they left
          if (L.userData.msg) A.userData.msg = talkAnswer(L.userData.msg, A);
          const who = L.userData.who, hand = handTo(b, who);
          fly(A, P(-0.8, -27), 0.7, 0.6, () => walk(A, [...fromKeep(b), ...hand.pts], 12, () => {
            const here = hand.p?.parent && hand.p.visible; res(ta, "post", here ? `${who}, à sa place` : who ? `${who} n'y est plus : Discord le lui signale` : "dans le salon"); stage(ta, "post");
            if (here) { burst(hand.p.position.clone().setY(2.1), "#ff4757", 5, 1.2); snd(SFX.paper, A.position, 0.5); }
            feed(`Répondu à ${who} dans ${short(nm(b))}${fallback ? ", par le secours" : ""}`); if (A.userData.msg) { A.userData.msg.text = replyLine(who); pileAdd(pileFor(b, A.userData.msg), A.userData.msg); } gone(A, here ? `Remise à ${who}, à sa place dans ${nm(b)}` : who ? `Posée dans ${nm(b)} sous son message : ${who} n'y est plus, Discord le lui signale` : `Posée dans ${nm(b)}`);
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
   A conversation is the real rule (packages/core conversations.ts groupConversations): same salon, no silence longer than 15 min. It is the
   conversation of 67-replies.js (m.cv): a salon has a second pile only when someone writes after 15 min of silence, while the first still waits.
   A pile: { id, where, b, hidden, msgs (oldest first, the messages of 67-replies.js with their text), n, tokens, firstAt, lastAt (ms), last (simT) }.
   hidden: a private salon, only its size shows (the site: « N messages : je n'en montre que le nombre »). Seeded at load by 68-piles.js. */
// the weight of a message for the analysis (packages/core schedule.ts messageTokens: text cut at 600 characters, plus a 70-character header, 3 a token)
export const msgTokens = (text) => Math.ceil((Math.min(text.length, 600) + 70) / 3);
let PILE_N = 0;
export function newPile(where, b, hidden, at) { const cv = { id: "w" + ++PILE_N, where, b, hidden, msgs: [], n: 0, tokens: 0, firstAt: at, lastAt: at, last: simT, quiet: () => Math.min(1, (simT - cv.last) / 60) }; waiting.convs.set(cv.id, cv); return cv; }
// the pile of a message's conversation (a private salon: its own conversations, same 15 min rule, nothing else known)
export function pileFor(b, m) {
  if (m) { const id = (m.cv.pile ??= null); if (id && waiting.convs.has(id)) return waiting.convs.get(id); const cv = newPile(b.c?.name ?? "salon privé", b, false, m.at); m.cv.pile = cv.id; return cv; }
  const now = Date.now(), p = (b.ptalk ??= { at: 0, id: null });
  if (now - p.at > CONV_GAP_MS || !waiting.convs.has(p.id)) p.id = newPile("salon privé", b, true, now).id;
  p.at = now; return waiting.convs.get(p.id);
}
function pileAdd(cv, m, quietAgo = 0) {
  if (m && !cv.msgs.includes(m)) { cv.msgs.push(m); cv.msgs.sort((a, b) => a.at - b.at); }
  cv.n = cv.hidden ? cv.n + 1 : cv.msgs.length; cv.tokens += m?.text ? msgTokens(m.text) : 40 + Math.floor(Math.random() * 90);
  const at = m?.at ?? Date.now(); cv.firstAt = Math.min(cv.firstAt, at); cv.lastAt = Math.max(cv.lastAt, at); cv.last = simT - quietAgo; drawTables();
}
// the order they are read in (oldest first), the table each one gets, and where its pile stands (on its table, or in the rack: 68-piles.js)
let TABLES;
export const waitOrder = () => [...waiting.convs.values()].sort((a, b) => a.firstAt - b.firstAt);
export function atTable(i) { return waitOrder()[i] ?? null; }
export const inRack = () => waitOrder().slice(TABLES);
export const pileAt = (cv, y) => { const i = waitOrder().indexOf(cv); return i < TABLES ? SLOTS_W[Math.max(0, i)].clone().add(V(0.8, y, 0.85)) : rackSpot(i - TABLES); };
const pileTop = (cv) => pileAt(cv, 0.9 + Math.min(cv.n, 26) * 0.07);
function toWaiting(L) {
  const b = L.userData.b, m = L.userData.msg, cv = pileFor(b, m), key = short(cv.where);
  const dest = pileTop(cv);
  L.userData.stage = `dans la pile de ${key}, elle attend la passe`;
  { const tr = L.userData.tr; (cv.traces ??= []).push(tr); res(tr, "wait", () => `pile de ${key} : ${msgs(cv.n)}${tr.cur !== "wait" ? "" : pass.step ? ", la passe est en cours" : `, prochaine passe ${passClock()}`}`); made(tr, "Voir sa pile", { pile: cv }); }
  fly(L, dest, 0.7, 1.2, () => { pileAdd(cv, m); snd(SFX.paper, dest, 0.6); gone(L, `Rangée dans la pile de ${key} (${msgs(cv.n)}), elle attend la passe de l'analyse`); });
}
const PAYER = { tri: () => V(36.2, 2.6, 28), keep: () => V(0, 9.4, -36.3), atelier: () => A9[2].position.clone().setY(2.8), printery: () => V(39.5, 2.8, -19.2) };
function spend(task, cost) {
  // the chain says who answers (43-engine-room.js): the pass gives a token, OpenRouter or Groq a coin
  const t = TASKS.find((x) => x.id === task), link = chainCall(task, cost), viaPass = link.pass, kind = viaPass ? "jeton" : "coin";
  const tip = () => (viaPass ? `Un appel (${t.label}) par le Token Pass : ${usd(link.debit)} du forfait` : `Un appel (${t.label}) : ${usd(cost)}`);
  const cap = () => (viaPass ? `Jeton du Token Pass (${t.label}) : <span class=k>${usd(link.debit)}</span> du forfait` : `Pièce de <span class=k>${usd(cost)}</span> : un appel au modèle pour ${t.label}`);
  const c = thing(kind, PAYER[t.at](), {}); Object.assign(c.userData, { spin: true, tip, cap });
  const tr = trace(c, "cost", viaPass ? "Jeton du Token Pass" : `Pièce de ${usd(cost)}`, [["Tâche", t.label], ["Modèle", link.k ? `${link.label}, en secours : ${link.reason}` : link.label], ["Coût", viaPass ? `${usd(link.debit)} du forfait (${usd(cost)} au prix public)` : usd(cost)], ...(t.cap ? [["Plafond du jour", `${usd(t.spent)} sur ${usd(t.cap)}`]] : [])], { tri, keep, atelier, printery }[t.at].name); stage(tr, "call", `pour ${t.label}`);
  fly(c, c.position.clone().add(V(0, 1.5, 0)), 1, 0.2, () => gone(c));
  const col = treasury.cols.find((x) => (viaPass ? x.t.id === "pass" : x.t === t)), top = V(col.p.x + 0.4, 1.7, col.p.z + 0.4);
  const d = thing(kind, link.at.clone(), {}); Object.assign(d.userData, { spin: true, tip, cap, tr }); made(tr, viaPass ? "Suivre le jeton jusqu'au réservoir" : "Suivre la pièce sur sa colonne", { thing: d }); made(tr, "Voir l'or du jour", { st: treasury.gold });
  fly(d, top, viaPass ? 1.3 : 0.6, viaPass ? 0.8 : 0, () => { stage(tr, "count", viaPass ? "réservoir du forfait" : `colonne « ${t.label} »`); tr.end = viaPass ? `Compté : ${usd(link.debit)} de plus au forfait` : `Compté : ${usd(cost)} de plus pour ${t.label}`; treasury.paidAt = simT; if (viaPass) PASS_CALLS.n++; else t.spent += cost; chainLanded(link); drawCol(col); snd(SFX.coin, d.position, 0.5); burst(d.position, viaPass ? "#4aa3ff" : "#f5d76e", 4, 1.4); note("gold", viaPass ? `${t.label} : un appel au forfait` : `${t.label} : ${usd(cost)}`); gone(d); });
  return link;
}

/* --- the pass (bot_state.jobs): six steps, analysis in packets, fragments to the archives --- */
function lamp(i, state) { const b = atelier.benches[i]; if (state !== b.state && state !== "off") note("pass", `${b.st} : ${{ on: "en cours", done: "fini", idle: "rien à faire" }[state]}`); b.lamp.material.color.set({ off: "#3a3a44", on: "#f5d76e", done: "#3ddc84", idle: "#6b6b75" }[state]); if (state === "on" && b.state !== "on") snd(SFX.lamp, b.p, 0.6); b.state = state; }
export function runPass() {
  pass.n++; const evening = pass.n % 2 === 0;
  STEPS.forEach((_, i) => lamp(i, "off")); atelier.crates.forEach((c) => c.material.color.set("#3a3a44"));
  snd("beltHandle1", atelier.door, 0.9);
  feed(`Passe lancée${evening ? " (celle du soir : réflexion et rangement)" : ""}`);
  const seq = [
    ["purge", 2, () => true], ["vecteurs", 3, () => true], ["résumés", 3, () => Math.random() < 0.6],
    ["analyse", 0, null], ["réflexion", 4, () => evening], ["rangement", 0, () => evening],
  ];
  let k = 0;
  const next = () => {
    if (k >= seq.length) { pass.step = null; pass.packet = null; pass.next = simT + PASS_EVERY; return; }
    const [name, dur, work] = seq[k], i = k; k++; pass.step = name;
    if (name === "analyse") return analyse(() => { lamp(i, "done"); next(); }, i);
    const busy = work();
    lamp(i, busy ? "on" : "idle");
    if (busy && name === "vecteurs") spend("embedding", 0.0002);
    if (busy && name === "résumés") rewrite();
    if (busy && name === "réflexion") reflect();
    if (busy && name === "rangement") return tidy(() => { lamp(i, "done"); next(); });
    after(busy ? dur : 0.8, () => { lamp(i, busy ? "done" : "idle"); next(); });
  };
  next();
}
// ARCHIVE-4 rewrites the summary of a dossier: its portrait lights up in the gallery
function rewrite() {
  const pt = pick(keep.portraits.slice(1)); pt.glow.visible = true; after(4, () => (pt.glow.visible = false));
  ledSummary(pt.ds.name); A9[4].userData.busyAt = simT; feed(`Résumé du dossier de ${pt.ds.name} réécrit`);
}
function analyse(done, i) {
  // the real rule (packages/core schedule.ts decideConversation): a finished conversation (here: a minute of calm stands for 15 min), or one that weighs a packet
  const convs = waitOrder().filter((c) => c.n > 0 && (c.quiet() >= 1 || c.tokens >= PACKET_TOKENS));
  const total = convs.reduce((s, c) => s + c.tokens, 0);
  if (!convs.length) { lamp(i, "idle"); return after(0.8, done); }
  const of = Math.min(3, Math.max(1, Math.ceil(total / PACKET_TOKENS)));
  lamp(i, "on");
  let p = 0, led = null;
  const packet = () => {
    if (p >= of) { pass.packet = null; feed(`Analyse finie : ${convs.length} conversation${convs.length > 1 ? "s" : ""} en ${of} paquet${of > 1 ? "s" : ""}`); return done(); }
    pass.packet = [p + 1, of]; atelier.crates[p].material.color.set("#f5d76e");
    const mine = convs.filter((_, j) => j % of === p);
    mine.forEach((cv) => {
      for (let f = 0; f < Math.min(4, cv.n); f++) { const l = thing("letter", pileAt(cv, 1.2), {}); l.userData.cap = () => `Une lettre de ${short(cv.where)} part à l'analyse`; l.userData.tip = () => `Lettre de ${short(cv.where)}, à l'analyse`;
        const tl = trace(l, "analysis", `Lettre de ${short(cv.where)}`, [["Conversation", cv.where], ["Messages", fr(cv.n)], ["Paquet", `${p + 1} sur ${of}`]], cv.where); stage(tl, "pile");
        after(f * 0.5, () => walk(l, [P(30.5, 0), P(27, 0), P(10, 1), P(-10, 1), P(-26, 0), P(-29, 0), P(-36, 3), atelier.benches[3].p.clone()], 14, () => { stage(tl, "read"); gone(l, "Lue par le Greffier : il en tire des fragments"); })); }
      for (const tr of cv.traces ?? []) stage(tr, "pass", `paquet ${p + 1} sur ${of}`);
    });
    { const cost = 0.004 + Math.random() * 0.006; led = ledPacket(led, mine, cost, spend("analysis", cost)); }
    after(7, () => {
      const frs = [];
      mine.forEach((cv) => {
        const n = Math.max(1, Math.round(cv.n / 10)); for (let f = 0; f < n; f++) frs.push(cv);
        for (const tr of cv.traces ?? []) { stage(tr, "frag", `${n} fragment${n > 1 ? "s" : ""} tiré${n > 1 ? "s" : ""} de cette conversation`); tr.end = "Analysé : sa conversation est devenue des fragments"; }
        waiting.convs.delete(cv.id); drawTables();
      });
      for (let a = 0; a < frs.length; a += 8) carry(frs.slice(a, a + 8));
      atelier.crates[p].material.color.set("#3ddc84"); p++; after(1.5, packet);
    });
  };
  packet();
}
// ARCHIVE-2 carries the fragments he just wrote to the archives, a stack of scrolls above him; each one flies to its shelf
const A2_WAY = () => [V(-38, 0, 3), V(-30, 0, 0), V(-25, 0, 0), V(-20, 0, -4), V(-20, 0, -13), ...archives.inWay()];
function carry(frs) {
  const u = A9[2]; if (u.userData.busy) return after(2, () => carry(frs));
  u.userData.busy = true;
  const items = frs.map((cv, j) => {
    const where = cv.where;
    const s_ = Math.random() < 0.3 ? archives.shelves[0] : pick(archives.shelves.slice(1)), ref = newRef(), dr = Math.floor(Math.random() * 7);
    const s = thing("scroll", V(0, 2.35 + j * 0.27, 0), {}); u.add(s);
    s.userData.tip = () => fiche(`Fragment #${ref}`, DRAWERS[dr][0]);
    s.userData.cap = () => `Fragment <span class=k>#${ref}</span>, né dans ${short(where)} : ARCHIVE-2 le porte au tiroir ${DRAWERS[dr][0]} du dossier de ${s_.ds.name}`;
    const tr = trace(s, "fragment", `Fragment #${ref}`, [["Né dans", short(where)], ["Tiroir", DRAWERS[dr][0]], ["Dossier", s_.ds.name]]); stage(tr, "born"); stage(tr, "carry", "sur la pile du Greffier"); made(tr, "Voir son étagère", { st: s_.st });
    for (const t of cv.traces ?? []) made(t, `Suivre #${ref}`, { thing: s }); ledFragment(cv, ref, dr, s_.ds.name);
    return { s, s_, ref, dr };
  });
  walk(u, A2_WAY(), 7, () => {
    items.forEach(({ s, s_, ref, dr }, j) => after(j * 0.35, () => {
      scene.attach(s); s.rotation.set(0, 0, 0); stage(s.userData.tr, "shelf", `tiroir ${DRAWERS[dr][0]}, dossier de ${s_.ds.name}`);
      fly(s, slotOf(s_, dr), 0.7, 1.2, () => { s_.ds.items.push(dr); drawShelf(s_); snd(SFX.shelf, s.position, 0.7); burst(s.position, "#e9e4d6", 4, 1.2); feed(`#${ref} ajouté au dossier de ${s_.ds.name}`); note("sh" + archives.shelves.indexOf(s_), `#${ref} rangé, tiroir ${DRAWERS[dr][0]}`); note("frag", `#${ref} porté au dossier de ${s_.ds.name}`); gone(s, `Fragment #${ref} rangé dans le dossier de ${s_.ds.name} (${s_.ds.items.length} fragments)`); });
    }));
    after(items.length * 0.35 + 1, () => walk(u, [...A2_WAY().reverse().slice(1), atelier.home.clone()], 8, () => { u.rotation.y = 0; u.userData.busy = false; }));
  });
}
export function reflect() {
  const link = spend("reflection", 0.004);
  S.mood = (S.mood + 1) % MOODS.length; S.status = (S.status + 1) % STATUS.length;
  const c = MOODS[S.mood][1]; keep.flag.material.color.set(c); keep.moodFlags.forEach((m) => m.material.color.set(c)); keep.bubble.set(STATUS[S.status]);
  snd("cloth1", keep.mouth, 0.9); burst(keep.mouth, "#ff4757", 12, 3); keep.readAt = simT;
  feed(`Réflexion : humeur ${MOODS[S.mood][0]}`); kReflect(); ledReflection(0.004, link);
}
// rangement (fact_operations): ARCHIVE-3 goes from shelf to shelf: move, merge, delete
const HUB = () => archives.hub.clone();
const front = (s) => archives.front(s);
const between = (a, b) => [...(a ? front(a).reverse().slice(1) : []), HUB(), ...front(b)];
// the Concierge turns to what he works on: across the aisle to the shelf's face (north or south side), or to the fire
const faceTo = (u, p) => (u.rotation.y = Math.atan2(p.x - u.position.x, p.z - u.position.z));
const faceShelf = (u, s) => faceTo(u, V(u.position.x, 0, s.p.z));
function tidy(done) {
  const u = A9[3], ops = ["move", "merge", "delete"]; let at = null, k = 0;
  const step = () => {
    if (k >= ops.length) return walk(u, [...front(at).reverse().slice(1), HUB(), archives.home.clone()], 6, () => { u.rotation.y = 0; done(); });
    const op = ops[k++], from = pick(archives.shelves.filter((s) => s.ds.items.length > 3 && s !== at)), to = pick(archives.shelves.filter((s) => s !== from));
    walk(u, between(at, from), 6, () => {
      at = from; faceShelf(u, from);
      const dr = from.ds.items.pop(); drawShelf(from); TIDY[op]++; ledTidy(from.ds.name, { move: `un fragment déplacé de ${from.ds.name} vers ${to.ds.name}`, merge: "deux fragments fusionnés en un", delete: "un fragment retiré" }[op]);
      const s = thing("scroll", slotOf(from, dr), {}); s.userData.tip = () => `Rangement par ARCHIVE-3`; snd("bookFlip2", s.position, 0.6);
      const tr = trace(s, "tidy", { move: "Fragment déplacé", merge: "Fragments fusionnés", delete: "Fragment retiré" }[op], [["Dossier", from.ds.name], ["Tiroir", DRAWERS[dr][0]], ...(op === "move" ? [["Vers", to.ds.name]] : [])]); tr.branch = op; stage(tr, "take", `dossier de ${from.ds.name}`);
      if (op === "merge") { s.userData.cap = () => `Rangement : deux fragments de ${from.ds.name} fusionnés en un`; feed(`Rangement : 2 fragments de ${from.ds.name} fusionnés`); stage(tr, "merge", "deux fragments qui disaient la même chose"); gyMerge(from.ds.name, DRAWERS[dr][0]); return fly(s, slotOf(from, dr), 1.2, 1, () => { burst(s.position, "#f5d76e", 5, 1.2); gone(s, `Fusionnés en un seul dans le dossier de ${from.ds.name}`); after(0.6, step); }); }
      fly(s, u.position.clone().setY(2.4), 0.5, 0.4, () => {
        u.attach(s);
        if (op === "move") { s.userData.cap = () => `Rangement : un fragment passe du dossier de ${from.ds.name} à celui de ${to.ds.name}`; feed(`Rangement : déplacé de ${from.ds.name} vers ${to.ds.name}`); stage(tr, "move", `vers le dossier de ${to.ds.name}`); made(tr, "Voir l'étagère d'arrivée", { st: to.st }); walk(u, between(from, to), 6, () => { at = to; faceShelf(u, to); scene.attach(s); fly(s, slotOf(to, dr), 0.6, 0.6, () => { to.ds.items.push(dr); drawShelf(to); snd("bookFlip1", s.position, 0.6); gone(s, `Rangé dans le dossier de ${to.ds.name}`); after(0.6, step); }); }); }
        else { s.userData.cap = () => `Rangement : un fragment de ${from.ds.name} retiré, à la cheminée`; feed(`Rangement : un fragment de ${from.ds.name} retiré`); stage(tr, "burn", "en route vers la cheminée"); walk(u, [...front(from).reverse().slice(1), HUB(), ...archives.fireSpot.way], 6, () => { at = archives.fireSpot; faceTo(u, archives.hearth); scene.attach(s); fly(s, archives.hearth.clone(), 0.6, 0.8, () => { burst(archives.hearth, "#ff9b3d", 9, 2); snd("cloth3", archives.hearth, 0.9); grave(newRef(), today(), false, from.ds.name, DRAWERS[dr][0]); res(tr, "burn", "brûlé"); stage(tr, "grave", "une pierre de plus"); made(tr, "Voir le cimetière", { st: OUT_ST.graves }); gone(s, "Retiré pour de bon : il garde sa pierre au cimetière"); after(0.6, step); }); }); }
      });
    });
  };
  step();
}

/* --- the other events of the direct (feed.ts) --- */
// names of people who are not members yet (prototype; prod: the member who just joined)
let NEWCOMERS;
const OUT_WAY = (b) => [P(18, -18, 1), P(18, -2, 1), P(6, 6, 1), P(4.6, 14, 1), P(1, 30, 1), P(0, 44, 1), P(0, 58, 1), P(0, b.road.z, 1), b.road.clone().setY(1), b.door.clone().setY(1)];
export function events() {
  const r = Math.random(), sal = pick(salons().filter((b) => b.c.here.length)) ?? pick(salons().filter((b) => !b.c.shut)); if (!sal) return; // no channel yet: nothing happens
  if (r < 0.22) { // relation: a thread between someone and the keep, the portrait blinks
    const v = pick(villagers.filter((x) => S.bots || !BOTS.has(x.userData.name))); if (!v) return;
    // the analysis' scale (79-keep-rooms.js): ±0.1 to ±0.5 on affinity, trust or both
    const mv = kMoveNew(), delta = mv.sum || 1;
    const sgn = mv.txt, bead = thing(delta > 0 ? "plus" : "minus", v.position.clone().setY(2.6), {}); bead.userData.spin = true;
    bead.userData.tip = () => fiche(`Lien avec ${v.userData.name}`, ["variation", sgn]); { const tr = trace(bead, "link", `Lien avec ${v.userData.name}`, [["Membre", v.userData.name], ["Variation", sgn]]); tr.def = { ...tr.def, col: delta > 0 ? "#3ddc84" : "#b3202f" }; stage(tr, "seen"); stage(tr, "keep", "il monte vers l'œil du donjon"); } bead.userData.cap = () => `Le lien entre <span class=k>${v.userData.name}</span> et ARCHIVE-9 bouge : ${sgn}`;
    fly(bead, V(0, 15.7, -13.2), 3.4, 14, () => { burst(bead.position, delta > 0 ? "#3ddc84" : "#b3202f", 8, 2.4); snd("handleSmallLeather", bead.position, 0.6); kBead(bead, v.userData.name, mv); });
    const l = label(`${sgn} ${v.userData.name}`, v.position.clone().setY(3.2), "ev", () => !S.st, 90);
    const pt = keep.portraits.find((x) => x.ds.name === v.userData.name); if (pt) { pt.glow.visible = true; after(5, () => (pt.glow.visible = false)); }
    feed(`Lien avec ${v.userData.name} : ${sgn}`); after(5, () => l.kill());
  } else if (r < 0.34) { // a file: ARCHIVE-6 prints it, it leaves for the salon
    const name = pick(FILES); printery.pressAt = simT; A9[6].userData.busyAt = simT; snd("metalPot1", V(39.5, 1, -21.5), 0.9); after(0.7, () => snd("creak2", V(39.5, 1, -21.5), 0.7));
    after(1.2, () => { const f = thing("file", V(39.5, 1.2, -21.4), {}); f.userData.tip = () => `Fichier ${name}`; f.userData.cap = () => `<span class=k>${name}</span>, tiré par ARCHIVE-6, part vers ${sal.c.name}`; const tr = trace(f, "file", name, [["Fichier", name], ["Salon", sal.c.name], ["Outil", "makeFile"]], sal.c.name); stage(tr, "print"); stage(tr, "road"); walk(f, [P(36, -18, 1), P(30, -18, 1), ...OUT_WAY(sal)], 11, () => { stage(tr, "post"); gone(f, `${name} posé dans ${sal.c.name}`); }); });
    TOOLS[0][1]++; ledTool("makeFile", name); feed(`Fichier tiré par ARCHIVE-6 : ${name}`);
  } else if (r < 0.46) { // a web search: ARCHIVE-5 sends a pigeon, it comes back to the keep
    const pg = thing("pigeon", V(52, 14.5, 48), {}); pg.userData.tip = () => "Le pigeon d'ARCHIVE-5"; pg.userData.cap = () => "Recherche sur le web : le pigeon d'<span class=k>ARCHIVE-5</span>";
    const tr = trace(pg, "web", "Le pigeon de l'Éclaireur", [["Outil", "searchWeb"], ["Demandé par", "ARCHIVE-9"]]); stage(tr, "send"); stage(tr, "search");
    A9[5].userData.busyAt = simT; snd("cloth2", pg.position, 1.2); SEEN.web++; TOOLS[1][1]++; ledTool("searchWeb"); feed("Recherche sur le web par ARCHIVE-5");
    fly(pg, V(170, 60, 150), 4, 20, () => { stage(tr, "back", "il revient vers le donjon"); fly(pg, V(0, 27, -27), 5, 30, () => { burst(pg.position, "#e9e9ee", 6); gone(pg, "Le pigeon est rentré au donjon avec sa réponse"); }); });
  } else if (r < 0.56) { // another tool: an order leaves the throne for a salon
    const k = 2 + Math.floor(Math.random() * 4), tool = TOOLS[k][0]; TOOLS[k][1]++; ledTool(tool, short(sal.c.name));
    const o = thing("order", keep.mouth.clone(), {}); o.userData.tip = () => `Ordre : ${tool}`; o.userData.cap = () => `Ordre d'<span class=k>ARCHIVE-9</span> : l'outil ${tool}, vers ${sal.c.name}`;
    const tr = trace(o, "tool", `Ordre : ${tool}`, [["Outil", tool], ["Salon", sal.c.name]], sal.c.name); stage(tr, "order"); stage(tr, "road");
    keep.readAt = simT; snd("knifeSlice", keep.mouth, 0.7); fly(o, P(0, -27), 0.7, 0.6, () => walk(o, fromKeep(sal), 12, () => { stage(tr, "use"); gone(o, `L'outil ${tool} a servi dans ${sal.c.name}`); })); feed(`Action : ${tool} dans ${short(sal.c.name)}`);
  } else if (r < 0.66) { // skill: a new book for the tower
    const name = pick(SKILL_NAMES), who = pick(["Lou", "Nico", "Sacha"]);
    const bk = thing("book", keep.mouth.clone(), {}); bk.userData.tip = () => `Skill « ${name} »`; bk.userData.cap = () => `Nouveau skill <span class=k>« ${name} »</span> appris par ${who}`;
    const tr = trace(bk, "skill", `Skill « ${name} »`, [["Skill", name], ["Appris par", who]]); stage(tr, "learn"); stage(tr, "road"); made(tr, "Voir les grimoires", { st: spells.books });
    walk(bk, [V(0, 2, -25), V(0, 2, -12), V(-8, 2, 10), V(-20, 2, 26), V(-36, 1.6, 28), V(-40, 1.6, 28), bookAt(SKILLS.n).add(V(0.4, 0.3, 0.2))], 9, () => { stage(tr, "shelf"); SKILLS.n++; spells.newAt = simT; drawBooks(); snd("bookPlace1", bk.position, 0.8); burst(bk.position, "#c4a0ff", 6); gone(bk, `Skill « ${name} » rangé dans la tour (${SKILLS.n} skills)`); }); feed(`Skill « ${name} » appris par ${who}`);
  } else if (r < 0.76) { // gap or wish: a coin in the well
    const wish = Math.random() < 0.4, c = thing("coin", V(0, 6, -13), {}); c.userData.tip = () => (wish ? "Un vœu" : "Une chose qu'il n'a pas su faire"); c.userData.cap = () => (wish ? "Un vœu noté, il tombe au puits" : "Une chose qu'il n'a pas su faire, notée au puits");
    const tr = trace(c, "well", wish ? "Un vœu" : "Une chose qu'il n'a pas su faire", [["Nature", wish ? "vœu d'un membre" : "manque constaté"]]); stage(tr, "note"); stage(tr, "well", "il tombe vers le puits"); made(tr, "Voir le puits", { st: OUT_ST.well });
    fly(c, V(0, 0.4, 12), 2.2, 6, () => { wish ? WELL.wish++ : WELL.gap++; burst(c.position, "#9fd0f0", 6); snd("metalPot2", c.position, 0.8); gone(c, wish ? `Au puits : ${WELL.wish} vœux` : `Au puits : ${WELL.gap} manques`); }); feed(wish ? "Un vœu noté au puits" : "Il n'a pas su faire quelque chose : noté au puits");
  } else if (r < 0.84) { // release: a new version only comes with a deployment (88-deploy.js; #autodeploy plays one now and then)
    deployAuto();
  } else if (r < 0.92) { // voice: someone joins, ARCHIVE-7 greets them from the balcony
    const n = pick(["Sacha", "Malik", "Inès"]); A9[7].userData.busyAt = simT; SEEN.voice++; ledVoice(n); burst(V(0.9, 7, 51.4), "#ff4757", 8, 2.6); snd("clothBelt", V(0, 7, 51), 1.2);
    feed(`ARCHIVE-7 accueille ${n} en vocal`); joinVoice(n); // his welcome goes down to the tents, and the one who came in stands there (46-square.js)
  } else { // a new member walks in through the wicket of the south pass: never someone who already is one, each name once
    const n = NEWCOMERS.find((x) => !memberOf.has(x) && !NEWCOMERS.came.has(x)); if (!n) return; NEWCOMERS.came.add(n);
    const p = person(n); p.position.set(0, 0, 204); add(p); snd(SFX.open, p.position, 0.7);
    Object.assign(p.userData, { tip: () => `${n}, nouveau venu`, cap: () => `<span class=k>${n}</span> arrive sur le serveur` });
    const hit = new T.Mesh(new T.BoxGeometry(1.4, 2, 1.4), HIT); hit.userData.thing = p; p.add(hit);
    const tr = trace(p, "member", `${n}, nouveau venu`, [["Membre", n]]); stage(tr, "gate");
    walk(p, [V(0, 0, 90), V(1.5, 0, 60)], 6, () => { stage(tr, "town"); after(8, () => gone(p, `${n} a rejoint le serveur`)); }); feed(`${n} arrive sur le serveur`);
    // one more member on the zero stone and the board (prod: guild member add, members.joined_at)
    SERVER.members++; SERVER.last = [n, new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" })];
  }
}

// Assigned from other files.
export const set_mkBird = (v) => (mkBird = v);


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
  tidy: { name: "Rangement", col: "#c9a36a", pic: "scroll", steps: [["take", "Pris sur son étagère", archives.name, 3], ["move", "Porté à un autre dossier", archives.name, 3, "move"], ["merge", "Fusionné avec un autre", archives.name, 3, "merge"], ["burn", "Brûlé à la cheminée", archives.name, 3, "delete"], ["grave", "Une pierre au cimetière", "Le cimetière des fragments", 3, "delete"]] },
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

/* --- the other events of the direct (feed.ts) --- */
// names of people who are not members yet (prototype; prod: the member who just joined)
NEWCOMERS = Object.assign(["Noa", "Lina", "Gabin", "Ambre", "Timéo", "Romy"], { came: new Set() });
}
