import { randomUUID } from "node:crypto";
import { planDossierTidy, tidyChunks } from "@archive-9/ai";
import { fragmentCode, LEARNING_NOTES } from "@archive-9/core";
import {
  createCategory,
  deleteFact,
  dossierFacts,
  listCategories,
  lookalikePairs,
  markTidied,
  MAX_PERSONAL_CATEGORIES,
  memberNames,
  mergeFacts,
  moveFacts,
  notify,
  participantProfiles,
  recordAiUsage,
  recordFactOperation,
  rewriteFact,
  semanticPairs,
  vectorStoreReady,
  type FactOpRun,
} from "@archive-9/db";
import type { LearningDeps } from "./analyse.ts";

export interface TidyReport {
  dossiers: number;
  done: number;
  planned: number;
  costUsd: number;
}

/**
 * Rereads one dossier and cleans it: duplicates merged, noise deleted, wording fixed,
 * fragments moved, personal drawers opened. In dry run, merges and deletions only wait for
 * an admin. Every operation is logged in `fact_operations`.
 *
 * A big dossier goes in parts, one after the other: each part is planned on the dossier as the
 * previous ones left it. A part with no usable answer is cut in two and each half tried once;
 * one that still fails waits for the next evening. All the calls share a run ID: one affair
 * in the journal.
 */
export async function tidyDossier(deps: LearningDeps, memberId: string, run: FactOpRun): Promise<{ done: number; planned: number; costUsd: number }> {
  const { db, ai, log } = deps;
  const initial = await dossierFacts(db, memberId);
  const report = { done: 0, planned: 0, costUsd: 0 };
  if (initial.length < 2) {
    await markTidied(db, memberId);
    return report;
  }
  const [[person], drawers, lexical, reporterNames] = await Promise.all([
    participantProfiles(db, [memberId], 0),
    listCategories(db, memberId),
    lookalikePairs(db, memberId),
    memberNames(db, [...new Set(initial.flatMap((f) => (f.reportedBy ? [f.reportedBy] : [])))]),
  ]);
  if (!person) return report;
  const semantic = (await vectorStoreReady(db)) ? await semanticPairs(db, memberId) : [];
  const pairs = [...new Map([...lexical, ...semantic].map(([a, b]) => [`${a}:${b}`, [a, b] as [string, string]])).values()];
  // References stay the same across versions, IDs don't: parts and twins are kept by reference.
  // Numbers too are kept from the start, so a fragment has the same F code in every part.
  const refOf = new Map(initial.map((f) => [f.id, f.ref]));
  const rankOf = new Map(initial.map((f) => [f.ref, f.rank]));
  const twins = pairs.flatMap(([a, b]) => (refOf.get(a) && refOf.get(b) ? [[refOf.get(a) ?? "", refOf.get(b) ?? ""] as [string, string]] : []));

  const dryRun = deps.tidyDryRun();
  const op = (input: Parameters<typeof recordFactOperation>[1]) => recordFactOperation(db, input);
  const runId = randomUUID();
  const chunks = tidyChunks(initial, pairs);
  const queue = chunks.map((part, i) => ({ refs: new Set(part.map((f) => f.ref)), label: chunks.length > 1 ? `morceau ${String(i + 1)}/${String(chunks.length)}` : "", retry: true }));
  let room = Math.max(0, MAX_PERSONAL_CATEGORIES - drawers.filter((d) => d.memberId !== null).length);
  let first = true;
  const waiting = new Set<string>();

  while (queue.length > 0) {
    const item = queue.shift();
    if (!item) break;
    // A fragment born during the run waits for the next one (it has no number from the start),
    // and so does one an earlier part already planned to merge or delete in dry run.
    const facts = (first ? initial : await dossierFacts(db, memberId)).flatMap((f) => {
      const rank = rankOf.get(f.ref);
      return rank === undefined || waiting.has(f.ref) ? [] : [{ ...f, rank }];
    });
    first = false;
    const part = facts.filter((f) => item.refs.has(f.ref));
    if (part.length === 0) continue;
    const others = chunks.length > 1 ? facts.filter((f) => !item.refs.has(f.ref)) : [];
    const byRef = new Map(facts.map((f) => [f.ref, f]));
    const counts = new Map<string, number>();
    for (const f of facts) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
    const withName = (f: (typeof facts)[number]) => ({ ...f, reportedByName: f.reportedBy ? (reporterNames.get(f.reportedBy) ?? null) : null });
    const outcome = await planDossierTidy(ai, {
      name: person.name,
      isServer: person.isServer,
      summary: person.summary,
      facts: part.map(withName),
      others: others.map(withName),
      drawers: drawers.map((d) => ({ key: d.key, label: d.label, personal: d.memberId !== null, count: counts.get(d.key) ?? 0 })),
      room,
      lookalikes: twins.flatMap(([a, b]) => {
        const x = byRef.get(a);
        const y = byRef.get(b);
        return x && y && item.refs.has(a) && item.refs.has(b) ? [[x.id, y.id] as [string, string]] : [];
      }),
      timezone: deps.timezone,
    });
    report.costUsd += outcome.usage.reduce((sum, u) => sum + (u.costUsd ?? 0), 0);
    const halves = !outcome.plan && outcome.badOutput && item.retry && part.length >= 2 ? [part.slice(0, Math.ceil(part.length / 2)), part.slice(Math.ceil(part.length / 2))] : null;
    const detail = `rangement ${person.name}${item.label ? `, ${item.label}` : ""}`;
    await recordAiUsage(
      db,
      outcome.usage.map((u) => ({ ...u, runId, detail: u.status === "ok" ? detail : `${detail} · ${halves ? LEARNING_NOTES.cutInTwo : LEARNING_NOTES.tidyNextEvening}` })),
    );
    if (halves) {
      log.info({ memberId, fragments: part.length }, "tidy part cut in two after an unusable answer");
      queue.unshift(...halves.map((h, i) => ({ refs: new Set(h.map((f) => f.ref)), label: `${item.label ? `${item.label}, ` : ""}moitié ${String(i + 1)}/2`, retry: false })));
      continue;
    }
    if (!outcome.plan) continue;

    const byId = new Map(facts.map((f) => [f.id, f]));
    const label = (id: string) => {
      const f = byId.get(id);
      return f ? { ref: f.ref, content: f.content } : { ref: "?", content: "" };
    };
    const plan = outcome.plan;
    for (const d of plan.drawers) {
      const created = await createCategory(db, { label: d.label, reason: d.why, factIds: d.factIds, memberId });
      if (!created.ok) {
        log.info({ memberId, label: d.label, reason: created.reason }, "personal drawer refused");
        continue;
      }
      await op({ memberId, factId: null, op: "drawer", status: "done", reason: d.why, details: { drawer: { key: created.key, label: d.label }, merged: d.factIds.map((id) => ({ id, ...label(id) })) }, run });
      report.done += 1;
      room = Math.max(0, room - 1);
    }
    for (const m of plan.moves) {
      const moved = await moveFacts(db, [m.factId], m.to);
      if (!moved) continue;
      await op({ memberId, factId: m.factId, op: "move", status: "done", reason: m.why, details: { from: byId.get(m.factId)?.category ?? "", to: m.to }, run });
      report.done += 1;
    }
    for (const r of plan.rewrites) {
      const newId = await rewriteFact(db, r.factId, r.content);
      if (!newId) continue;
      await op({ memberId, factId: newId, op: "rewrite", status: "done", reason: r.why, details: { before: byId.get(r.factId)?.content ?? "", after: r.content }, run });
      report.done += 1;
    }
    for (const m of plan.merges) {
      const merged = m.removeIds.map((id) => ({ id, ...label(id) }));
      const details = { before: byId.get(m.keepId)?.content ?? "", after: m.content ?? byId.get(m.keepId)?.content ?? "", merged };
      if (dryRun) {
        for (const id of [m.keepId, ...m.removeIds]) waiting.add(label(id).ref);
        await op({ memberId, factId: m.keepId, op: "merge", status: "planned", reason: m.why, details, run });
        report.planned += 1;
        continue;
      }
      const newId = await mergeFacts(db, m.keepId, m.removeIds, m.content, "archive-9");
      if (!newId) continue;
      await op({ memberId, factId: newId, op: "merge", status: "done", reason: m.why, details, run });
      report.done += 1;
    }
    for (const d of plan.deletes) {
      const details = { before: byId.get(d.factId)?.content ?? "" };
      if (dryRun) {
        waiting.add(label(d.factId).ref);
        await op({ memberId, factId: d.factId, op: "delete", status: "planned", reason: d.why, details, run });
        report.planned += 1;
        continue;
      }
      if (!(await deleteFact(db, d.factId, "archive-9"))) continue;
      await op({ memberId, factId: d.factId, op: "delete", status: "done", reason: d.why, details, run });
      report.done += 1;
    }
  }
  await markTidied(db, memberId);
  if (report.done || report.planned) {
    log.info({ memberId, done: report.done, planned: report.planned, first: initial[0] ? fragmentCode(initial[0].rank) : null }, "dossier tidied");
  }
  return report;
}

/** Tidies several dossiers one after the other, within a budget. */
export async function tidyDossiers(deps: LearningDeps, memberIds: string[], run: FactOpRun, budgetUsd: number, onDossier?: (done: number, total: number) => Promise<void>): Promise<TidyReport> {
  const report: TidyReport = { dossiers: 0, done: 0, planned: 0, costUsd: 0 };
  for (const memberId of memberIds) {
    if (report.costUsd >= budgetUsd) break;
    try {
      const one = await tidyDossier(deps, memberId, run);
      report.dossiers += 1;
      report.done += one.done;
      report.planned += one.planned;
      report.costUsd += one.costUsd;
    } catch (err) {
      deps.log.warn({ err, memberId }, "dossier tidy failed");
    }
    await onDossier?.(report.dossiers, memberIds.length);
  }
  if (report.done || report.planned) await notify(deps.db, { type: "learned" });
  return report;
}
