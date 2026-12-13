import type { HealthReport } from "@archive-9/db";

const TASKS: Record<string, string> = {
  triage: "tri",
  reply: "réponses",
  analysis: "analyse",
  reflection: "réflexion",
  vision: "images",
  embedding: "index par le sens",
  voice: "voix",
  web: "recherche web",
};

/** Its health as plain lines, for the evening reflection and its investigation. */
export function formatHealth(report: HealthReport, resting: { id: string; reason: string }[], timeZone: string, chains: { task: string; models: string[] }[] = []): string {
  const at = (d: Date) => d.toLocaleString("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" });
  const tasks = report.byTask
    .filter((t) => t.calls > 0)
    .map((t) => `- ${TASKS[t.task] ?? t.task} : ${String(t.calls)} appels, ${String(t.errors)} erreurs, ${String(t.fallbacks)} réussis en secours, ${t.costUsd.toFixed(3)} $${t.medianMs ? `, ${(t.medianMs / 1000).toFixed(1)} s en médiane` : ""}`);
  const errors = report.errors.map(
    (e) => `- ${TASKS[e.task] ?? e.task} · ${e.model} : « ${e.error} » ×${String(e.count)} (${at(e.from)}${e.to > e.from ? `–${at(e.to)}` : ""})${e.recovered ? ", réussi ensuite" : ", pas encore réussi depuis"}`,
  );
  const decided = Object.entries(report.decisions).map(([outcome, n]) => `${outcome} ${String(n)}`).join(", ");
  return [
    "### Appels d'IA",
    tasks.join("\n") || "(aucun)",
    "### Erreurs regroupées",
    errors.join("\n") || "(aucune)",
    `### Décisions\n${decided || "(aucune)"}`,
    ...(chains.length ? ["### Mes routes de modèles (le premier d'abord, puis ses secours)", chains.map((c) => `- ${TASKS[c.task] ?? c.task} : ${c.models.join(" → ") || "(aucun)"}`).join("\n")] : []),
    `### En ce moment\n${resting.length ? `Modèles en pause : ${resting.map((r) => `${r.id} (${r.reason})`).join(", ")}` : "Aucun modèle en pause"}. ${String(report.pendingMessages)} messages pas encore analysés.`,
  ].join("\n");
}
