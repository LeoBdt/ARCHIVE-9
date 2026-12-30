import { describe, expect, it, vi } from "vitest";
import type { WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { devWorld } from "../../dev/worlds.ts";

interface Place {
  ds: { name: string; changedAt: number };
  rows: { name: string }[];
  cases: number;
  span: number;
}
interface Plan {
  places: Place[];
  aisles: number;
  cellar: { places: Place[] } | null;
}

const NOW = Date.parse("2026-12-29T20:00:00.000Z");
function world(name: string): WorldSnapshot {
  const snapshot = devWorld(name, NOW);
  if (!snapshot) throw new Error(`no fixture named ${name}`);
  return snapshot;
}
/** The archives of that server. */
async function plan(snapshot: WorldSnapshot): Promise<Plan> {
  vi.resetModules();
  const data = (await import("../data/server-data.js")) as { init: (snapshot: WorldSnapshot) => void };
  const archives = (await import("./archive-plan.js")) as { archiveLay: () => void; PLAN: Plan };
  data.init(snapshot);
  archives.archiveLay();
  return archives.PLAN;
}
const names = (places: Place[]) => places.map((p) => p.ds.name);

describe("where the dossiers stand", () => {
  it("keeps the room of the design: two aisles, a case each, no cellar", async () => {
    const { places, aisles, cellar } = await plan(world("maquette"));
    expect([places.length, aisles, cellar]).toEqual([31, 2, null]);
    expect(places.map((p) => p.span)).toEqual([2, ...Array<number>(30).fill(1)]);
  });

  it("gives every drawer the same place on every shelf, one's own after them", async () => {
    const { places, cellar } = await plan(world("ordinaire"));
    const all = [...places, ...(cellar?.places ?? [])];
    expect(all).toHaveLength(38);
    const shared = all[0]?.rows.map((r) => r.name) ?? [];
    expect(shared).toHaveLength(13);
    for (const p of all) expect(p.rows.slice(0, 13).map((r) => r.name)).toEqual(shared);
    // Fifteen of their own: two more cases, on that shelf only.
    expect(all.filter((p) => p.rows.length > 14).map((p) => [p.ds.name, p.rows.length, p.cases, p.span])).toEqual([["Membre 4", 28, 4, 4]]);
    expect(new Set(all.filter((p) => p.rows.length <= 14).map((p) => p.cases))).toEqual(new Set([2]));
  });

  it("keeps the latest changed upstairs, in the order they were opened", async () => {
    const { places, cellar } = await plan(world("ordinaire"));
    const down = cellar?.places ?? [];
    expect(down.length).toBeGreaterThan(0);
    expect(places[0]?.ds.name).toBe("Le Royaume");
    expect(Math.min(...places.slice(1).map((p) => p.ds.changedAt))).toBeGreaterThanOrEqual(Math.max(...down.map((p) => p.ds.changedAt)));
    const opened = world("ordinaire").dossiers.map((d) => Date.parse(d.changedAt));
    const order = (list: Place[]) => list.map((p) => opened.indexOf(p.ds.changedAt));
    expect(order(places.slice(1))).toEqual(order(places.slice(1)).sort((a, b) => a - b));
    expect(order(down)).toEqual(order(down).sort((a, b) => a - b));
  });

  it("moves no shelf when a dossier that is already upstairs changes", async () => {
    const before = await plan(world("ordinaire"));
    const snapshot = world("ordinaire");
    const old = before.places[5]?.ds.changedAt;
    const after = await plan({ ...snapshot, dossiers: snapshot.dossiers.map((d) => (Date.parse(d.changedAt) === old ? { ...d, changedAt: new Date(NOW).toISOString() } : d)) });
    expect(names(after.places)).toEqual(names(before.places));
    expect(names(after.cellar?.places ?? [])).toEqual(names(before.cellar?.places ?? []));
  });

  it("digs nothing for a young server, and builds one with no dossier", async () => {
    expect((await plan(world("petit"))).cellar).toBeNull();
    expect((await plan(world("vide"))).aisles).toBe(1);
  });
});
