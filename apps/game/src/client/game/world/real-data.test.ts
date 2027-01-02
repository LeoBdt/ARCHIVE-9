import type { WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { GRAVE_PLACES } from "@archive-9/game-protocol/snapshot";
import { beforeAll, describe, expect, it } from "vitest";
import { WHY_MERGED, WHY_REMOVED } from "../../dev/graves.ts";
import { buildWorld } from "../../dev/no-browser.ts";
import { devWorld, idOf } from "../../dev/worlds.ts";
import { Html } from "../../ui/html.ts";
import { MEMBERS } from "../actors/member-looks.js";
import { villagers, visitors } from "../actors/people.js";
import { figureOf, placeAll, plays } from "../actors/villagers.js";
import { FLOW_OF, stepMovers } from "../data/flows.js";
import { BURIED, FILES, HEALTH, SEEN, TOOLS, VOICE } from "../data/server-data.js";
import { buildings, outdoor } from "./buildings.js";
import { UPDATE } from "./deployment-hook.js";
import { DEP, deployStart, deployTick } from "./deployment.js";
import { MACHINE } from "./engine-room.js";
import { grDay, grTree } from "./graveyard-register.js";
import { GY, GY_PITS, GY_PLOTS, GY_VAULTS, gySync } from "./graveyard.js";

// What the mockup made up, and what a real server's world must never show. Built as production builds it, from a server none of these names are on.
const NAMES = ["Zoé", "Tom", "Nico", "Lou", "Malik", "Kurt", "Inès", "Sacha", "Jade", "Théo", "Yanis", "Camille", "Bastien", "Léa", "Élise", "Glyphrain", "Cum Slayer"];
const WORDS = ["regles-du-vocal", "resume-soiree", "tier-list-grille-pains", "planning-raid", "Q7M2XK", "K9ZT6E", "H3KX7N", "Casse tout en voulant", "Parle peu, mais", ...WHY_REMOVED, ...WHY_MERGED];
const plain = (shown: Html | string | undefined) => (shown instanceof Html ? shown.toString() : (shown ?? ""));
const said = (text: string) => [...NAMES.filter((n) => new RegExp(`(?<![\\p{L}])${n}(?![\\p{L}])`, "u").test(text)), ...WORDS.filter((w) => text.includes(w))];

const NOW = Date.parse("2026-12-29T20:00:00.000Z");
const server = (): WorldSnapshot => {
  const world = devWorld("gros", NOW);
  if (!world) throw new Error("no such world");
  return { ...world, bot: { ...world.bot, status: "Je relis la soirée." }, graves: { ...world.graves, newest: world.graves.newest.map((g) => ({ ...g, reason: "Un motif." })) } };
};

interface Item { tip?: () => Html | string; parts?: (() => Item[]) | Item[] }
interface Station { name: string; hots: { userData: { hot: { item: Item } } }[]; detail?: () => Html | string; sheet?: () => Html | string }
const stations = () => [...(outdoor as Station[]), ...(buildings as { stations?: Station[] }[]).flatMap((b) => b.stations ?? [])];
const items = (st: Station) => st.hots.flatMap(({ userData: { hot } }) => [hot.item, ...(typeof hot.item.parts === "function" ? hot.item.parts() : (hot.item.parts ?? []))]);
const tips = (name: string) => stations().filter((s) => s.name === name).flatMap(items).map((i) => plain(i.tip?.()));
const play = (kind: string, event: object) => (FLOW_OF as Record<string, (e: object) => void>)[kind]?.({ kind, ...event });

describe("the world of a real server", () => {
  let built: Awaited<ReturnType<typeof buildWorld>>;
  beforeAll(async () => {
    built = await buildWorld(server());
  }, 180_000);
  const live = (name: string, test: () => void) => {
    it(name, () => {
      built.onPage(test);
    });
  };

  live("has nobody nor anything of the mockup in what it shows", () => {
    gySync();
    const shown = [
      ...built.written,
      ...stations().flatMap((st) => [st.name, plain(st.detail?.()), plain(st.sheet?.()), ...items(st).map((i) => plain(i.tip?.()))]),
      ...(villagers as { userData: { tip?: () => Html | string; card?: () => Html | string } }[]).flatMap((p) => [plain(p.userData.tip?.()), plain(p.userData.card?.())]),
    ];
    expect(shown.length).toBeGreaterThan(500);
    expect(shown.flatMap(said)).toEqual([]);
  });

  live("starts with no other player, and members with the messages they wrote", () => {
    expect(visitors).toEqual([]);
    const today = new Map(server().people.map((p) => [p.id, p.today]));
    for (const m of MEMBERS as { id: string; bot: boolean; today: number }[]) expect(m.today).toBe(m.bot ? 0 : today.get(m.id));
  });

  live("has a member walk there once they have connected to the game, and gives them their place while they play", () => {
    interface Member { id: string; name: string; bot: boolean; played: boolean }
    const awake = (MEMBERS as Member[]).filter((m) => figureOf(m.name));
    const [bots, members] = [awake.filter((m) => m.bot), awake.filter((m) => !m.bot)];
    expect(members.length).toBeGreaterThan(2);
    const there = () => members.filter((m) => figureOf(m.name)).map((m) => m.id);
    for (const m of members) m.played = false;
    placeAll();
    expect(there()).toEqual([]);
    expect(bots.every((m) => figureOf(m.name))).toBe(true);
    const [first] = members;
    if (!first) return;
    // Coming in counts from then on; they are back in the world once they leave.
    plays(new Set([first.id]));
    expect(there()).toEqual([]);
    plays(new Set());
    expect(there()).toEqual([first.id]);
    for (const m of members) m.played = true;
    placeAll();
    expect(there()).toHaveLength(members.length);
  });

  live("knows nothing of the host until it is told", () => {
    expect(MACHINE).toMatchObject({ known: false, cpu: null, memory: null, temperature: null });
    expect(tips("La chaudière").join()).toContain("inconnu");
  });

  live("counts a tool it uses, and hangs the file it makes", () => {
    const uses = () => (TOOLS as [string, number][]).find(([tool]) => tool === "makeFile")?.[1] ?? 0;
    const before = uses();
    const room = server().channels[0]?.id;
    play("tool", { at: new Date(NOW + 1000).toISOString(), tool: "makeFile", file: "nouveau.pdf", room });
    expect(uses()).toBe(before + 1);
    expect((FILES as string[]).at(-1)).toBe("nouveau.pdf");
    expect(tips("La table des ordres").join()).toContain("fichiers créés");
    play("tool", { at: new Date(NOW - 1000).toISOString(), tool: "makeFile", file: null, room });
    expect(uses()).toBe(before + 1);
    // In a DM, it is only told to who may read it: the site doesn't count it.
    const web = SEEN.web;
    for (const tool of ["makeFile", "searchWeb"]) play("tool", { at: new Date(NOW + 2000).toISOString(), tool, file: null, room: null });
    expect([uses(), SEEN.web]).toEqual([before + 1, web]);
  });

  live("says a new version is on its way", () => {
    const lamp = () => (HEALTH as [string, string][])[0]?.[1];
    play("deploy", { at: new Date(NOW).toISOString(), version: "Mirys", step: "pulled" });
    expect(lamp()).toBe("connecté");
    play("deploy", { at: new Date(NOW).toISOString(), version: "Mirys", step: "restarting" });
    expect(lamp()).toBe("déconnecté, il redémarre");
    expect(tips("La console du Mécano").join()).toContain("déconnecté, il redémarre");
    // One that came by before you did is no news.
    const told = () => built.written.filter((t) => t.startsWith("Mise à jour"));
    expect(told()).toEqual([]);
    play("deploy", { at: new Date().toISOString(), version: "Mirys", step: "failed" });
    expect(told()).toEqual(["Mise à jour : le nouveau site n'a pas démarré, l'ancien reste"]);
  });

  // Its sky is laid over the hour's, which has more to it since the new light: one missing colour stopped the game.
  for (const way of ["run", "fail", "outage"]) {
    live(`plays an update to its end: ${way}`, () => {
      const { mode } = DEP as { mode: string | null };
      expect(mode).toBeNull();
      if (way === "outage") deployStart(way);
      else (UPDATE as { start: ((mode: string) => void) | null }).start?.(way);
      deployTick(0.1);
      let played = 0;
      for (; (DEP as { mode: string | null }).mode && played < 120; played += 0.1) {
        stepMovers(0.1);
        deployTick(0.1);
      }
      expect(played).toBeGreaterThan(20);
      expect(played).toBeLessThan(120);
    });
  }

  live("moves people to the voice channel they are in", () => {
    const [room] = VOICE as [string, string[], number, string][];
    play("voiceRooms", { at: new Date(NOW).toISOString(), rooms: [{ channelId: room?.[3], members: [idOf("Membre 40")] }] });
    expect(room?.[1]).toEqual(["Membre 40"]);
    expect((VOICE as [string, string[]][]).slice(1).flatMap((v) => v[1])).toEqual([]);
  });

  live("buries what the site says was removed, and only that", () => {
    const { graves } = server();
    const removed = graves.days.reduce((n, d) => n + d.count, 0);
    expect([(GY_PLOTS as unknown[]).length, GY_VAULTS, GY_PITS]).toEqual([GRAVE_PLACES.stones, GRAVE_PLACES.vaults, GRAVE_PLACES.pits]);
    GY.key = null;
    gySync();
    expect(GY.n).toMatchObject({ dead: removed, yard: GRAVE_PLACES.stones, old: removed - GRAVE_PLACES.stones, merged: graves.merges.done, wait: graves.waiting });
    // More merges and pits than places: the last one says how many it stands for.
    expect(tips("Le caveau des fusions").join()).toContain(`Et ${String(graves.merges.done - 9)} autres fusions`);
    expect(tips("Le coin du fossoyeur").join()).toContain(`Et ${String(graves.waiting - 5)} autres fosses`);
    const tree = grTree() as { n: number; days: { d: string; n: number }[] }[];
    expect(tree.reduce((n, m) => n + m.n, 0)).toBe(removed);
    expect(tree[0]?.days[0]).toEqual({ d: graves.days.at(-1)?.day, n: graves.days.at(-1)?.count });

    const grave = { id: "00000000-0000-4000-8000-0000000000aa", op: "delete", status: "done", run: "nightly", at: new Date(NOW + 2000).toISOString(), ref: "ZZZZZZ", memberId: idOf("Membre 3"), drawer: server().drawers[0]?.key, reason: null, merged: [] };
    const tidy = { at: grave.at, op: "delete", memberId: "100000000000000000", to: null, ref: grave.ref, drawer: grave.drawer, grave };
    // No shelf here for that dossier: the stone comes at once. Told twice, it is still one.
    play("tidy", tidy);
    play("tidy", tidy);
    gySync();
    expect((GY.n as { dead?: number }).dead).toBe(removed + 1);
    const stone = tips("Le cimetière des fragments").find((t) => t.includes("ZZZZZZ"));
    expect(stone).toContain("Retiré");
    expect(stone).not.toContain("Raison");
    expect((BURIED as WorldSnapshot["graves"]).days.at(-1)?.day).toBe("2026-12-29");
    expect((grDay({ d: "2026-12-29", n: 1 }) as { word?: string }).word).toBeTruthy();
  });
});
