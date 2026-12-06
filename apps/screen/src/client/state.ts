import { reflectionDue } from "../shared/calendar.ts";
import type { MachineStats, ScreenEvent, Snapshot } from "../shared/events.ts";
import { C, clean } from "./gfx.ts";
import { isFace, type Face } from "./heads.ts";

export type ScreenName = "archives" | "weather" | "stats" | "machines" | "journal" | "links" | "top" | "countdown" | "birthday" | "nuit";
/** The screens that can take turns during the day. */
export const ROTATION: readonly ScreenName[] = ["archives", "weather", "stats", "machines", "journal", "links", "top", "countdown", "birthday"];

export interface Turn {
  screen: ScreenName;
  seconds: number;
  /** The idle slot: the archive room one turn, the weather of its mood the next. */
  alt?: Turn;
}

/** Admin › Le direct names the screens its own way. */
const SETTING_SCREENS: Record<string, ScreenName> = {
  archives: "archives",
  weather: "weather",
  stats: "stats",
  journal: "journal",
  machine: "machines",
  links: "links",
  top: "top",
  countdown: "countdown",
  birthday: "birthday",
};

/** What the site sends: the screens in turn with their length, the night, the sound and the animations. */
export interface PageSettings {
  /** Local hours of the midday and evening reflections. */
  reflections?: { midday: number; evening: number };
  rotation: { key: string; seconds: number }[];
  night: { start: number; end: number; dim: boolean; mute?: boolean; sunrise?: boolean };
  sound?: { music: boolean; musicVolume: number; effectsVolume: number; parts: Record<string, boolean> };
  /** Thresholds per kind (facts, bigFacts, relations, skills, replies, versions) and which ages to fete. */
  milestones?: Record<string, number>;
  ages?: Record<string, boolean>;
  /** Per Admin animation key; missing means image and sound on (replies: no sound). */
  animations?: Record<string, { image: boolean; sound: boolean }>;
}

export function turnsFrom(rotation: PageSettings["rotation"]): Turn[] {
  const turns: Turn[] = [];
  for (const r of rotation) {
    const screen = SETTING_SCREENS[r.key];
    if (screen && !turns.some((t) => t.screen === screen)) turns.push({ screen, seconds: Math.max(5, r.seconds) });
  }
  // The room and the weather share one slot, where the room is.
  const room = turns.find((t) => t.screen === "archives");
  const weather = turns.find((t) => t.screen === "weather");
  if (room && weather) {
    room.alt = weather;
    turns.splice(turns.indexOf(weather), 1);
  }
  // Nothing left to show: the idle screen stays.
  return turns.length ? turns : [{ screen: "archives", seconds: 15 }];
}

export interface JournalLine {
  /** Page time it arrived, to light it up; -99 for lines loaded at start. */
  shownAt: number;
  time: string;
  type: string;
  color: string;
  text: string;
}

export const state = {
  screen: "archives" as ScreenName,
  screenT0: 0,
  trans: -9,
  mood: "neutral" as Face,
  moodUntil: 0,
  snap: null as Snapshot | null,
  machine: null as MachineStats | null,
  journal: [] as JournalLine[],
  lastAt: 0,
  lastText: "",
  online: false,
  offlineSince: 0,
  rotation: turnsFrom(["archives", "weather", "stats", "machine", "journal", "links", "top", "countdown", "birthday"].map((key) => ({ key, seconds: 15 }))),
  night: { start: 1, end: 8, dim: false, sunrise: true },
  reflections: { midday: 12, evening: 22 },
  /** When its last reflection came in, ms: the countdown waits for it at the hour. */
  reflectedAt: 0,
  animations: {} as Record<string, { image: boolean; sound: boolean }>,
  milestones: { facts: 50, bigFacts: 100, relations: 10, skills: 5, replies: 100, versions: 10 } as Record<string, number>,
  ages: { month: true, hundredDays: true, year: true } as Record<string, boolean>,
};

/** From start to end, across midnight if need be; the same hour twice means no night. */
export function isNightHour(h: number, night: { start: number; end: number }): boolean {
  if (night.start === night.end) return false;
  return night.start < night.end ? h >= night.start && h < night.end : h >= night.start || h < night.end;
}

/** Its reflection takes a minute or two: past this, the countdown stops waiting for it. */
const THINK_MS = 5 * 60_000;

/** The hour has come and the reflection isn't written yet: « je réfléchis… ». */
export const thinking = (now: Date) => reflectionDue(now, state.reflections, state.reflectedAt, THINK_MS);

const TOOLS: Record<string, string> = {
  createChannel: "créer un salon",
  renameChannel: "renommer un salon",
  renameMember: "renommer un membre",
  setRole: "donner un rôle",
  pinMessage: "épingler un message",
  createThread: "ouvrir un fil",
  createPoll: "lancer un sondage",
};
export const toolLabel = (tool: string) => TOOLS[tool] ?? "une action";
export const channelLabel = (name: string | null) => (name ? `#${clean(name, 20)}` : "un salon");
export const versionLabel = (n: number) => `V${String(n).replace(".", ",")}`;

/** How an event reads in the journal and the ticker. */
export function describe(ev: ScreenEvent): { type: string; color: string; text: string; ticker: string } {
  switch (ev.kind) {
    case "fragment": return ev.count > 1
      ? { type: "INFOS", color: C.blue, text: `${String(ev.count)} D'UN COUP, DONT ${clean(ev.member, 16)}`, ticker: `${String(ev.count)} NOUVELLES INFOS · DOSSIER DE ${clean(ev.member, 24)}` }
      : { type: "INFO", color: C.blue, text: `DOSSIER DE ${clean(ev.member, 24)}`, ticker: `NOUVELLE INFO · DOSSIER DE ${clean(ev.member, 24)}` };
    case "skill": return { type: "SKILL", color: C.yellow, text: `/${clean(ev.name, 24)}${ev.author ? `, PAR ${clean(ev.author, 24)}` : ""}`, ticker: `NOUVEAU SKILL · /${clean(ev.name, 24)}` };
    case "relation": {
      const d = `${ev.delta > 0 ? "+" : ""}${String(ev.delta).replace(".", ",")}`;
      return { type: "RELATION", color: ev.delta > 0 ? C.green : C.red, text: `${clean(ev.member, 24)} ${d}`, ticker: `LIEN AVEC ${clean(ev.member, 24)} ${d}` };
    }
    case "reflection": return { type: "RÉFLEXION", color: C.purple, text: `MOI ${versionLabel(ev.label)}`, ticker: `RÉFLEXION · MOI ${versionLabel(ev.label)}` };
    case "tidy": {
      const n = ev.merged + ev.deleted;
      return { type: "MÉNAGE", color: C.purple, text: n ? `${n} EN MOINS, ${ev.moved} RANGÉS` : `${ev.moved + ev.other} RANGÉS`, ticker: "MÉNAGE DANS LES DOSSIERS" };
    }
    case "release": {
      const what = ev.target === "core" ? "NOYAU" : "SITE";
      return { type: "VERSION", color: C.red, text: `${what} ${clean(ev.label, 20)}`, ticker: `NOUVELLE VERSION · ${what} ${clean(ev.label, 20)}` };
    }
    case "deploy": return { type: "MISE À JOUR", color: C.yellow, text: clean(ev.name ?? ev.sha.slice(0, 7), 20), ticker: "UNE MISE À JOUR ARRIVE" };
    case "fallback": return { type: "SECOURS", color: C.yellow, text: "GROQ PREND LE RELAIS", ticker: "NOYAU DE SECOURS" };
    case "reply": return ev.voice
      ? { type: "ACCUEIL", color: C.soft, text: `${clean(ev.member, 24)} EN VOCAL${ev.channel ? ` DANS ${clean(ev.channel, 20)}` : ""}`, ticker: `ACCUEIL · ${clean(ev.member, 24)}` }
      : { type: "RÉPONSE", color: C.soft, text: `À ${clean(ev.member, 24)} DANS ${channelLabel(ev.channel)}`, ticker: `RÉPONSE · ${clean(ev.member, 24)}` };
    case "action": return { type: "ACTION", color: C.green, text: clean(toolLabel(ev.tool), 26), ticker: `ACTION · ${clean(toolLabel(ev.tool), 26)}` };
    case "gap": return ev.wish
      ? { type: "ENVIE", color: C.redSoft, text: "NOTÉE DANS MON CARNET", ticker: "UNE ENVIE DANS MON CARNET" }
      : { type: "MANQUE", color: C.redSoft, text: "NOTÉ DANS MON CARNET", ticker: "IL ME MANQUE UN OUTIL" };
    case "member": return { type: "BIENVENUE", color: C.red, text: clean(ev.member, 24), ticker: `BIENVENUE À ${clean(ev.member, 24)}` };
    case "budget": return ev.level === 100
      ? { type: "BUDGET", color: C.red, text: "ATTEINT, MODÈLES GRATUITS", ticker: "BUDGET ATTEINT · JE PASSE AUX MODÈLES GRATUITS" }
      : { type: "BUDGET", color: C.yellow, text: "À 80 %", ticker: "BUDGET DU JOUR À 80 %" };
  }
}

const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function record(ev: ScreenEvent, shownAt: number): void {
  const d = describe(ev);
  state.journal.unshift({ shownAt, time: hm(new Date(ev.at)), type: d.type, color: d.color, text: d.text });
  state.journal.length = Math.min(state.journal.length, 12);
  state.lastAt = new Date(ev.at).getTime();
  state.lastText = d.ticker;
  if (ev.kind === "reflection") state.reflectedAt = Math.max(state.reflectedAt, state.lastAt);
}

export function applySnapshot(snap: Snapshot): void {
  state.snap = snap;
  for (const ev of snap.recent) if (ev.kind === "reflection") state.reflectedAt = Math.max(state.reflectedAt, new Date(ev.at).getTime());
  if (state.journal.every((j) => j.shownAt === -99)) {
    state.journal = [];
    for (const ev of [...snap.recent].reverse()) record(ev, -99);
  }
  if (snap.self && isFace(snap.self.icon) && state.moodUntil === 0) state.mood = snap.self.icon;
}

export function setMood(face: Face, seconds: number, now: number): void {
  state.mood = face;
  state.moodUntil = now + seconds;
}
/** The mood its last reflection picked, once an event's face has worn off. */
export function restingMood(): Face {
  const icon = state.snap?.self?.icon;
  return isFace(icon) ? icon : "neutral";
}

export { hm };
