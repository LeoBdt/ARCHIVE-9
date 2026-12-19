/**
 * What a tidy did, counted the same way everywhere (the journal, le direct, the database):
 * fragments really gone (a merge of 3 takes 2 away), moved, rewritten, and what waits for an admin.
 */
export interface TidyTally {
  /** Fragments gone: merged into another, or deleted. */
  removed: number;
  merges: number;
  deletes: number;
  moved: number;
  rewritten: number;
  drawers: number;
  /** Lines added to cards, and taken off. */
  lines: number;
  linesRemoved: number;
  /** Merges and deletions waiting for an admin (dry run). */
  waiting: number;
  dismissed: number;
  failed: number;
  /** Every row, whatever its kind and status. */
  operations: number;
}

/** One tidy row: its kind, its status, and for a merge how many fragments it folded into the kept one. */
export interface TidyRow {
  op: string;
  status: string;
  merged: number;
}

const DONE = new Set(["done", "applied"]);

export function tallyTidy(rows: readonly TidyRow[]): TidyTally {
  const t: TidyTally = { removed: 0, merges: 0, deletes: 0, moved: 0, rewritten: 0, drawers: 0, lines: 0, linesRemoved: 0, waiting: 0, dismissed: 0, failed: 0, operations: rows.length };
  for (const r of rows) {
    if (r.status === "planned") t.waiting += 1;
    else if (r.status === "dismissed") t.dismissed += 1;
    else if (r.status === "failed") t.failed += 1;
    if (!DONE.has(r.status)) continue;
    if (r.op === "merge") {
      t.merges += 1;
      t.removed += r.merged;
    } else if (r.op === "delete") {
      t.deletes += 1;
      t.removed += 1;
    } else if (r.op === "move") t.moved += 1;
    else if (r.op === "rewrite") t.rewritten += 1;
    else if (r.op === "drawer") t.drawers += 1;
    else if (r.op === "field_add") t.lines += 1;
    else if (r.op === "field_remove") t.linesRemoved += 1;
  }
  return t;
}

/** « 12 fragments en moins, 3 changés de tiroir, 2 réécrits », or « rien à changer ». */
export function tidyWords(t: TidyTally): string {
  const s = (n: number) => (n > 1 ? "s" : "");
  return (
    [
      t.removed ? `${String(t.removed)} fragment${s(t.removed)} en moins` : "",
      t.moved ? `${String(t.moved)} changé${s(t.moved)} de tiroir` : "",
      t.rewritten ? `${String(t.rewritten)} réécrit${s(t.rewritten)}` : "",
      t.drawers ? `${String(t.drawers)} tiroir${s(t.drawers)} ouvert${s(t.drawers)}` : "",
      t.lines ? `${String(t.lines)} ligne${s(t.lines)} ajoutée${s(t.lines)} aux cartes` : "",
      t.linesRemoved ? `${String(t.linesRemoved)} ligne${s(t.linesRemoved)} retirée${s(t.linesRemoved)} des cartes` : "",
      t.waiting ? `${String(t.waiting)} en attente d'un admin` : "",
    ]
      .filter(Boolean)
      .join(", ") || "rien à changer"
  );
}
