import { monthlyBirthday } from "./calendar.ts";

/** « 1 350 »: thousands apart. */
export const grouped = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** The last multiple of `step` passed between `before` and `now`, if any. */
export function crossed(before: number | null, now: number, step: number): number | null {
  if (before === null || step < 1 || now <= before) return null;
  const at = Math.floor(now / step) * step;
  return at > before ? at : null;
}

/** What the cake says today, if today is one of the birthdays kept in Admin: a year, 100 days, a month. */
export function ageTitle(born: Date, now: Date, ages: Record<string, boolean>): string | null {
  const b = monthlyBirthday(born, now);
  if (b.days === 0 && b.months > 0) {
    if (b.months % 12 === 0 && ages.year !== false) return b.months === 12 ? "1 AN" : `${String(b.months / 12)} ANS`;
    if (ages.month !== false) return `${String(b.months)} MOIS`;
  }
  const start = new Date(born.getFullYear(), born.getMonth(), born.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - start.getTime()) / 86_400_000);
  if (days > 0 && days % 100 === 0 && ages.hundredDays !== false) return `${grouped(days)} JOURS`;
  return null;
}
