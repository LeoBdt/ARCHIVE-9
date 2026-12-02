import { DEFAULT_REFLECTION_HOURS, type ReflectionHours } from "@archive-9/core";
import type { LiveScreenSettings, ScreenOverrides } from "@archive-9/db";
import type { Push } from "./screen.ts";

/** The cookie a kiosk gets for the key in its address. */
export const KIOSK_COOKIE = "a9_ecran";

/** The kiosk key in a Cookie header, if any. */
export function kioskKey(header: string | undefined): string | null {
  const match = new RegExp(`(?:^|;\\s*)${KIOSK_COOKIE}=([^;]+)`).exec(header ?? "");
  return match?.[1] ?? null;
}

export interface OpenScreen {
  /** One per open stream. */
  id: string;
  /** A kiosk's is its key's name; a browser's, the member's name and the smallest number free among their browsers open right now. */
  name: string;
  /** The kiosk key it came with, whose own settings it follows; null in a member's browser. */
  keyId: string | null;
  kind: "kiosque" | "navigateur";
  since: Date;
  sound: boolean;
  /** The music part it plays, by its Admin key; null when quiet. */
  music: string | null;
}

/** The pages showing le direct right now, and a way to talk to them. */
export class ScreenRegistry {
  #open = new Map<string, OpenScreen & { memberId: string; number: number; push: Push }>();
  #count = 0;

  /** Léo 1, Léo 2… counted on the screens open at the same time: a closed one frees its number. */
  nextNumber(memberId: string): number {
    // A kiosk is named after its key and takes no number.
    const taken = new Set([...this.#open.values()].filter((s) => s.memberId === memberId && s.number > 0).map((s) => s.number));
    let n = 1;
    while (taken.has(n)) n++;
    return n;
  }

  add(screen: { memberId: string; member: string; kind: OpenScreen["kind"]; sound: boolean; keyId?: string | null; keyName?: string }, push: Push): { id: string; close: () => void } {
    const id = `s${String(++this.#count)}`;
    const { member, keyId = null, keyName = "", ...rest } = screen;
    const number = keyName ? 0 : this.nextNumber(screen.memberId);
    this.#open.set(id, { ...rest, id, keyId, number, name: keyName || `${member} ${String(number)}`, since: new Date(), music: null, push });
    return { id, close: () => this.#open.delete(id) };
  }

  /** What a page says it plays; only its own member can say it. */
  report(id: string, memberId: string, now: { sound: boolean; music: string | null }): boolean {
    const screen = this.#open.get(id);
    if (screen?.memberId !== memberId) return false;
    screen.sound = now.sound;
    screen.music = now.music;
    return true;
  }

  list(): OpenScreen[] {
    return [...this.#open.values()].map(({ id, name, keyId, kind, since, sound, music }) => ({ id, name, keyId, kind, since, sound, music })).sort((a, b) => a.since.getTime() - b.since.getTime());
  }

  /** The keys of the screens open right now; null for those in a browser. */
  keyIds(): Set<string | null> {
    return new Set([...this.#open.values()].map((s) => s.keyId));
  }

  /** Each screen gets its own data, by the key it came with. */
  sendByKey(event: string, data: Map<string | null, string>): void {
    for (const screen of this.#open.values()) {
      const d = data.get(screen.keyId);
      if (d !== undefined) screen.push(event, d);
    }
  }

  /** To one screen, or to all of them with "all". Returns how many got it. */
  send(target: string, event: string, data: string): number {
    let sent = 0;
    for (const screen of this.#open.values()) {
      if (target !== "all" && screen.id !== target) continue;
      screen.push(event, data);
      sent++;
    }
    return sent;
  }
}

/** The sections a screen can change for itself; the milestones and its ages stay the same everywhere. */
export const OWN_SECTIONS = ["rotation", "music", "night", "audience", "animations"] as const;

/** The general settings with what one kiosk changes, section by section. */
export function screenSettings(general: LiveScreenSettings, own: ScreenOverrides | undefined): LiveScreenSettings {
  if (!own) return general;
  const s: LiveScreenSettings = { ...general };
  if (own.rotation) {
    // A screen added to le direct since it was set joins the end of its rotation, as it is in general.
    const missing = general.rotation.filter((g) => !own.rotation?.some((r) => r.key === g.key));
    s.rotation = [...own.rotation, ...missing];
  }
  if (own.music) s.music = own.music;
  if (own.night) s.night = own.night;
  if (own.audience) s.audience = own.audience;
  if (own.animations) s.animations = own.animations;
  return s;
}

/** What a page needs from the settings, read again whenever they change. */
export function pageSettings(s: LiveScreenSettings, reflections: ReflectionHours = DEFAULT_REFLECTION_HOURS) {
  return {
    reflections,
    rotation: s.rotation.filter((r) => r.on && (r.key !== "machine" || s.audience.machine)).map((r) => ({ key: r.key, seconds: r.seconds })),
    night: { start: s.night.start, end: s.night.end, dim: s.night.dim, mute: s.night.mute, sunrise: s.night.sunrise },
    sound: { music: s.music.on, musicVolume: s.music.music, effectsVolume: s.music.effects, parts: s.music.parts },
    animations: s.animations,
    milestones: s.milestones,
    ages: s.ages,
  };
}

/** « Léo Bidot » becomes « L. B. », for a screen that doesn't show names. */
export function initials(name: string): string {
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  return parts.length ? parts.map((p) => `${p.charAt(0).toUpperCase()}.`).join(" ") : "?";
}

const NAMED = new Set(["member", "author"]);

/** An event or a snapshot as the audience settings allow it: every name, at any depth, as initials, and no profile picture. */
export function hideNames<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => hideNames(item)) as T;
  if (typeof value !== "object" || value === null) return value;
  const copy: Record<string, unknown> = {};
  for (const [field, v] of Object.entries(value)) {
    // The pictures are keyed by name, and show who it is as much as a name does.
    if (field === "faces") continue;
    copy[field] = NAMED.has(field) && typeof v === "string" ? initials(v) : hideNames(v);
  }
  return copy as T;
}
