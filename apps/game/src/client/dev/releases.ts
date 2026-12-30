import { hash } from "../game/engine/boot.js";

// The versions of the made-up servers, as GET /api/versions gives them. The words are the design's.

/** Written in Paris time. */
const paris = (local: string) => new Date(local + (local < "2026-10-25" ? "+02:00" : "+01:00")).toISOString();

function release(kind: "core" | "site" | "screen", label: string, at: string, comment: string | null, items: [type: string, text: string][], commits: string[]) {
  const id = `${kind}-${label}`;
  const sha = (n: number) => hash(id + String(n)).toString(16).padStart(8, "0") + hash(String(n) + id).toString(16).padStart(8, "0");
  return { id, kind, label, sha: sha(0), comment, items: items.map(([type, text]) => ({ type, text })), commits: commits.map((title, i) => ({ sha: sha(1 + i), title })), createdAt: paris(at) };
}

/** Newest first. */
export const DESIGN_RELEASES = [
  release("core", "1.0", "2026-09-02T18:12:00", "Premier jour : je lis, je réponds, je garde en mémoire.", [["new", "Je réponds quand on me mentionne ou qu'on me répond."], ["new", "Je garde les messages et j'en tire des fragments, un dossier par membre."]], ["feat: first release"]),
  release("core", "1.4", "2026-09-19T21:40:00", null, [["new", "Je fais le tri de chaque message : ignoré, lu sans réponse, répondu ou réaction, avec la raison."], ["changed", "Dans la catégorie AGENTS je parle librement ; ailleurs seulement si on s'adresse à moi."]], ["feat(bot): triage decides on every message", "feat(bot): free speech in the AGENTS category"]),
  release("core", "2.0 « Basalte »", "2026-10-06T20:05:00", "Le rangement arrive.", [["new", "Le rangement du soir : je déplace, je fusionne et je retire des fragments."], ["new", "Deux réflexions par jour, à midi et le soir."], ["fixed", "Un message modifié n'était pas relu."]], ["feat(bot): the evening tidy", "feat(bot): two reflections a day", "fix(bot): edited messages are read again"]),
  release("site", "1.0", "2026-10-12T19:30:00", "Le site ouvre.", [["new", "L'accueil, les dossiers et le journal."]], ["feat(site): first pages"]),
  release("core", "2.3", "2026-10-21T22:18:00", null, [["new", "Les skills : chaque membre peut m'en apprendre."], ["new", "Je regarde les images qu'on me montre."]], ["feat(bot): skills taught by members", "feat(bot): vision"]),
  release("core", "2.7", "2026-11-04T18:47:00", null, [["new", "Je cherche sur le web quand il le faut et je cite mes sources."], ["changed", "Les plafonds de dépense du jour se règlent par tâche."], ["fixed", "Une réponse trop longue était coupée par Discord : je l'envoie en plusieurs messages."]], ["feat(bot): web search with sources", "feat(core): one daily cap per task", "fix(bot): long answers are split"]),
  release("core", "3.0 « Ambre »", "2026-11-18T21:02:00", "La mémoire par fragments, version 3.", [["new", "Chaque fragment a son identifiant stable, du type #K7QX3M."], ["new", "Les tiroirs personnels."], ["changed", "Je retrouve mes souvenirs par le sens, plus seulement par les mots."], ["removed", "Les anciennes références F ne servent plus."]], ["feat(core): stable fragment ids", "feat(core): personal drawers", "feat(core): recall by meaning", "chore(core): drop the F references"]),
  release("site", "2.0", "2026-11-23T17:25:00", "Le site passe au pixel art.", [["changed", "Une nouvelle navigation."], ["new", "La carte des relations."]], ["feat(site): pixel art interface", "feat(site): relations map"]),
  release("screen", "1.0", "2026-11-28T16:10:00", "Le direct s'allume.", [["new", "L'écran du bureau montre ce que je fais, en continu."]], ["feat(screen): the live screen"]),
  release("core", "3.2 « Ambre »", "2026-12-02T20:33:00", null, [["new", "Je fabrique des fichiers PDF à la demande."], ["fixed", "Une analyse vide ne bloque plus la passe : le paquet est recoupé en deux."]], ["feat(bot): PDF files on request", "fix(core): an empty analysis splits its packet"]),
  release("site", "2.6", "2026-12-06T22:41:00", null, [["new", "Le Journal technique."], ["new", "La page « En attente »."]], ["feat(site): the technical journal", "feat(site): the waiting page"]),
  release("screen", "1.4", "2026-12-08T19:15:00", null, [["new", "L'album « Mémoire vive »."], ["changed", "La nuit, l'écran baisse la lumière et coupe le son."]], ["feat(screen): the album", "feat(screen): night mode"]),
  release("core", "3.3 « Ambre »", "2026-12-11T21:50:00", null, [["new", "Le Token Pass paie une partie de mes appels."], ["changed", "L'analyse attend qu'une conversation soit calme avant de la lire."]], ["feat(core): Token Pass", "feat(core): the analysis waits for calm"]),
  release("screen", "1.6", "2026-12-16T18:05:00", null, [["new", "Les animations se règlent une par une."], ["fixed", "L'écran se reconnecte seul après une mise à jour."]], ["feat(screen): per-animation settings", "fix(screen): reconnect after an update"]),
  release("core", "3.4 « Ambre »", "2026-12-18T21:04:00", null, [["new", "J'accueille de vive voix ceux qui arrivent en vocal."], ["changed", "Seuls les mots de passe, les clés et les données bancaires restent hors de mes archives."], ["fixed", "Je ne me crois plus interpellé quand on parle de moi sans me parler."]], ["feat(bot): voice greeting", "feat(core): only secrets stay out of the archives", "fix(bot): being talked about is not being talked to"]),
  release("site", "2.8", "2026-12-19T23:12:00", null, [["new", "Le hub : une porte par lieu."], ["new", "La recherche."]], ["feat(site): the hub", "feat(site): search"]),
  release("site", "2.9", "2026-12-20T22:30:00", null, [["new", "L'onglet Royaume : le serveur en village de pixels, en direct."], ["changed", "Le journal s'ouvre plus vite."], ["fixed", "Les montants du pass affichent ce que l'abonnement a payé."]], ["feat(site): the Royaume tab", "perf(site): the journal asks for everything at once", "fix(site): pass amounts are what the subscription paid"]),
].reverse();
