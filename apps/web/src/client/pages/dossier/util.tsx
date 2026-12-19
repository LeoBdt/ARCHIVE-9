import type { CSSProperties, ReactNode } from "react";
import { TIME_ZONE } from "../../format.ts";

export const DAY = 86_400_000;
export const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const dayKey = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: TIME_ZONE });
export const parts = (iso: string | Date) => {
  const [y = "", m = "1", d = "1"] = dayKey(new Date(iso)).split("-");
  return { y, m: Number(m), d: Number(d) };
};
export const dm = (iso: string | Date) => {
  const p = parts(iso);
  return `${String(p.d)} ${MONTHS[p.m - 1] ?? ""}`;
};
export const dmy = (iso: string | Date) => `${dm(iso)} ${parts(iso).y}`;
/** Calendar days since, in the site's time zone. */
export const daysSince = (iso: string | Date, now = new Date()) => Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(new Date(iso)))) / DAY);
export const agoDays = (days: number, iso: string | Date) => (days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : days < 7 ? `il y a ${String(days)} j` : dm(iso));
export const fr1 = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
export const signed = (n: number) => (Math.abs(n) < 0.05 ? "0" : (n > 0 ? "+" : "−") + fr1(Math.abs(n)));
export const norm = (s: string) =>
  Array.from(s, (c) => {
    const n = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    return n.length === c.length ? n : c;
  }).join("");


export const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const cc = (color: string) => ({ ["--cc" as string]: color }) as CSSProperties;

/** The search words, marked in a text. */
export function hl(text: string, qn: string): ReactNode {
  if (!qn) return text;
  const n = norm(text);
  const out: ReactNode[] = [];
  let i = 0;
  let j = n.indexOf(qn, i);
  while (j !== -1) {
    out.push(text.slice(i, j), <mark key={j}>{text.slice(j, j + qn.length)}</mark>);
    i = j + qn.length;
    j = n.indexOf(qn, i);
  }
  out.push(text.slice(i));
  return out;
}
