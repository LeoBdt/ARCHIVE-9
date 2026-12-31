import { z } from "zod";

// What the graveyard keeps of a fragment: when it went, by which pass, out of whose dossier and why.

const id = z.string().regex(/^\d{17,20}$/);
const date = z.iso.datetime();

/** A fragment removed or merged into another, done or waiting for an admin: never what it said. `reason` is null when it would say it, or tell of a private place. */
export const grave = z.strictObject({
  id: z.uuid(),
  op: z.enum(["delete", "merge"]),
  status: z.enum(["done", "applied", "planned"]),
  run: z.enum(["nightly", "cleanup", "analysis", "site"]),
  at: date,
  ref: z.string(),
  memberId: id,
  drawer: z.string(),
  reason: z.string().nullable(),
  /** The fragments a merge took in. */
  merged: z.array(z.string()),
});
export type Grave = z.infer<typeof grave>;
/** The fragments removed on one day, newest first (GET /api/jeu/cimetiere/:day). */
export const gravesOfDay = z.strictObject({ day: z.iso.date(), graves: z.array(grave) });
export type GravesOfDay = z.infer<typeof gravesOfDay>;
