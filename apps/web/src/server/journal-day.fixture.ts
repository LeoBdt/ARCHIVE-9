import type { JournalRows } from "@archive-9/db";
import type { buildJournal, JournalContext, journalList } from "./journal.ts";

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];
type Operation = JournalRows["operations"][number];

/**
 * A busy day, made up but shaped like the real ones (20/12: ~950 runs, mostly the pass):
 * every kind of row the journal puts together, with the same seed every time.
 */
export function busyDay(): JournalRows {
  let seed = 42;
  const rnd = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)] as T;
  const from = Date.parse("2026-12-19T23:00:00Z");
  const time = (minute: number) => new Date(from + minute * 60_000 + Math.floor(rnd() * 50_000));
  const people = ["Nico", "Tom", "Léo", "Bluzzi", "Onirez", "Max", "Lina", "Sam"].map((name, i) => ({ id: `4000000000000000${String(10 + i)}`, name }));
  const channels = ["200000000000000001", "200000000000000002", "200000000000000003"];
  const guild = "100000000000000001";
  const ref = (n: number) => `K${String(n).padStart(5, "0")}`;

  const usage: Usage[] = [];
  const decisions: Decision[] = [];
  const operations: Operation[] = [];
  const facts: JournalRows["facts"] = [];
  const removed: JournalRows["removed"] = [];
  const events: JournalRows["events"] = [];
  let n = 0;
  const call = (runId: string, task: string, at: Date, over: Partial<Usage> = {}): Usage => {
    const onPass = rnd() < 0.8;
    const fallback = !onPass && rnd() < 0.3;
    const u = {
      id: `u${String(++n)}`,
      runId,
      task,
      provider: onPass ? "gateway" : "openrouter",
      model: onPass ? "deepseek/deepseek-v4.1-flash-1214" : "deepseek/deepseek-v4.1-flash",
      servedModel: null,
      upstreamProvider: onPass ? null : pick(["deepinfra", "novita", null]),
      fallbackReason: fallback ? `gateway:deepseek/deepseek-v4.1-flash-1214 ${pick(["pass_window", "pass_month"])}` : null,
      inputTokens: 1000 + Math.floor(rnd() * 12_000),
      cachedInputTokens: Math.floor(rnd() * 9000),
      outputTokens: 50 + Math.floor(rnd() * 900),
      reasoningTokens: Math.floor(rnd() * 40),
      costUsd: onPass ? 0 : Math.round(rnd() * 1e6) / 1e8,
      costSource: onPass ? "token-pass" : pick(["openrouter", "estimate"]),
      passUsd: onPass ? Math.round(rnd() * 1e5) / 1e6 : null,
      passDebitUsd: onPass ? Math.round(rnd() * 1e4) / 1e6 : null,
      passExact: onPass ? rnd() < 0.9 : null,
      durationMs: 300 + Math.floor(rnd() * 9000),
      status: rnd() < 0.03 ? "error" : "ok",
      error: null,
      detail: null,
      replyMessageIds: null,
      version: "1.42.0",
      createdAt: at,
      ...over,
    } as Usage;
    if (u.status !== "ok") u.error ??= "AI_APICallError: upstream timed out";
    usage.push(u);
    return u;
  };
  const decision = (runId: string | null, at: Date, over: Partial<Decision> = {}): Decision => {
    const who = pick(people);
    const d: Decision = {
      id: `d${String(decisions.length + 1)}`,
      runId,
      messageId: `30000000000000${String(1000 + decisions.length)}`,
      channelId: pick(channels),
      channelName: pick(["général", "jeux", null]),
      guildId: guild,
      authorId: who.id,
      authorName: who.name,
      authorAvatar: rnd() < 0.5 ? "abc" : null,
      outcome: "replied",
      reason: null,
      addressed: rnd() < 0.5,
      interest: Math.floor(rnd() * 10),
      content: `message ${String(decisions.length)} de <@${who.id}> dans <#${pick(channels)}>`,
      details: { sent: "Six." },
      askedAt: rnd() < 0.9 ? at : null,
      createdAt: at,
      ...over,
    };
    decisions.push(d);
    return d;
  };

  // The triage of every message read, most of them not for it.
  for (let i = 0; i < 760; i++) {
    const at = time(i * 1.8);
    const run = `t${String(i)}`;
    call(run, "triage", at);
    decision(run, at, { outcome: "ignored", reason: pick(["pas pour moi", "outside_agents", null]), details: { triage: { reason: "rien à dire", interest: 2, reasoning: rnd() < 0.3 ? "long raisonnement" : undefined } } as Decision["details"] });
  }
  // Replies: in a channel, in DM, by voice, with tools and web searches.
  for (let i = 0; i < 130; i++) {
    const at = time(i * 10.5);
    const run = `r${String(i)}`;
    if (rnd() < 0.8) call(run, "triage", at);
    if (rnd() < 0.15) call(run, "web", at, { detail: "météo lyon" });
    call(run, "reply", at, rnd() < 0.1 ? { status: "error", error: "AI_RetryError" } : {});
    if (rnd() < 0.1) call(run, "reply", at, { fallbackReason: rnd() < 0.5 ? "gateway:deepseek/deepseek-v4.1-flash-1214 pass_window" : "groq down" });
    const kind = rnd();
    decision(run, at, {
      guildId: kind < 0.1 ? null : guild,
      messageId: kind > 0.95 ? `voice:${String(i)}` : `30000000000000${String(5000 + i)}`,
      outcome: pick(["replied", "replied", "replied", "reacted", "silent"]),
      reason: rnd() < 0.3 ? "trop tard" : null,
      details: {
        sent: rnd() < 0.8 ? `réponse ${String(i)} à <@${pick(people).id}>` : undefined,
        context: rnd() < 0.5 ? ["il aime le padel", "il était au raid"] : undefined,
        reasoning: rnd() < 0.5 ? "je réponds parce que" : undefined,
        tools: rnd() < 0.3 ? [{ tool: pick(["searchWeb", "readPage", "myCode", "queryMyDatabase", "remember"]), input: { q: "x" }, output: "y" }] : undefined,
        triage: { reason: "adressé", interest: 8, transcript: "tout ce qu'il a lu ".repeat(40) },
        people: [{ id: "400000000000000011", name: "Tom", affinity: 0.5, trust: 0.5, feeling: "bien" }],
        skills: ["météo"],
        memory: { messages: 3, places: ["#jeux"], mood: "calme" },
      } as unknown as Decision["details"],
    });
  }
  // Decisions with no model call: paused, a reaction by rule.
  for (let i = 0; i < 25; i++) decision(null, time(i * 50), { outcome: pick(["reacted", "silent", "replied"]), reason: "en pause", details: null });

  // The analysis, every 20 minutes or so, its fragments, what it took back, the secrets it left out.
  for (let i = 0; i < 70; i++) {
    const at = time(i * 20);
    const run = `a${String(i)}`;
    const pieces = rnd() < 0.3 ? 3 : 1;
    for (let p = 0; p < pieces; p++) {
      const marks = [`${String(20 + Math.floor(rnd() * 180))} messages`, ...(p === 0 ? ["lu : conversations finies"] : []), ...(rnd() < 0.05 ? ["1 info écartée pour sécurité : mot de passe"] : []), ...(rnd() < 0.05 ? ["messages remis en attente, prochain essai à 14:05"] : [])];
      call(run, "analysis", new Date(at.getTime() + p * 20_000), { detail: marks.join(" · ") });
    }
    for (let f = 0; f < 6; f++) {
      const who = pick(people);
      facts.push({ id: `f${String(facts.length)}`, ref: ref(facts.length), memberId: who.id, memberName: who.name, drawer: pick(["Jeux", "Sport", "Travail"]), content: `fragment ${String(facts.length)} sur <@${who.id}>`, confidence: rnd(), nature: "fact", sourceMessageIds: [], reportedBy: null, createdAt: new Date(at.getTime() + 30_000), replaces: rnd() < 0.2 });
    }
    if (rnd() < 0.4) {
      const who = pick(people);
      removed.push({ id: `x${String(removed.length)}`, ref: ref(9000 + removed.length), memberId: who.id, memberName: who.name, content: "ne joue plus", deletedAt: new Date(at.getTime() + 40_000) });
    }
  }
  const op = (over: Partial<Operation>): Operation => {
    const who = pick(people);
    const o = {
      id: `o${String(operations.length)}`,
      memberId: who.id,
      memberName: who.name,
      factId: `f${String(operations.length)}`,
      ref: ref(5000 + operations.length),
      content: "un fragment",
      op: "move",
      status: "done",
      reason: "mieux rangé",
      details: { from: "jeux", to: "loisirs" },
      run: "nightly",
      createdAt: time(1300),
      decidedAt: null,
      decidedBy: null,
      decidedByName: null,
      createdInSpan: true,
      decidedInSpan: false,
      ...over,
    };
    operations.push(o);
    return o;
  };
  for (let i = 0; i < 70; i++) if (rnd() < 0.5) op({ run: "analysis", op: "delete", details: { before: "joue au padel" }, createdAt: time(i * 20 + 0.5) });

  // The evening tidy: one run per dossier, a few operations each.
  for (const [i, who] of people.entries()) {
    const at = time(1340 + i * 2);
    const run = `n${String(i)}`;
    call(run, "analysis", at, { detail: `rangement ${who.name}${rnd() < 0.3 ? " · partie 1 sur 2" : ""}` });
    if (rnd() < 0.3) call(run, "analysis", new Date(at.getTime() + 30_000), { detail: `rangement ${who.name}, partie 2 sur 2` });
    for (let k = 0; k < 12; k++) {
      const kind = pick(["move", "rewrite", "merge", "delete", "drawer", "field_add", "field_remove"]);
      op({
        memberId: who.id,
        memberName: who.name,
        op: kind,
        status: pick(["done", "done", "planned", "failed"]),
        details: (kind === "merge"
            ? { merged: [{ id: "m1", ref: ref(7000 + k), content: "pareil" }, { id: "m2", ref: ref(7100 + k), content: "pareil encore" }], after: "les deux" }
            : kind === "rewrite"
              ? { before: "avant", after: "après" }
              : kind === "drawer"
                ? { drawer: { label: "Cuisine" } }
                : kind.startsWith("field")
                  ? { field: { key: "sport", label: "Sport", after: "Escalade", refs: [ref(k)] } }
                  : { from: "jeux", to: "loisirs", before: "joue au padel" }) as Operation["details"],
        createdAt: new Date(at.getTime() + k * 1000),
      });
    }
  }
  // Summaries rewritten, with their card; rereads after a correction.
  for (const [i, who] of people.entries()) {
    const at = time(1380 + i);
    call(`s${String(i)}`, "analysis", at, { detail: `dossier ${who.id}` });
    op({ memberId: who.id, memberName: who.name, op: "field_set", run: "analysis", factId: null, ref: null, details: { field: { key: "city", label: "Ville", before: "Lyon", after: "Grenoble", refs: [ref(i)] } }, createdAt: new Date(at.getTime() + 2000) });
    if (i % 3 === 0) call(`v${String(i)}`, "analysis", time(600 + i), { detail: `relecture ${who.id} · ${pick(["gardé", "à refaire"])} · il a corrigé sa ville` });
  }
  // Cards corrected by hand, and planned operations decided today.
  op({ op: "field_set", run: "site", factId: null, ref: null, details: { field: { key: "city", label: "Ville", before: "Lyon", after: "Paris", by: people[0]?.id } }, createdAt: time(700) });
  op({ op: "field_hide", run: "site", factId: null, ref: null, reason: "", details: { field: { key: "age", label: "Âge", hidden: true, by: people[2]?.id } }, createdAt: time(710) });
  for (let i = 0; i < 6; i++) op({ op: pick(["merge", "delete"]), status: pick(["applied", "dismissed"]), details: { merged: [{ id: "q", ref: ref(8000 + i), content: "doublon" }], after: "fusionné", before: "vieux" }, createdAt: new Date(from - 86_400_000), createdInSpan: false, decidedAt: time(800 + i), decidedBy: people[2]?.id ?? null, decidedByName: "Léo", decidedInSpan: true });

  // Reflections: midday, the evening one after a failed try, with an inquiry first.
  call("m1", "reflection", time(780), { detail: "midday" });
  call("e1", "analysis", time(1320), { detail: "enquête : combien de raids" });
  call("e1", "reflection", time(1321), { detail: "evening · essai 1 sur 3 · nouvel essai", status: "error", error: "empty answer" });
  call("e1", "reflection", time(1323), { detail: "evening", status: "ok" });
  call("e2", "reflection", time(1000), { detail: "wake · essai 1 sur 3", status: "error", error: "x" });
  const state = (notes: string, mood = "calme") => ({ notes, mood, opinions: [`le padel ${notes}`], runningJokes: ["le raid"], resolutions: [] });
  const versions: JournalRows["versions"] = [
    { version: 41, label: 12.5, state: state("midi"), source: "midday", createdBy: null, details: { runId: "m1", why: [{ what: "humeur", why: "il fait beau" }] }, createdAt: time(781), previous: { label: 12, state: state("hier") } },
    { version: 42, label: 13, state: state("soir", "content"), source: "reflection", createdBy: null, details: { runId: "e1", why: [{ what: "le padel", why: "on a gagné" }] }, createdAt: time(1324), previous: { label: 12.5, state: state("midi") } },
  ];
  const verdicts: JournalRows["verdicts"] = [{ label: 13, who: "Nico", content: "trop gentil", verdict: "fair", why: "oui" }];

  // The status it picked, images and files, voice, the site's requests, release notes.
  call("st1", "reflection", time(900), { detail: "statut" });
  events.push({ id: "ev-status", kind: "status", memberId: null, memberName: null, summary: "Statut", data: { runId: "st1", before: "en veille", after: "au raid", why: "ça bouge" }, adminOnly: false, private: false, createdAt: time(901) });
  for (let i = 0; i < 15; i++) call(`im${String(i)}`, "vision", time(i * 90), { detail: rnd() < 0.5 ? `fichier notes-${String(i)}.pdf` : `image chat-${String(i)}.png` });
  for (let i = 0; i < 5; i++) call(`vo${String(i)}`, "voice", time(i * 200 + 5), { detail: rnd() < 0.5 ? "accueil de Tom" : null });
  for (const r of ["fact_edit", "skill_create", "mind_comment", "cleanup", "autre"]) call(`site-${r}`, "analysis", time(500), { detail: `site : ${r}` });
  call("cl1", "reflection", time(30), { detail: "changelog 1.42.0" });
  call("sl1", "reflection", time(31), { detail: "screen lines 1.42.0" });
  call("sk1", "reflection", time(400), { detail: "vérification de skill : météo" });
  call("w1", "web", time(410), { detail: "prix du padel" });
  call("fail1", "analysis", time(420), { detail: "site : fact_remove", status: "error", error: "down" });
  call("emb", "embedding", time(5));

  // Events of every kind, some for admins only, some private.
  const kinds = ["restart", "error", "budget", "bio", "avatar", "fragment_source_deleted", "access", "site_login", "screen_command", "note_answer", "command", "voice", "tidy", "catch_up", "costs"];
  for (let i = 0; i < 140; i++) {
    const kind = pick(kinds);
    const who = rnd() < 0.5 ? pick(people) : null;
    const data: Record<string, unknown> = {
      version: "1.42.0",
      previous: "1.41.0",
      error: rnd() < 0.5 ? "boom" : undefined,
      context: kind === "error" ? { where: "triage" } : undefined,
      before: "a",
      after: "b",
      why: "parce que",
      fragments: [{ ref: ref(i), content: "un fragment" }],
      channelId: pick(channels),
      by: rnd() < 0.3 ? people[2]?.id : undefined,
      answer: "oui",
      channel: "Vocal",
      reason: "il est arrivé",
    };
    if (kind === "costs") Object.assign(data, pick([{ pass: "pass_window", window: { startedAt: time(100).toISOString(), endsAt: time(400).toISOString(), usedUsd: 0.9, limitUsd: 1 }, fallback: "openrouter:deepseek/deepseek-v4.1-flash", tasks: ["reply", "triage"], until: time(400).toISOString() }, { back: "x", pausedAt: time(100).toISOString(), fallbacks: 3, fallbackCostUsd: 0.002 }, { alert: "window_80", usedUsd: 0.8, limitUsd: 1, endsAt: time(400).toISOString() }, { openrouterUsd: 0.12, countedUsd: 0.11, gapUsd: 0.01, balanceUsd: 4.2, pass: { vercelUsd: 0.3, countedUsd: 0.29, calls: 700 } }]));
    events.push({ id: `ev${String(i)}`, kind, memberId: who?.id ?? null, memberName: who?.name ?? null, summary: `${kind} ${String(i)}`, data, adminOnly: rnd() < 0.2, private: rnd() < 0.1, createdAt: time(i * 10) });
  }

  // Fragments learned outside the analysis, corrections, settings.
  for (let i = 0; i < 30; i++) {
    const who = pick(people);
    facts.push({ id: `g${String(i)}`, ref: ref(3000 + i), memberId: who.id, memberName: who.name, drawer: "Jeux", content: "corrigé sur le site", confidence: 0.8, nature: "fact", sourceMessageIds: [], reportedBy: null, createdAt: time(1000 + i * 3), replaces: i % 4 === 0 });
  }
  const corrections: JournalRows["corrections"] = Array.from({ length: 12 }, (_, i) => {
    const who = pick(people);
    return { id: `c${String(i)}`, ref: i % 5 ? ref(4000 + i) : null, factId: null, memberId: who.id, memberName: who.name, content: "habite à Lyon", newContent: i % 2 ? "habite à Grenoble" : null, reason: i % 3 ? "déménagé" : "", source: i % 2 ? "site" : "discord", by: i % 4 ? who.id : (people[2]?.id ?? null), byName: i % 4 ? who.name : "Léo", createdAt: time(1100 + i * 5) };
  });
  const settings: JournalRows["settings"] = [
    { id: "s1", key: "paused", before: false, after: true, changedBy: people[2]?.id ?? null, byName: "Léo", createdAt: time(300) },
    { id: "s2", key: "spontaneity", before: 2, after: 3, changedBy: null, byName: null, createdAt: time(301) },
    { id: "s3", key: "budgets", before: { reply: 1 }, after: { reply: 2, triage: 1 }, changedBy: people[2]?.id ?? null, byName: "Léo", createdAt: time(302) },
    { id: "s4", key: "unknown", before: 1, after: 2, changedBy: null, byName: null, createdAt: time(303) },
  ];
  // A reading of the pass every 5 minutes, from 5 hours before the day.
  const passReadings: JournalRows["passReadings"] = [];
  for (let m = -300; m < 1440; m += 5) {
    const takenAt = new Date(from + m * 60_000);
    const start = from + Math.floor((m + 300) / 300) * 300 * 60_000 - 300 * 60_000;
    passReadings.push({ takenAt, startedAt: m % 97 === 0 ? null : new Date(start), endsAt: new Date(start + 5 * 3_600_000), usedUsd: Math.round(rnd() * 100) / 100, limitUsd: 1 });
  }
  usage.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return { closed: new Map(), usage, decisions, events, settings, operations, facts, corrections, versions, verdicts, removed, passReadings };
}

/** Everything the journal makes of a busy day, for an admin and a member, in three timezones. Without `unit` and `origin`, added since. */
export function printDay(build: typeof buildJournal, list: typeof journalList): string {
  const rows = busyDay();
  const prints = [];
  for (const timezone of ["Europe/Paris", "UTC", undefined])
    for (const isAdmin of [true, false]) {
      const ctx: JournalContext = { viewer: { id: "400000000000000012", isAdmin }, open: new Set(["200000000000000001", "200000000000000002"]), channelNames: new Map([["200000000000000001", "général"]]), names: new Map([["400000000000000010", "Nico"]]), timezone };
      const b = build(rows, ctx);
      prints.push({ affairs: b.affairs, list: list(b.affairs), usageIds: [...b.usageIds], raw: [...b.rawAllowed] });
    }
  return JSON.stringify(prints, (key, value: unknown) => (key === "unit" || key === "origin" ? undefined : value));
}
