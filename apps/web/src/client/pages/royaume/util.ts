import { TIME_ZONE } from "../../format.ts";
import { dayKey } from "../dossier/util.tsx";

export const fr = (n: number) => Math.round(n).toLocaleString("fr-FR");
export const hhmm = (iso: string | Date) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
export const isToday = (iso: string | Date, now = new Date()) => dayKey(new Date(iso)) === dayKey(now);
/** « Nico », « Nico et Lou », « Nico, Lou et Jade ». */
export const names = (list: string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} et ${list.at(-1) ?? ""}`);
export const weekday = (iso: string | Date) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", timeZone: TIME_ZONE });
/** « dimanche 20 déc., 23:41 ». */
export const longNow = (iso: string | Date) => `${new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short", timeZone: TIME_ZONE })}, ${hhmm(iso)}`;
export const minsAgo = (iso: string, now: string) => Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60_000));

/** Day in Paris from 7 h to 19 h: the sky of the scene follows it. */
export const isDay = (hour: number) => hour >= 7 && hour < 19;
export function partOfDay(hour: number): string {
  if (hour < 5) return "CETTE NUIT";
  if (hour < 12) return "CE MATIN";
  if (hour < 18) return "CET APRÈS-MIDI";
  return "CE SOIR";
}
