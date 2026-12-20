// The six steps of a pass, for « En attente »: the one running now, and what the next one will do.
import { TIME_ZONE } from "./format.ts";
import type { PassStep, PassStepDone, WaitingView } from "./waiting-types.ts";

export const MIN = 60_000;
/** How long « En attente » keeps a finished analysis on screen: the page's refresh period. */
export const ANALYSIS_DONE_SHOWN_MS = 15_000;
export const hm = (t: string | number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
export const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${String(h)} h ${String(m).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
export const pl = (n: number, w: string) => `${String(n)} ${w}${n > 1 ? "s" : ""}`;

export const STEPS: readonly [PassStep, string][] = [
  ["purge", "MÉNAGE"],
  ["vecteurs", "VECTEURS"],
  ["résumés", "RÉSUMÉS"],
  ["analyse", "ANALYSE"],
  ["réflexion", "RÉFLEXION"],
  ["rangement", "RANGEMENT"],
];

/** done: it ran; on: running; todo: to come; wait: held; skip: nothing to do or not this pass. */
export interface StepView {
  state: "done" | "on" | "todo" | "wait" | "skip";
  tag: string;
  note: string;
}
export type StepRow = Record<PassStep, StepView>;

const NOT_THIS: StepView = { state: "skip", tag: "PAS CE TOUR", note: "" };
const NOTHING: StepView = { state: "skip", tag: "RIEN À FAIRE", note: "" };
/** Steps that run only now and then; the others run whenever they have work. */
const TIMED = new Set<PassStep>(["purge", "réflexion", "rangement"]);
const REFLECTION = { midday: "réflexion de midi", evening: "réflexion du soir" };

/** « 1 S », « 38 S », « 1 MIN 02 » */
export function took(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${String(s)} S` : `${String(Math.floor(s / 60))} MIN ${String(s % 60).padStart(2, "0")}`;
}

function doneView(step: PassStep, d: PassStepDone): StepView {
  if (d.held === "pause") return { state: "wait", tag: "EN PAUSE", note: "" };
  if (d.held === "catchup") return { state: "wait", tag: "PASSÉE", note: "le rattrapage tient l'analyse" };
  if (!d.note) return { state: "skip", tag: step === "analyse" ? "RIEN DE PRÊT" : "RIEN À FAIRE", note: "" };
  return { state: "done", tag: took(d.ms), note: d.note };
}

/** The pass running now: what each step did, the one running, and those to come. Null between passes. */
export function currentRow(view: WaitingView, now: number): StepRow | null {
  const pass = view.pass;
  const step = view.step as PassStep | null;
  if (!pass || !step) return null;
  const at = STEPS.findIndex(([s]) => s === step);
  const since = view.stepSince ? new Date(view.stepSince).getTime() : now;
  const packet = view.analysis?.packet ?? null;
  const row = {} as StepRow;
  STEPS.forEach(([s], i) => {
    const done = pass.steps[s];
    if (i === at) {
      const note =
        s === "analyse" ? (packet ? `paquet ${String(packet.index)} sur ${String(packet.of)}, ${pl(packet.messages, "message")}` : "je prépare les paquets") : s === "réflexion" && pass.reflection ? REFLECTION[pass.reflection] : s === "rangement" ? pl(view.tidy.items.length, "dossier") : "";
      row[s] = { state: "on", tag: dur(now - since), note };
    } else if (done) row[s] = doneView(s, done);
    else if (i < at) row[s] = TIMED.has(s) ? NOT_THIS : NOTHING;
    else if (s === "réflexion") row[s] = pass.reflection ? { state: "todo", tag: "ENSUITE", note: REFLECTION[pass.reflection] } : NOT_THIS;
    else if (s === "rangement") row[s] = pass.reflection === "evening" ? { state: "todo", tag: "ENSUITE", note: pl(view.tidy.items.length, "dossier") } : NOT_THIS;
    else if (s === "analyse") row[s] = view.conversations.length ? { state: "todo", tag: "ENSUITE", note: "" } : NOTHING;
    else row[s] = NOTHING;
  });
  return row;
}

/** What the next pass will do, from the queues as they stand. */
export function nextRow(view: WaitingView, next: number, reads: { messages: number; conversations: number }, catchUpEnd: number | null): StepRow {
  const purgeAt = view.purgeAt ? new Date(view.purgeAt).getTime() : null;
  const pauseUntil = view.pause ? new Date(view.pause.until).getTime() : null;
  const reflectionAt = view.reflection.at ? new Date(view.reflection.at).getTime() : null;
  const eveningAt = view.reflection.eveningAt ? new Date(view.reflection.eveningAt).getTime() : null;
  const kind = view.reflection.kind;
  const hours = String(view.rules.purgeEveryMs / (60 * MIN));
  const redo = view.redo;
  const fixes = (r: { corrected: number; removed: number }) => [r.corrected ? `${pl(r.corrected, "fragment")} corrigé${r.corrected > 1 ? "s" : ""}` : "", r.removed ? `${pl(r.removed, "fragment")} retiré${r.removed > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  return {
    purge: purgeAt === next ? { state: "todo", tag: "À FAIRE", note: "propositions et suivis expirés" } : { ...NOT_THIS, note: purgeAt === null ? `toutes les ${hours} h` : `toutes les ${hours} h, vers ${hm(purgeAt)}` },
    vecteurs: view.vectors === null ? { ...NOTHING, note: "pas de recherche par le sens" } : view.vectors ? { state: "todo", tag: "À FAIRE", note: `${String(Math.min(view.rules.embedBatch, view.vectors))} sur ${pl(view.vectors, "fragment")}` } : { ...NOTHING, note: "tout est indexé" },
    résumés: redo.length === 1 && redo[0] ? { state: "todo", tag: "À FAIRE", note: `rapport de ${redo[0].name} à relire : ${fixes(redo[0])}` } : redo.length ? { state: "todo", tag: "À FAIRE", note: `${pl(redo.length, "rapport")} à relire` } : NOTHING,
    analyse:
      pauseUntil !== null && pauseUntil > next
        ? { state: "wait", tag: "EN PAUSE", note: `jusqu'à ${hm(pauseUntil)}` }
        : catchUpEnd !== null && view.conversations.length
          ? { state: "wait", tag: "APRÈS LE RATTRAPAGE", note: catchUpEnd > next ? `vers ${hm(catchUpEnd)}` : "" }
          : reads.messages
            ? { state: "todo", tag: "À FAIRE", note: `${pl(reads.messages, "message")}, ${pl(reads.conversations, "conversation")}` }
            : view.conversations.length
              ? { state: "skip", tag: "RIEN DE PRÊT", note: "les conversations ne sont pas finies" }
              : NOTHING,
    réflexion: reflectionAt === next && kind ? { state: "todo", tag: "À FAIRE", note: REFLECTION[kind] } : { ...NOT_THIS, note: reflectionAt !== null && kind ? `${REFLECTION[kind]} à ${hm(reflectionAt)}` : "" },
    rangement: eveningAt === next ? { state: "todo", tag: "ENSUITE", note: pl(view.tidy.items.length, "dossier") } : { ...NOT_THIS, note: "juste après la réflexion du soir" },
  };
}
