// Dates the screen counts down to, in the screen's local time.

const DAY_MS = 86_400_000;

export interface ReflectionHours {
  midday: number;
  evening: number;
}

/** The same day of the month as `born`; the 31st falls on the last day of a shorter month. */
function monthDay(born: Date, year: number, month: number): Date {
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(born.getDate(), last));
}

/** Its next monthly birthday (today counts), the one before, how many months and days to go. */
export function monthlyBirthday(born: Date, now: Date): { next: Date; prev: Date; months: number; days: number } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = monthDay(born, today.getFullYear(), today.getMonth());
  if (next < today) next = monthDay(born, today.getFullYear(), today.getMonth() + 1);
  const prev = monthDay(born, next.getFullYear(), next.getMonth() - 1);
  const months = (next.getFullYear() - born.getFullYear()) * 12 + next.getMonth() - born.getMonth();
  return { next, prev, months, days: Math.round((next.getTime() - today.getTime()) / DAY_MS) };
}

/** The reflection hours on the day `d` falls on. */
function reflectionTimes(d: Date, hours: ReflectionHours): Date[] {
  return [hours.midday, hours.evening].map((h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h)).sort((a, b) => a.getTime() - b.getTime());
}

/** When the next reflection is due, after `now`. */
export function nextReflection(now: Date, hours: ReflectionHours): Date {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return [...reflectionTimes(now, hours), ...reflectionTimes(tomorrow, hours)].find((t) => t > now) ?? tomorrow;
}

/** The hour has come, less than `windowMs` ago, and no reflection was written since. */
export function reflectionDue(now: Date, hours: ReflectionHours, reflectedAt: number, windowMs: number): boolean {
  return reflectionTimes(now, hours).some((t) => now >= t && now.getTime() - t.getTime() < windowMs && reflectedAt < t.getTime());
}
