import { readdir, readFile, statfs } from "node:fs/promises";
import type { MachineStats } from "../shared/events.ts";

// A container sees the host's /proc/stat, /proc/meminfo, /proc/uptime, /sys/class/thermal and
// the disk under its own root: enough to show the server without any extra mount or right.

const HISTORY = 60;
const SAMPLE_MS = 2000;
const HEALTH_MS = 10_000;

export interface Service {
  name: string;
  url: string;
}

/** `bot=http://bot:3001/health,web=…` into a list. */
export function parseServices(value: string): Service[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const [name, url] = part.split("=");
      return name && url ? [{ name: name.trim(), url: url.trim() }] : [];
    });
}

/** Busy and total jiffies from the first line of /proc/stat. */
export function parseCpu(stat: string): { busy: number; total: number } | null {
  const line = stat.split("\n").find((l) => l.startsWith("cpu "));
  if (!line) return null;
  const n = line.trim().split(/\s+/).slice(1).map(Number);
  const total = n.reduce((a, b) => a + b, 0);
  const idle = (n[3] ?? 0) + (n[4] ?? 0);
  return { busy: total - idle, total };
}

/** Used and total bytes from /proc/meminfo. */
export function parseMemory(meminfo: string): { used: number; total: number } | null {
  const kb = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+)`, "m").exec(meminfo)?.[1] ?? NaN) * 1024;
  const total = kb("MemTotal"), available = kb("MemAvailable");
  return Number.isFinite(total) && Number.isFinite(available) ? { used: total - available, total } : null;
}

async function temperature(): Promise<number | null> {
  try {
    const zones = (await readdir("/sys/class/thermal")).filter((z) => z.startsWith("thermal_zone"));
    const temps = await Promise.all(zones.map(async (z) => Number(await readFile(`/sys/class/thermal/${z}/temp`, "utf8").catch(() => "NaN")) / 1000));
    const valid = temps.filter((t) => Number.isFinite(t) && t > 0 && t < 120);
    return valid.length ? Math.max(...valid) : null;
  } catch {
    return null;
  }
}

async function ping(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Samples the server in the background; `read()` gives the latest numbers. */
export function startMachine(services: Service[], database: () => Promise<boolean>) {
  let last: { busy: number; total: number } | null = null;
  const history: number[] = [];
  let stats: MachineStats = { cpu: null, memory: null, disk: null, temperature: null, uptime: null, load: null, history, services: [] };

  const sample = async () => {
    const [stat, meminfo, uptime, loadavg, disk, temp] = await Promise.all([
      readFile("/proc/stat", "utf8").catch(() => ""),
      readFile("/proc/meminfo", "utf8").catch(() => ""),
      readFile("/proc/uptime", "utf8").catch(() => ""),
      readFile("/proc/loadavg", "utf8").catch(() => ""),
      statfs("/").catch(() => null),
      temperature(),
    ]);
    const cpu = parseCpu(stat);
    let usage: number | null = null;
    if (cpu && last && cpu.total > last.total) usage = Math.round(((cpu.busy - last.busy) / (cpu.total - last.total)) * 100);
    if (cpu) last = cpu;
    if (usage !== null) {
      history.push(usage);
      if (history.length > HISTORY) history.shift();
    }
    const up = Number(uptime.split(" ")[0]);
    const load = Number(loadavg.split(" ")[0]);
    stats = {
      ...stats,
      cpu: usage ?? stats.cpu,
      memory: parseMemory(meminfo),
      disk: disk ? { used: (disk.blocks - disk.bfree) * disk.bsize, total: disk.blocks * disk.bsize } : null,
      temperature: temp,
      uptime: Number.isFinite(up) && up > 0 ? Math.round(up) : null,
      load: Number.isFinite(load) && loadavg ? load : null,
      history: [...history],
    };
  };

  const health = async () => {
    const checks = await Promise.all([
      database().then((ok) => ({ name: "postgres", ok })).catch(() => ({ name: "postgres", ok: false })),
      ...services.map(async (s) => ({ name: s.name, ok: await ping(s.url) })),
    ]);
    stats = { ...stats, services: checks };
  };

  void sample();
  void health();
  const timers = [setInterval(() => void sample(), SAMPLE_MS), setInterval(() => void health(), HEALTH_MS)];
  for (const t of timers) t.unref();

  return {
    read: () => stats,
    stop: () => {
      for (const t of timers) clearInterval(t);
    },
  };
}
