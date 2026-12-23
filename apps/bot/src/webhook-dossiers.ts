import type { Database } from "@archive-9/db";
import { isWebhookDossier, markWebhook, recordEvent, unverifiedBots, webhookDossierWeight, forgetMember } from "@archive-9/db";
import type { Logger } from "pino";
import { isWebhookId } from "./webhooks.ts";

export interface WebhookDeps {
  db: Database;
  log: Logger;
  selfId: string;
  fetchUser: (id: string) => Promise<unknown>;
  isUnit: (id: string) => boolean;
  /** The units forget the names too, as for /oublie-moi. */
  forgetNames: (names: (string | null | undefined)[]) => Promise<void>;
}

/** Marks the dossiers whose ID Discord does not know as an account, once per start. Returns how many. */
export async function markWebhookDossiers(deps: WebhookDeps): Promise<number> {
  let marked = 0;
  for (const id of await unverifiedBots(deps.db)) {
    if (id === deps.selfId || deps.isUnit(id)) continue;
    if ((await isWebhookId(deps.fetchUser, id)) === true) {
      await markWebhook(deps.db, id);
      marked += 1;
    }
  }
  if (marked) deps.log.info({ marked }, "webhook dossiers marked");
  return marked;
}

export type WebhookDeleteResult = { ok: true; messages: number; facts: number; elsewhere: number } | { ok: false; reason: string };

/** Deletes a webhook's dossier. It asks Discord again first, so a real account is never erased this way. */
export async function deleteWebhookDossier(deps: WebhookDeps, memberId: string, requesterId: string, requesterName: string): Promise<WebhookDeleteResult> {
  if (!(await isWebhookDossier(deps.db, memberId))) return { ok: false, reason: "ce dossier n'est pas celui d'un webhook" };
  if (memberId === deps.selfId || deps.isUnit(memberId)) return { ok: false, reason: "ce dossier n'est pas celui d'un webhook" };
  if ((await isWebhookId(deps.fetchUser, memberId)) !== true) return { ok: false, reason: "Discord ne confirme pas que c'est un webhook" };
  const { username, displayName, ...weight } = await webhookDossierWeight(deps.db, memberId);
  await forgetMember(deps.db, memberId, { webhook: true });
  await deps.forgetNames([username, displayName]).catch((err: unknown) => {
    deps.log.warn({ err }, "units still name a deleted webhook dossier");
  });
  const name = displayName ?? username ?? "un webhook";
  await recordEvent(deps.db, {
    kind: "access",
    summary: `Dossier de ${name} supprimé par ${requesterName} : c'était un webhook, ${String(weight.messages)} messages et ${String(weight.facts)} fragments effacés${weight.elsewhere ? ` (dont ${String(weight.elsewhere)} écrits dans d'autres dossiers)` : ""}.`,
    data: { webhookDossier: memberId, ...weight, by: requesterId },
    adminOnly: false,
  });
  deps.log.info({ memberId, ...weight }, "webhook dossier deleted");
  return { ok: true, ...weight };
}
