// Every limit in the code, in one place: what it is, what it guards and where the number comes from.
// Each entry names the line that sets it; a test checks that line is still there.

export const LIMIT_AREAS = ["reply", "triage", "analysis", "memory", "dossiers", "investigation", "web", "files", "pace", "budgets", "skills", "team", "game", "gameData", "gameLive", "gameTrial", "discord"] as const;
export type LimitArea = (typeof LIMIT_AREAS)[number];

export const LIMIT_GUARDS = ["cost", "time", "context", "safety", "discord"] as const;
export type LimitGuard = (typeof LIMIT_GUARDS)[number];

/** bench: measured on a bench; prod: set after something went wrong in prod; eye: picked without data; imposed: Discord's or an API's; computed: worked out from a price or a quota. */
export const LIMIT_ORIGINS = ["bench", "prod", "eye", "imposed", "computed"] as const;
export type LimitOrigin = (typeof LIMIT_ORIGINS)[number];

export type LimitUnit = "" | "tokens" | "chars" | "lines" | "rows" | "results" | "s" | "min" | "h" | "days" | "KB" | "MB" | "pages" | "usd" | "%";

interface Words {
  name: string;
  why: string;
  reached: string;
}

export interface Limit {
  id: string;
  area: LimitArea;
  guards: LimitGuard;
  origin: LimitOrigin;
  /** One or more numbers, shown joined by " / ". */
  value: [number, LimitUnit][];
  /** The file, and the text in it that sets the number. */
  where: { file: string; code: string };
  fr: Words & { detail: string };
  en: Words;
}

export const LIMIT_LABELS = {
  area: {
    reply: ["Réponse", "Reply"],
    triage: ["Tri", "Triage"],
    analysis: ["Analyse", "Analysis"],
    memory: ["Mémoire", "Memory"],
    dossiers: ["Dossiers", "Dossiers"],
    investigation: ["Enquête", "Investigation"],
    web: ["Web", "Web"],
    files: ["Fichiers", "Files and images"],
    pace: ["Cadence", "Pace"],
    budgets: ["Budgets", "Budgets"],
    skills: ["Skills", "Skills"],
    team: ["Équipe", "Team"],
    game: ["Jeu", "Game"],
    gameData: ["Ce que le jeu lit", "What the game reads"],
    gameLive: ["Le direct du jeu", "The game, live"],
    gameTrial: ["Essai du jeu", "A trial of the game"],
    discord: ["Discord", "Discord"],
  },
  guards: {
    cost: ["Coût", "cost"],
    time: ["Temps", "time"],
    context: ["Contexte", "context"],
    safety: ["Sécurité", "safety"],
    discord: ["Discord", "Discord"],
  },
  origin: {
    bench: ["mesuré au banc", "measured on a bench"],
    prod: ["recalé sur la prod", "set after prod"],
    eye: ["à l'œil", "picked by eye"],
    imposed: ["imposé", "imposed"],
    computed: ["calculé", "worked out"],
  },
} as const satisfies Record<string, Record<string, readonly [string, string]>>;

const UNITS: Record<LimitUnit, [string, string]> = {
  "": ["", ""],
  tokens: ["tokens", "tokens"],
  chars: ["car.", "characters"],
  lines: ["lignes", "lines"],
  rows: ["lignes", "rows"],
  results: ["résultats", "results"],
  s: ["s", "s"],
  min: ["min", "min"],
  h: ["h", "h"],
  days: ["j", "days"],
  KB: ["Ko", "KB"],
  MB: ["Mo", "MB"],
  pages: ["pages", "pages"],
  usd: ["$", "$"],
  "%": ["%", "%"],
};

/** "200 lignes / 12 000 car.", or "200 lines / 12,000 characters". */
export function limitValue(limit: Limit, lang: "fr" | "en"): string {
  const format = new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: 2 });
  return limit.value
    .map(([n, unit]) => {
      const label = UNITS[unit][lang === "fr" ? 0 : 1];
      const number = format.format(n).replace(/\u202f/g, "\u00a0");
      return label ? `${number}\u00a0${label}` : number;
    })
    .join(" / ");
}

const at = (file: string, code: string) => ({ file, code });

export const LIMITS: Limit[] = [
  // Reply
  { id: "reply-steps", area: "reply", guards: "time", origin: "eye", value: [[6, ""]], where: at("packages/ai/src/reply.ts", "MAX_REPLY_STEPS = 6"),
    fr: { name: "Étapes par réponse", detail: "tours de modèle avant d'envoyer", why: "Chaque tour d'outil ajoute quelques secondes et un appel payé.", reached: "Le dernier tour ne peut plus qu'envoyer ou se taire, avec ce qu'il a trouvé." },
    en: { name: "Steps per reply", why: "Each tool round adds a few seconds and a paid call.", reached: "The last round may only send or stay silent, with what it found." } },
  { id: "reply-tokens", area: "reply", guards: "cost", origin: "eye", value: [[2000, "tokens"]], where: at("packages/ai/src/reply.ts", "maxOutputTokens: 2_000"),
    fr: { name: "Tokens écrits par tour", detail: "réponse en conversation", why: "Un message Discord fait 2 000 caractères au plus : écrire plus serait perdu.", reached: "L'appel s'arrête (fin : length) et le modèle suivant prend le relais." },
    en: { name: "Tokens written per round", why: "A Discord message holds 2,000 characters at most: writing more would be lost.", reached: "The call stops (fin : length) and the next model takes over." } },
  { id: "reply-target-chars", area: "reply", guards: "context", origin: "prod", value: [[1500, "chars"]], where: at("apps/bot/src/pipeline.ts", "targetMaxContentLength: 1_500"),
    fr: { name: "Message auquel il répond", detail: "lu dans le fil", why: "Les longs messages étaient coupés trop tôt en prod : le message visé est lu presque en entier.", reached: "La fin est coupée par « … »." },
    en: { name: "Message it replies to", why: "Long messages were cut too early in prod: the target is read almost whole.", reached: "The end is cut with \"…\"." } },
  { id: "reply-thread-chars", area: "reply", guards: "context", origin: "eye", value: [[300, "chars"]], where: at("apps/bot/src/pipeline.ts", "maxContentLength: 300"),
    fr: { name: "Autres messages du fil", detail: "chacun", why: "Le fil reste lisible sans gonfler le prompt.", reached: "Seul le début d'un long message est lu." },
    en: { name: "Other messages in the thread", why: "The thread stays readable without swelling the prompt.", reached: "Only the start of a long message is read." } },
  { id: "reply-short-memory", area: "reply", guards: "context", origin: "eye", value: [[6, "h"]], where: at("apps/bot/src/pipeline.ts", "SHORT_MEMORY_MS = 6 * 60 * 60_000"),
    fr: { name: "Mémoire courte du fil", detail: "messages repris d'avant", why: "Une conversation de la veille ne se mêle pas à celle du jour.", reached: "Il cherche dans ses archives." },
    en: { name: "Short memory of the thread", why: "Yesterday's conversation doesn't mix with today's.", reached: "It searches its archives." } },
  { id: "reply-archive-results", area: "reply", guards: "context", origin: "eye", value: [[12, "results"]], where: at("apps/bot/src/tools/memory.ts", "limit: 12"),
    fr: { name: "Résultats de searchArchives", detail: "par recherche", why: "Assez pour trouver, pas assez pour noyer le prompt.", reached: "Il reformule sa recherche." },
    en: { name: "searchArchives results", why: "Enough to find, not enough to drown the prompt.", reached: "It rephrases its search." } },
  { id: "reply-doc-chars", area: "reply", guards: "context", origin: "eye", value: [[2500, "chars"]], where: at("apps/bot/src/tools/memory.ts", "truncate(s.body, 2_500)"),
    fr: { name: "Section de doc lue par howIWork", detail: "3 sections au plus", why: "La doc entière ne tient pas dans une réponse.", reached: "La fin de la section est coupée ; il lit le code avec myCode." },
    en: { name: "Doc section read by howIWork", why: "The whole doc doesn't fit in a reply.", reached: "The end of the section is cut; it reads the code with myCode." } },
  { id: "reply-skills", area: "reply", guards: "context", origin: "eye", value: [[10, ""]], where: at("packages/core/src/skills.ts", "injected: 10"),
    fr: { name: "Skills ajoutées au prompt", detail: "déclenchées par un message", why: "Au-delà, les consignes se marchent dessus.", reached: "Les autres attendent un autre message." },
    en: { name: "Skills added to the prompt", why: "Past that, the rules step on each other.", reached: "The others wait for another message." } },
  { id: "reply-notes", area: "reply", guards: "context", origin: "eye", value: [[3, ""]], where: at("apps/bot/src/tools/memory.ts", "(await notesToday(ctx.db)) >= 3"),
    fr: { name: "Notes de carnet par jour", detail: "noteForCreator", why: "Le carnet reste lisible pour son créateur.", reached: "Il garde l'idée pour la réflexion du soir." },
    en: { name: "Notebook notes a day", why: "The notebook stays readable for its creator.", reached: "It keeps the idea for the evening reflection." } },

  // Triage
  { id: "triage-follow-up", area: "triage", guards: "context", origin: "eye", value: [[2, "min"]], where: at("apps/bot/src/units/desk.ts", "FOLLOW_UP_MS = 2 * 60_000"),
    fr: { name: "Suite d'échange sans mention", detail: "le 9 et ARCHIVE-1 à 8, tant que personne d'autre n'écrit", why: "Juste après une réponse, le message suivant de la même personne est sans doute pour lui.", reached: "Il faut le mentionner, le nommer ou lui répondre." },
    en: { name: "Follow-up without a mention", why: "Right after an answer, the same person's next message is probably for it (ARCHIVE-1 to 8 too).", reached: "It has to be mentioned, named or replied to." } },
  { id: "triage-tokens", area: "triage", guards: "cost", origin: "eye", value: [[2000, "tokens"]], where: at("packages/ai/src/triage.ts", "maxOutputTokens: 2_000"),
    fr: { name: "Tokens écrits par le tri", detail: "par passage", why: "Le tri répond en quelques lignes.", reached: "Le passage échoue et compte comme une erreur." },
    en: { name: "Tokens written by triage", why: "Triage answers in a few lines.", reached: "The pass fails and counts as an error." } },

  // Analysis
  { id: "analysis-tokens", area: "analysis", guards: "cost", origin: "bench", value: [[16000, "tokens"]], where: at("packages/ai/src/analysis.ts", "maxOutputTokens: 16_000"),
    fr: { name: "Tokens écrits par l'analyse", detail: "réflexion comprise, par paquet", why: "Sa réflexion compte dedans et aucun hébergeur ne la bride : 14 jours de prod, au plus 8 400 tokens de réflexion et 1 600 de réponse.", reached: "Le paquet est coupé en deux et chaque moitié réessayée une fois ; sinon ses messages repassent au prochain essai." },
    en: { name: "Tokens written by the analysis", why: "At most 8,400 + 1,600 in 14 days of prod.", reached: "Cut in two and tried again, else it waits." } },
  { id: "analysis-batch", area: "analysis", guards: "context", origin: "prod", value: [[8000, "tokens"]], where: at("packages/core/src/schedule.ts", "fullTokens: 8_000"),
    fr: { name: "Messages lus d'un coup", detail: "tokens estimés, par paquet d'analyse", why: "Un paquet de 120 messages en pèse 7 300 en médiane : les paquets courants ne changent pas, les gros sont coupés, là où la réflexion s'emballait.", reached: "Il fait un paquet de plus." },
    en: { name: "Messages read at once", why: "120 messages weigh 7,300 at the median: big packets are cut.", reached: "One more packet." } },
  { id: "analysis-wait", area: "analysis", guards: "time", origin: "prod", value: [[15, "min"], [1, "h"], [10, "min"]], where: at("packages/core/src/schedule.ts", "finishedAfterMs: 15 * MINUTE"),
    fr: { name: "Quand une conversation est lue", detail: "silence qui la finit / attente au plus / derniers messages laissés", why: "4 semaines de prod (lot 26) : 90 % des écarts entre deux messages d'un salon font moins de 15 min, 89 % moins de 10. Attendre 30 min ne recollerait qu'un quart des fils coupés et retarderait toutes les lectures.", reached: "Finie, elle est lue en entier ; au bout d'1 h, ou si elle remplit un paquet, ce qui a plus de 10 min." },
    en: { name: "When a conversation is read", why: "4 weeks of prod: 90 % of gaps under 15 min, 89 % under 10.", reached: "Read whole once quiet; after 1 h or a full packet, its settled part." } },
  { id: "analysis-early", area: "analysis", guards: "context", origin: "prod", value: [[8000, "tokens"]], where: at("packages/core/src/schedule.ts", "fullTokens: 8_000"),
    fr: { name: "Conversation lue sans attendre sa fin", detail: "tokens estimés, ses messages et les siens", why: "Un paquet entier : la conversation est lue d'un bloc plutôt que par petits bouts. 4 semaines de prod : 29 conversations l'ont rempli, en 24 min en médiane, 27 avant 1 h.", reached: "Il lit ce qui a plus de 10 min, le reste attend." },
    en: { name: "Conversation read before its end", why: "A full packet, read in one go: 29 in 4 weeks of prod, in 24 min at the median.", reached: "Its settled part is read." } },
  { id: "analysis-context", area: "analysis", guards: "context", origin: "prod", value: [[6, ""], [45, "min"]], where: at("apps/bot/src/learning/analyse.ts", "CONTEXT = { messages: 6, withinMs: 45 * 60_000 }"),
    fr: { name: "Messages déjà lus montrés avant une conversation", detail: "au plus / dans les minutes d'avant", why: "Après 15 à 45 min de silence, environ 30 % des messages répondent encore à un message d'avant la pause, 18 % au-delà : environ 300 tokens de plus, 15 fois par jour.", reached: "Les plus anciens ne sont pas montrés." },
    en: { name: "Earlier messages shown as context", why: "A third of messages after a 15 to 45 min pause answer one from before it.", reached: "Older ones are left out." } },
  { id: "analysis-done-shown", area: "analysis", guards: "time", origin: "computed", value: [[15, "s"]], where: at("apps/web/src/client/waiting-steps.ts", "ANALYSIS_DONE_SHOWN_MS = 15_000"),
    fr: { name: "Analyse finie, gardée à l'écran", detail: "page « En attente »", why: "La page se rafraîchit toutes les 15 s : une page ouverte au moment où l'analyse finit voit au moins un rafraîchissement avec la carte « terminé », au lieu de la voir disparaître entre deux.", reached: "La carte disparaît ; la lecture reste au Journal." },
    en: { name: "Finished analysis kept on screen", why: "The page refreshes every 15 s: an open page sees the « done » card at least once.", reached: "The card goes; the reading stays in the Journal." } },
  { id: "analysis-corrections", area: "analysis", guards: "context", origin: "prod", value: [[15, ""]], where: at("packages/db/src/repositories/learning.ts", "CORRECTIONS_IN_ANALYSIS = 15"),
    fr: { name: "Corrections relues par l'analyse", detail: "par personne", why: "47 corrections sur 33 dossiers au 19/12 : 600 tokens au plus.", reached: "Les plus vieilles peuvent être réapprises." },
    en: { name: "Corrections reread", why: "47 in prod.", reached: "Older ones may come back." } },
  // Memory
  { id: "tidy-tokens", area: "memory", guards: "cost", origin: "bench", value: [[16000, "tokens"]], where: at("packages/ai/src/tidy.ts", "maxOutputTokens: 16_000"),
    fr: { name: "Tokens écrits par le rangement", detail: "par morceau, sans réflexion", why: "Sans réflexion, la réponse fait au plus 2 800 tokens au banc : le plafond n'est qu'une sécurité.", reached: "Le morceau est coupé en deux et chaque moitié réessayée une fois, sinon il attend le prochain rangement." },
    en: { name: "Tokens written by tidying", why: "No reasoning: at most 2,800 on the bench.", reached: "Cut in two and tried again, else it waits." } },
  { id: "tidy-ops", area: "memory", guards: "cost", origin: "prod", value: [[20, ""], [10, ""], [10, ""], [10, ""], [2, ""]], where: at("packages/ai/src/tidy.ts", "TIDY_MAX = { moves: 20, rewrites: 10, merges: 10, deletes: 10, drawers: 2 }"),
    fr: { name: "Opérations par passe de rangement", detail: "déplacements / réécritures / fusions / suppressions / tiroirs", why: "Sans plafond dans le prompt, les gros dossiers remplissaient les 16 000 tokens et la réponse arrivait coupée.", reached: "Le reste attend le prochain passage." },
    en: { name: "Operations per tidy pass", why: "Uncapped, big dossiers filled 16,000 tokens and got cut.", reached: "The rest waits a pass." } },
  { id: "tidy-chunk", area: "memory", guards: "cost", origin: "bench", value: [[6000, "tokens"]], where: at("packages/ai/src/tidy.ts", "TIDY_CHUNK_TOKENS = 6_000"),
    fr: { name: "Fragments relus d'un coup", detail: "tokens estimés, rangement, par morceau", why: "Environ 120 fragments : au banc, chaque morceau répond, et un gros dossier en plusieurs morceaux reçoit plus d'opérations par soir.", reached: "Il fait un morceau de plus, tiroir par tiroir, les sosies ensemble." },
    en: { name: "Fragments reread at once", why: "About 120 fragments, all answered on the bench.", reached: "One more part, lookalikes together." } },
  { id: "reflection-tokens", area: "memory", guards: "cost", origin: "eye", value: [[8000, "tokens"]], where: at("packages/ai/src/reflection.ts", "maxOutputTokens: 8_000"),
    fr: { name: "Tokens écrits par une réflexion", detail: "midi ou soir", why: "Humeur, journal, avis, résolutions : ça tient large.", reached: "La réflexion échoue et réessaie." },
    en: { name: "Tokens written by a reflection", why: "Mood, journal, lists: room to spare.", reached: "It fails and retries." } },
  { id: "reflection-tries", area: "memory", guards: "time", origin: "prod", value: [[3, ""], [1, "h"]], where: at("apps/bot/src/learning/reflect.ts", "REFLECTION_TRIES = 3"),
    fr: { name: "Essais d'une réflexion illisible", detail: "tout de suite, puis report", why: "Le 18/12, une réponse illisible d'un coup et le même appel passé 1 h plus tard : un accident, pas le prompt. Trois essais coûtent au pire trois réflexions, et le rangement n'attend plus.", reached: "Elle revient 1 h plus tard ; le rangement du soir tourne sans elle." },
    en: { name: "Reflection tries", why: "18/12: one unreadable answer, fine an hour later.", reached: "Back in 1 h, the tidy runs anyway." } },
  { id: "summary-tokens", area: "memory", guards: "cost", origin: "bench", value: [[2000, "tokens"]], where: at("packages/ai/src/summary.ts", "maxOutputTokens: 2_000"),
    fr: { name: "Tokens d'un résumé de dossier", detail: "par membre, comme sa relecture", why: "Avec la carte, 822 au plus au banc du lot 20 (6 vrais dossiers).", reached: "Le résumé est refait plus tard." },
    en: { name: "Tokens of a dossier summary", why: "With its card, 822 at most.", reached: "Redone later." } },
  { id: "self-state-items", area: "memory", guards: "context", origin: "eye", value: [[10, ""]], where: at("packages/core/src/self-state.ts", "maxItems: 10"),
    fr: { name: "Éléments par liste de son état", detail: "avis, blagues, résolutions", why: "Son état est relu à chaque réponse : il doit rester court.", reached: "Le plus ancien s'en va." },
    en: { name: "Items per list of its state", why: "Read at every reply: kept short.", reached: "The oldest goes." } },
  { id: "self-state-changes", area: "memory", guards: "safety", origin: "eye", value: [[2, ""]], where: at("packages/core/src/self-state.ts", "changesPerList: 2"),
    fr: { name: "Changements par liste", detail: "par réflexion", why: "Il change d'avis doucement, pas tout d'un coup.", reached: "Le reste attend la réflexion suivante." },
    en: { name: "Changes per list", why: "It changes its mind slowly.", reached: "The rest waits for the next reflection." } },
  { id: "affinity-day", area: "memory", guards: "safety", origin: "eye", value: [[1, ""]], where: at("packages/core/src/relationship.ts", "perDay: 1"),
    fr: { name: "Affinité gagnée ou perdue par jour", detail: "avec une personne, sur ±50", why: "Une seule soirée ne fait pas un meilleur ami.", reached: "Le reste attend demain." },
    en: { name: "Affinity gained or lost a day", why: "One evening doesn't make a best friend.", reached: "The rest waits a day." } },
  { id: "royaume-here", area: "dossiers", guards: "context", origin: "prod", value: [[45, "min"]], where: at("packages/db/src/repositories/royaume.ts", "HERE_MS = 45 * 60_000"),
    fr: { name: "Encore là, sur la page du Royaume", detail: "depuis son dernier message dans le salon", why: "La fenêtre des conversations de l'analyse : en prod, 18 % des messages répondent encore à un message d'avant une pause de plus de 45 min, au-delà la conversation est finie.", reached: "La personne n'est plus devant la porte du salon ni dans « Qui est là »." },
    en: { name: "Still here, on the Royaume page", why: "The analysis' conversation window: past a 45 min pause, few messages answer one from before it.", reached: "They leave the channel's door and « Qui est là »." } },
  { id: "card-line-label", area: "dossiers", guards: "context", origin: "computed", value: [[32, "chars"]], where: at("packages/core/src/profile.ts", "FIELD_LABEL_MAX = 32"),
    fr: { name: "Nom d'une ligne de la carte", detail: "ajoutée par lui au rangement", why: "Deux lignes dans la première colonne du tableau d'identité (150 px, police pixel).", reached: "La ligne est refusée, il la repropose au prochain rangement." },
    en: { name: "Name of a card line", why: "Two lines in the identity table's 150 px first column.", reached: "Refused, proposed again next tidy." } },
  { id: "card-value", area: "dossiers", guards: "context", origin: "computed", value: [[100, "chars"]], where: at("packages/core/src/profile.ts", "FIELD_VALUE_MAX = 100"),
    fr: { name: "Valeur corrigée sur le site", detail: "un champ de la carte", why: "Deux lignes dans la colonne VALEUR du tableau d'identité.", reached: "Le site demande une version plus courte." },
    en: { name: "Value corrected on the site", why: "Two lines in the identity table's VALUE column.", reached: "The site asks for a shorter one." } },
  { id: "personal-drawers", area: "dossiers", guards: "context", origin: "eye", value: [[6, ""]], where: at("packages/db/src/repositories/categories.ts", "MAX_PERSONAL_CATEGORIES = 6"),
    fr: { name: "Tiroirs personnels", detail: "au total", why: "Au-delà, le rangement s'éparpille.", reached: "Il range dans un tiroir commun." },
    en: { name: "Personal drawers", why: "Past that, tidying scatters.", reached: "Into a shared drawer." } },

  { id: "follow-ups-open", area: "reply", guards: "context", origin: "eye", value: [[3, ""], [3, ""]], where: at("packages/core/src/follow-ups.ts", "openPerMember: 3"),
    fr: { name: "Rappels datés", detail: "notés par lot d'analyse / ouverts par personne", why: "Il ne doit pas transformer chaque conversation en agenda.", reached: "Le plus ancien rappel de la personne s'en va." },
    en: { name: "Dated follow-ups", why: "It shouldn't turn every chat into a calendar.", reached: "The person's oldest follow-up goes." } },
  { id: "follow-ups-days", area: "reply", guards: "context", origin: "eye", value: [[60, "days"], [7, "days"]], where: at("packages/core/src/follow-ups.ts", "keptDays: 7"),
    fr: { name: "Portée d'un rappel", detail: "date au plus loin / gardé après la date", why: "Au-delà, la question ne veut plus rien dire.", reached: "Trop loin, il n'est pas noté ; jamais posé, il expire." },
    en: { name: "Reach of a follow-up", why: "Past that, the question means nothing anymore.", reached: "Too far ahead, it isn't noted; never asked, it expires." } },
  { id: "catchup-max", area: "pace", guards: "cost", origin: "eye", value: [[1000, ""]], where: at("packages/db/src/repositories/catch-up.ts", "CATCHUP_MAX = 1_000"),
    fr: { name: "Messages relus par rattrapage", detail: "dans un salon", why: "Le rattrapage passe par l'analyse payée, et n'est pas un archivage complet.", reached: "Il s'arrête aux plus récents." },
    en: { name: "Messages read back per catch-up", why: "Catch-up is paid analysis, not a backfill.", reached: "It stops at the most recent ones." } },
  { id: "catchup-fresh", area: "pace", guards: "safety", origin: "eye", value: [[7, "days"]], where: at("packages/db/src/repositories/catch-up.ts", "CATCHUP_FRESH_DAYS = 7"),
    fr: { name: "Salon rattrapable", detail: "ouvert depuis moins de", why: "Le rattrapage sert aux salons qu'on vient de lui ouvrir, une seule fois.", reached: "Le salon est refusé." },
    en: { name: "Channel that can be caught up", why: "Catch-up is for channels just opened to it, once.", reached: "The channel is refused." } },
  { id: "catchup-plan", area: "pace", guards: "safety", origin: "eye", value: [[15, "min"]], where: at("apps/bot/src/catchup.ts", "PLAN_TTL_MS = 15 * 60_000"),
    fr: { name: "Validité d'une estimation", detail: "de rattrapage", why: "Le salon bouge : un prix trop vieux ne vaut plus rien.", reached: "Il faut relancer l'estimation." },
    en: { name: "A catch-up estimate stays valid", why: "The channel moves: an old price is worth nothing.", reached: "The estimate has to be asked again." } },
  // Investigation
  { id: "evening-queries", area: "investigation", guards: "cost", origin: "eye", value: [[4, ""]], where: at("packages/ai/src/investigate.ts", "INVESTIGATION_QUERIES = 4"),
    fr: { name: "Requêtes SQL du soir", detail: "avant la réflexion", why: "Choisi sans mesure au lot 4.", reached: "Il écrit avec ce qu'il a trouvé." },
    en: { name: "Evening SQL queries", why: "Picked without measuring in lot 4.", reached: "It writes with what it found." } },
  { id: "evening-reads", area: "investigation", guards: "cost", origin: "eye", value: [[4, ""]], where: at("packages/ai/src/investigate.ts", "INVESTIGATION_READS = 4"),
    fr: { name: "Lectures de code du soir", detail: "avant la réflexion", why: "Copié sur les 4 requêtes SQL.", reached: "Il dit ce qu'il n'a pas pu vérifier." },
    en: { name: "Evening code reads", why: "Copied from the 4 SQL queries.", reached: "It says what it couldn't check." } },
  { id: "sql-rows", area: "investigation", guards: "context", origin: "eye", value: [[100, "rows"], [200, "rows"]], where: at("packages/db/src/introspect.ts", "conversation: { maxRows: 100, timeoutMs: 10_000 }"),
    fr: { name: "Lignes lues en SQL", detail: "en conversation / le soir", why: "Assez pour compter, pas pour tout recopier.", reached: "Il filtre ou compte au lieu de lister." },
    en: { name: "Rows read in SQL", why: "Enough to count, not to copy everything.", reached: "It filters or counts instead of listing." } },
  { id: "sql-timeout", area: "investigation", guards: "time", origin: "eye", value: [[10, "s"], [20, "s"]], where: at("packages/db/src/introspect.ts", "reflection: { maxRows: 200, timeoutMs: 20_000 }"),
    fr: { name: "Délai d'une requête SQL", detail: "en conversation / le soir", why: "Une requête lente ne bloque pas la base.", reached: "Elle est annulée, il le dit." },
    en: { name: "SQL query timeout", why: "A slow query doesn't hold the database.", reached: "It is cancelled, and it says so." } },
  { id: "sql-cell", area: "investigation", guards: "context", origin: "eye", value: [[300, "chars"]], where: at("packages/db/src/introspect.ts", "CELL_MAX = 300"),
    fr: { name: "Cellule SQL", detail: "par valeur lue", why: "Un long texte ne remplit pas tout le résultat.", reached: "La valeur est coupée." },
    en: { name: "SQL cell", why: "One long text doesn't fill the whole result.", reached: "The value is cut." } },
  { id: "code-read", area: "investigation", guards: "context", origin: "eye", value: [[200, "lines"], [12000, "chars"]], where: at("apps/bot/src/source.ts", "lines: 200, chars: 12_000"),
    fr: { name: "Code lu d'un coup", detail: "myCode, par lecture", why: "Un fichier entier noierait la réponse.", reached: "Il lit la suite à part." },
    en: { name: "Code read at once", why: "A whole file would drown the reply.", reached: "It reads the rest separately." } },
  { id: "code-results", area: "investigation", guards: "context", origin: "eye", value: [[30, "results"]], where: at("apps/bot/src/source.ts", "results: 30"),
    fr: { name: "Résultats d'une recherche de code", detail: "myCode", why: "Assez pour trouver, avec fichier et ligne.", reached: "Il précise sa recherche." },
    en: { name: "Code search results", why: "Enough to find, with file and line.", reached: "It narrows its search." } },
  { id: "code-listed", area: "investigation", guards: "time", origin: "bench", value: [[150, ""]], where: at("apps/bot/src/source.ts", "listed: 150"),
    fr: { name: "Fichiers listés d'un dossier", detail: "d'un coup", why: "Au banc du lot 8a, il descendait le site dossier par dossier et épuisait ses étapes.", reached: "La liste est coupée, il cherche plutôt." },
    en: { name: "Files listed in a folder", why: "On the lot 8a bench it walked the site folder by folder and ran out of steps.", reached: "The list is cut; it searches instead." } },
  { id: "code-github", area: "investigation", guards: "time", origin: "bench", value: [[20, ""], [256, "KB"], [6, "s"]], where: at("apps/bot/src/source.ts", "githubBytes: 256_000, githubMs: 6_000, githubSearch: 20"),
    fr: { name: "Code du site lu sur GitHub", detail: "fichiers fouillés / taille / délai", why: "Fouiller tout le site (~94 requêtes) dépassait les limites de GitHub sans compte (banc du lot 8a).", reached: "Il dit ce qu'il n'a pas pu lire." },
    en: { name: "Site code read on GitHub", why: "Searching the whole site (~94 requests) went past GitHub's limits without an account (lot 8a bench).", reached: "It says what it couldn't read." } },

  // Web
  { id: "web-per-reply", area: "web", guards: "cost", origin: "bench", value: [[2, ""]], where: at("apps/bot/src/web.ts", "perReply: 2"),
    fr: { name: "Recherches ou lectures web", detail: "par réponse, ensemble", why: "Au banc du lot 8b, une recherche suffit presque toujours ; deux pour lire un résultat en entier. ARCHIVE-5 n'a pas ce compte : c'est son travail.", reached: "Il répond avec ce qu'il a." },
    en: { name: "Web searches or reads", why: "On the lot 8b bench one search was nearly always enough; two to read a result in full. ARCHIVE-5 has no such count: it is its job.", reached: "It answers with what it has." } },
  { id: "web-sources", area: "web", guards: "discord", origin: "eye", value: [[3, ""]], where: at("apps/bot/src/web-sources.ts", "MAX_SOURCES = 3"),
    fr: { name: "Liens de sources sous une réponse", detail: "réglable dans Admin", why: "La ligne reste courte sous le message.", reached: "Elle dit combien d'autres." },
    en: { name: "Source links under a reply", why: "The line stays short under the message.", reached: "It says how many more." } },
  { id: "web-results", area: "web", guards: "context", origin: "bench", value: [[5, "results"], [400, "chars"]], where: at("apps/bot/src/web.ts", "results: 5, snippetChars: 400"),
    fr: { name: "Résultats d'une recherche", detail: "avec leur extrait", why: "Au banc du lot 8b, 5 suffisent pour un prix, un score, une date.", reached: "Il lit la page en entier." },
    en: { name: "Search results", why: "On the lot 8b bench 5 were enough for a price, a score, a date.", reached: "It reads the page in full." } },
  { id: "web-search-timeout", area: "web", guards: "time", origin: "eye", value: [[10, "s"]], where: at("apps/bot/src/web.ts", "searchMs: 10_000"),
    fr: { name: "Délai d'une recherche", detail: "chez le moteur", why: "Le moteur répond en 1 à 4 s d'habitude.", reached: "Il dit que la recherche a échoué." },
    en: { name: "Search timeout", why: "The engine usually answers in 1 to 4 s.", reached: "It says the search failed." } },
  { id: "web-page-size", area: "web", guards: "safety", origin: "eye", value: [[2, "MB"], [8, "s"]], where: at("apps/bot/src/web.ts", "pageBytes: 2_000_000, pageMs: 8_000"),
    fr: { name: "Page téléchargée", detail: "taille / délai", why: "Une page énorme ou lente ne bloque pas le bot.", reached: "Trop grosse : la suite est coupée. Trop lente : il le dit." },
    en: { name: "Downloaded page", why: "A huge or slow page doesn't hold the bot.", reached: "Too big: the rest is cut. Too slow: it says so." } },
  { id: "web-page-chars", area: "web", guards: "context", origin: "eye", value: [[6000, "chars"]], where: at("apps/bot/src/web.ts", "pageChars: 6_000"),
    fr: { name: "Texte gardé d'une page", detail: "le contenu principal", why: "Assez pour un article, sans menus.", reached: "La fin est coupée." },
    en: { name: "Text kept from a page", why: "Enough for an article, without menus.", reached: "The end is cut." } },
  { id: "web-redirects", area: "web", guards: "safety", origin: "eye", value: [[4, ""]], where: at("apps/bot/src/web.ts", "redirects: 4"),
    fr: { name: "Redirections suivies", detail: "chacune revérifiée", why: "Une boucle s'arrête vite, et chaque étape repasse le contrôle du réseau interne.", reached: "Il dit qu'il y a trop de redirections." },
    en: { name: "Redirects followed", why: "A loop stops quickly, and each hop goes through the internal network check again.", reached: "It says there are too many redirects." } },

  // Files and images
  { id: "file-text", area: "files", guards: "context", origin: "eye", value: [[200, "KB"]], where: at("apps/bot/src/files.ts", "TEXT_MAX_BYTES = 200 * 1024"),
    fr: { name: "Fichier texte joint", detail: "taille", why: "Un journal de 10 Mo ne passe pas dans un prompt.", reached: "Il dit qu'il est trop gros." },
    en: { name: "Attached text file", why: "A 10 MB log doesn't fit in a prompt.", reached: "It says it's too big." } },
  { id: "file-pdf", area: "files", guards: "time", origin: "eye", value: [[5, "MB"], [50, "pages"], [20, "s"]], where: at("apps/bot/src/files.ts", "PDF_MAX_PAGES = 50"),
    fr: { name: "PDF joint", detail: "taille / pages / délai", why: "Lire un PDF occupe le bot le temps que ça dure.", reached: "Il lit le début." },
    en: { name: "Attached PDF", why: "Reading a PDF keeps the bot busy while it lasts.", reached: "It reads the start." } },
  { id: "file-read", area: "files", guards: "cost", origin: "eye", value: [[30000, "chars"]], where: at("apps/bot/src/files.ts", "READ_CHARS = 30_000"),
    fr: { name: "Texte lu d'un fichier", detail: "avant son résumé", why: "Le résumé coûte selon ce qu'il lit.", reached: "Il résume le début." },
    en: { name: "Text read from a file", why: "The summary costs by what it reads.", reached: "It summarises the start." } },
  { id: "image-size", area: "files", guards: "cost", origin: "eye", value: [[8, "MB"]], where: at("apps/bot/src/vision.ts", "MAX_BYTES = 8 * 1024 * 1024"),
    fr: { name: "Image regardée", detail: "taille", why: "Les grosses images coûtent cher à décrire.", reached: "Il ne la regarde pas, et le dit." },
    en: { name: "Image looked at", why: "Large images cost a lot to describe.", reached: "It doesn't look at it, and says so." } },
  { id: "media-tokens", area: "files", guards: "cost", origin: "eye", value: [[3000, "tokens"]], where: at("packages/ai/src/vision.ts", "maxOutputTokens: 3_000"),
    fr: { name: "Tokens d'une description", detail: "image ou fichier", why: "Une description, pas une thèse.", reached: "La description est coupée." },
    en: { name: "Tokens of a description", why: "A description, not a thesis.", reached: "The description is cut." } },

  // Pace
  { id: "spontaneity", area: "pace", guards: "discord", origin: "eye", value: [[2, ""], [5, ""], [12, ""]], where: at("packages/core/src/spontaneity.ts", '{ level: 1, name: "discret", threshold: 8, perHour: 2 }'),
    fr: { name: "Interventions spontanées par heure", detail: "par salon : discret / normal / bavard", why: "Il ne prend pas toute la place dans AGENTS.", reached: "Il écoute sans rien dire." },
    en: { name: "Spontaneous replies an hour", why: "It doesn't take over AGENTS.", reached: "It listens without a word." } },
  { id: "actions-hour", area: "pace", guards: "safety", origin: "eye", value: [[5, ""]], where: at("packages/core/src/actions.ts", "CONTROLLED_PER_HOUR = 5"),
    fr: { name: "Actions confirmées par heure", detail: "par outil", why: "Pas de vague de salons créés par erreur.", reached: "Il dit d'attendre." },
    en: { name: "Confirmed actions an hour", why: "No wave of channels made by mistake.", reached: "It says to wait." } },
  { id: "actions-confirm", area: "pace", guards: "safety", origin: "eye", value: [[10, "min"]], where: at("packages/core/src/actions.ts", "CONFIRMATION_MS = 10 * 60_000"),
    fr: { name: "Délai pour confirmer une action", detail: "avant qu'elle expire", why: "Un « oui » d'il y a une heure ne vaut plus.", reached: "Il faut redemander." },
    en: { name: "Time to confirm an action", why: "A \"yes\" from an hour ago no longer counts.", reached: "It has to be asked again." } },
  { id: "bot-loop", area: "pace", guards: "cost", origin: "eye", value: [[10, ""]], where: at("packages/db/src/repositories/settings.ts", "botLoopMax: 10"),
    fr: { name: "Réponses à un autre bot", detail: "d'affilée sans humain, par salon, réglable dans Admin", why: "Deux bots ne se répondent pas à l'infini, AGENTS compris.", reached: "Il se tait jusqu'au prochain message d'un humain." },
    en: { name: "Replies to another bot", why: "Two bots never talk forever, AGENTS too.", reached: "It stays quiet until a human writes." } },
  { id: "bot-loop-gap", area: "pace", guards: "cost", origin: "eye", value: [[10, "s"]], where: at("packages/core/src/bot-loop.ts", "minIntervalMs: 10_000"),
    fr: { name: "Écart entre deux réponses à un bot", detail: "tous salons", why: "Deux bots rapides ne s'emballent pas.", reached: "Il laisse passer le message." },
    en: { name: "Gap between two replies to a bot", why: "Two fast bots don't run away.", reached: "It lets the message go." } },
  { id: "site-requests", area: "pace", guards: "cost", origin: "eye", value: [[200, ""]], where: at("packages/db/src/repositories/requests.ts", "AI_REQUESTS_PER_DAY = 200"),
    fr: { name: "Demandes IA du site par jour", detail: "corrections, changelog…", why: "Le site ne vide pas les budgets à lui seul.", reached: "Le site dit d'attendre demain." },
    en: { name: "Site AI requests a day", why: "The site doesn't empty the budgets on its own.", reached: "The site says to wait until tomorrow." } },
  { id: "site-task-timeout", area: "pace", guards: "time", origin: "eye", value: [[90, "s"]], where: at("packages/ai/src/site-tasks.ts", "AbortSignal.timeout(90_000)"),
    fr: { name: "Délai d'une demande du site", detail: "par appel de modèle", why: "Une demande bloquée ne reste pas en attente pour toujours.", reached: "Elle échoue, le site le dit." },
    en: { name: "Site request timeout", why: "A stuck request doesn't wait forever.", reached: "It fails, and the site says so." } },
  { id: "site-shutdown-grace", area: "pace", guards: "time", origin: "computed", value: [[30, "s"]], where: at("apps/web/src/server/drain.ts", "SHUTDOWN_GRACE_MS = 30_000"),
    fr: { name: "Arrêt propre du site", detail: "requêtes en cours, à une mise à jour", why: "Le travail IA du site passe par le bot (file d'attente) : une requête du site lit la base ou relaie le direct, qui abandonne au bout de 5 s. 30 s, c'est six fois l'attente la plus longue, sous les 40 s que Docker laisse avant de couper.", reached: "Les requêtes encore en cours sont coupées ; la page réessaie sur l'autre instance." },
    en: { name: "Site shutdown", why: "6× its longest wait (5 s relay).", reached: "Cut; pages retry." } },

  { id: "problem-repeat", area: "pace", guards: "safety", origin: "eye", value: [[5, "min"]], where: at("apps/bot/src/main.ts", "now - 5 * 60_000"),
    fr: { name: "Même problème dans le journal", detail: "une fois par", why: "Une panne qui se répète ne doit pas noyer le journal.", reached: "Les répétitions ne sont pas notées." },
    en: { name: "Same problem in the journal", why: "A repeating failure mustn't flood the journal.", reached: "Repeats aren't written down." } },
  // Budgets (defaults; the owner sets them in Admin)
  { id: "budget-reply", area: "budgets", guards: "cost", origin: "eye", value: [[1, "usd"]], where: at("packages/core/src/budgets.ts", "reply: 1, triage: 0.2"),
    fr: { name: "Budget des réponses", detail: "par défaut, sur 24 h", why: "Réglable dans Admin. Commun à ARCHIVE-1 à 8 et à leur réunion.", reached: "Il ne répond plus qu'aux humains qui lui parlent, avec des modèles gratuits. Les huit et la réunion continuent, avec ces modèles-là." },
    en: { name: "Reply budget", why: "Set in Admin. Shared with ARCHIVE-1 to 8 and their meeting.", reached: "It only answers humans who address it, with free models. The eight and the meeting go on, with those models." } },
  { id: "budget-triage", area: "budgets", guards: "cost", origin: "eye", value: [[0.2, "usd"]], where: at("packages/core/src/budgets.ts", "triage: 0.2, analysis: 0.1"),
    fr: { name: "Budget du tri", detail: "par défaut, sur 24 h", why: "Réglable dans Admin.", reached: "Le tri passe sur des modèles gratuits." },
    en: { name: "Triage budget", why: "Set in Admin.", reached: "Triage runs on free models." } },
  { id: "budget-analysis", area: "budgets", guards: "cost", origin: "eye", value: [[0.1, "usd"]], where: at("packages/core/src/budgets.ts", "analysis: 0.1, vision: 0.1"),
    fr: { name: "Budget de l'analyse", detail: "par défaut, sur 24 h", why: "Réglable dans Admin.", reached: "Les conversations attendent ; il réessaie toutes les heures." },
    en: { name: "Analysis budget", why: "Set in Admin.", reached: "Conversations wait; it tries again every hour." } },
  { id: "budget-vision", area: "budgets", guards: "cost", origin: "eye", value: [[0.1, "usd"]], where: at("packages/core/src/budgets.ts", "vision: 0.1, voice: 0.5"),
    fr: { name: "Budget des images et fichiers", detail: "par défaut, sur 24 h", why: "Réglable dans Admin.", reached: "Il ne regarde plus les images ni les fichiers." },
    en: { name: "Images and files budget", why: "Set in Admin.", reached: "It stops looking at images and files." } },
  { id: "budget-voice", area: "budgets", guards: "cost", origin: "eye", value: [[0.5, "usd"]], where: at("packages/core/src/budgets.ts", "voice: 0.5, web: 0.25"),
    fr: { name: "Budget de la voix", detail: "par défaut, sur 24 h", why: "Réglable dans Admin.", reached: "Il se tait en vocal." },
    en: { name: "Voice budget", why: "Set in Admin.", reached: "It stays quiet in voice." } },
  { id: "voice-retry", area: "pace", guards: "time", origin: "prod", value: [[2, ""], [1.5, "s"]], where: at("apps/bot/src/voice/presence.ts", "SPEECH_RETRY_MS = 1_500"),
    fr: { name: "Essais de la voix pour un accueil", detail: "essais / écart", why: "Le 10/12, des 502 en série laissaient des accueils muets : un 2e essai tout de suite, pas plus.", reached: "L'accueil est abandonné et noté dans le journal." },
    en: { name: "Voice tries for a welcome", why: "502s in a row once left welcomes silent: one more try.", reached: "The welcome is given up and logged." } },
  { id: "cost-check-batch", area: "budgets", guards: "time", origin: "computed", value: [[60, ""], [5, "min"]], where: at("apps/bot/src/costs.ts", "COST_CHECK_BATCH = 60"),
    fr: { name: "Coûts vérifiés auprès d'OpenRouter", detail: "appels / tous les", why: "1 893 appels OpenRouter le jour le plus chargé (04/12, 30 jours de prod) : 60 toutes les 5 minutes en vérifient 17 280 par jour, 9 fois plus.", reached: "Les autres passent au tour suivant." },
    en: { name: "Costs checked with OpenRouter", why: "1,893 OpenRouter calls on the busiest day of 30: this checks 17,280 a day, 9 times more.", reached: "The rest wait for the next round." } },
  { id: "cost-check-window", area: "budgets", guards: "time", origin: "computed", value: [[24, "h"]], where: at("apps/bot/src/costs.ts", "COST_CHECK_WINDOW_MS = 24 * HOUR"),
    fr: { name: "Délai pour trouver un coût exact", detail: "après l'appel", why: "Un jour UTC, celui sur lequel l'écart avec OpenRouter est compté ; OpenRouter donne le coût d'une génération en quelques secondes.", reached: "Le coût reste celui annoncé, ou inconnu." },
    en: { name: "Time to find an exact cost", why: "One UTC day, the one the gap with OpenRouter is counted on; OpenRouter knows a generation's cost within seconds.", reached: "The cost stays as reported, or unknown." } },
  { id: "pass-alert", area: "budgets", guards: "cost", origin: "computed", value: [[80, "%"]], where: at("packages/core/src/budgets.ts", "PASS_ALERT_SHARE = 0.8"),
    fr: { name: "Alerte du Token Pass", detail: "de la fenêtre de 5 h ou du mois", why: "Demandé par Léo (lot 27). Au-delà, les appels passent chez OpenRouter, payés sur son crédit. 80 % du mois laissent 1 $ du pass, environ 20 jours au rythme prévu au banc (1,5 $ par mois) ; 80 % d'une fenêtre laissent 0,20 $, plusieurs relevés de 5 min avant qu'elle soit pleine.", reached: "Une ligne au Journal par fenêtre et par mois, et une alerte en haut de /admin tant que c'est vrai." },
    en: { name: "Token Pass alert", why: "Asked by Léo. Past it, calls go to OpenRouter, paid from its credit; 80 % of the month leaves $1, about 20 days at the benched pace.", reached: "One journal line per window and per month, and an alert on /admin while it holds." } },
  { id: "budget-web", area: "budgets", guards: "cost", origin: "computed", value: [[0.25, "usd"]], where: at("packages/core/src/budgets.ts", "web: 0.25"),
    fr: { name: "Budget du web", detail: "par défaut, sur 24 h", why: "Environ 31 recherches, près des 1 000 crédits gratuits de Tavily par mois.", reached: "Il dit qu'il ne peut plus chercher aujourd'hui." },
    en: { name: "Web budget", why: "About 31 searches, close to Tavily's 1,000 free credits a month.", reached: "It says it can't search any more today." } },

  // Skills
  { id: "skills-member", area: "skills", guards: "context", origin: "eye", value: [[10, ""]], where: at("packages/core/src/skills.ts", "perMember: 10"),
    fr: { name: "Skills par membre", detail: "actives", why: "Personne ne remplit le prompt à lui seul.", reached: "Il faut en retirer une." },
    en: { name: "Skills per member", why: "No one fills the prompt alone.", reached: "One has to go." } },
  { id: "skills-total", area: "skills", guards: "context", origin: "eye", value: [[200, ""]], where: at("packages/core/src/skills.ts", "total: 200"),
    fr: { name: "Skills sur le serveur", detail: "au total", why: "La liste reste lisible sur le site.", reached: "Il faut en retirer une." },
    en: { name: "Skills on the server", why: "The list stays readable on the site.", reached: "One has to go." } },
  { id: "skills-rule", area: "skills", guards: "context", origin: "eye", value: [[400, "chars"]], where: at("packages/core/src/skills.ts", "ruleLength: 400"),
    fr: { name: "Règle d'une skill", detail: "longueur", why: "Une consigne, pas un roman.", reached: "Refusée, à raccourcir." },
    en: { name: "A skill's rule", why: "A rule, not a novel.", reached: "Refused, to be shortened." } },
  { id: "skills-temporary", area: "skills", guards: "context", origin: "eye", value: [[7, "days"]], where: at("packages/core/src/skills.ts", "SKILL_MAX_TEMPORARY_MS = 7 * 24 * 60 * 60_000"),
    fr: { name: "Durée d'une skill temporaire", detail: "au plus", why: "Une blague du moment ne dure pas un an.", reached: "Elle s'éteint seule." },
    en: { name: "Length of a temporary skill", why: "A running gag doesn't last a year.", reached: "It turns itself off." } },

  // Team (ARCHIVE-1 to 8)
  { id: "unit-steps", area: "team", guards: "time", origin: "computed", value: [[6, ""]], where: at("packages/ai/src/unit.ts", "MAX_UNIT_STEPS = 6"),
    fr: { name: "Étapes par réponse", detail: "tours de modèle", why: "Autant que pour ARCHIVE-9 : de quoi chercher, lire et chercher encore avant d'écrire.", reached: "Le dernier tour ne peut plus qu'écrire." },
    en: { name: "Steps per answer", why: "As many as ARCHIVE-9: enough to search, read and search again before writing.", reached: "The last round may only write." } },
  { id: "unit-window", area: "team", guards: "context", origin: "computed", value: [[20, ""]], where: at("apps/bot/src/units/desk.ts", "WINDOW = 20"),
    fr: { name: "Messages lus avant de répondre", detail: "dans le salon", why: "Ils se parlent tant que le message de la personne se voit encore dedans.", reached: "Le dernier conclut, sans redonner la parole." },
    en: { name: "Messages read before answering", why: "They talk among themselves as long as the person's message still shows in it.", reached: "The last one concludes, without giving the word again." } },
  { id: "unit-notes", area: "team", guards: "context", origin: "computed", value: [[2500, "chars"], [1000, "chars"], [600, "chars"]], where: at("packages/core/src/unit-life.ts", "UNIT_MEMORY_CHARS = 2_500"),
    fr: { name: "Carnet d'une unité", detail: "mémoire / personnalité / méthode", why: "Relu en entier à chaque réponse : pas plus long que ses propres règles, pour qu'elle reste elle-même.", reached: "Elle doit retirer une note avant d'en écrire une autre." },
    en: { name: "Notes of a unit: memory / self / method", why: "Read whole at each answer: no longer than its own rules, so it stays itself.", reached: "It has to drop a note before writing another." } },
  { id: "unit-note", area: "team", guards: "context", origin: "computed", value: [[200, "chars"]], where: at("packages/core/src/unit-life.ts", "UNIT_NOTE_CHARS = 200"),
    fr: { name: "Une note", detail: "longueur", why: "Une note, une idée : douze tiennent en mémoire, trois dans la méthode.", reached: "Refusée, elle la réécrit plus court." },
    en: { name: "One note", why: "One note, one idea: twelve fit in memory, three in the method.", reached: "Refused, it writes it again, shorter." } },
  { id: "unit-changes", area: "team", guards: "safety", origin: "computed", value: [[1, ""]], where: at("packages/ai/src/unit-meeting.ts", "UNIT_CHANGES_PER_EVENING = 1"),
    fr: { name: "Changements par jour", detail: "un de personnalité, un de méthode", why: "Ça doit se voir en quelques jours, sans tourner en une heure.", reached: "Le suivant attend la réunion du lendemain." },
    en: { name: "Changes a day, of self and of method", why: "It should show within days, without turning over in an hour.", reached: "The next one waits for the next day's meeting." } },
  { id: "unit-turns", area: "team", guards: "cost", origin: "computed", value: [[3, ""]], where: at("apps/bot/src/units/meeting.ts", "TURNS_PER_UNIT = 3"),
    fr: { name: "Prises de parole en réunion", detail: "par unité", why: "Sa journée, une réaction, une réponse à ce qui revient : la discussion finit toujours.", reached: "On ne lui redonne pas la parole." },
    en: { name: "Turns in a meeting, per unit", why: "Its day, a reaction, an answer to what came back: the talk always ends.", reached: "It isn't given the word again." } },
  { id: "unit-turn-tokens", area: "team", guards: "cost", origin: "computed", value: [[2000, "tokens"], [4000, "tokens"]], where: at("packages/ai/src/unit-meeting.ts", "NOTES_TOKENS = 4_000"),
    fr: { name: "Tokens écrits en réunion", detail: "une prise de parole / le plan ou les notes", why: "Comme une réponse ; le double pour tout un carnet réécrit avec ses raisons.", reached: "L'appel s'arrête et le modèle suivant prend le relais." },
    en: { name: "Tokens written in a meeting: a turn / the plan or the notes", why: "As for a reply; twice that for a whole set of notes with their reasons.", reached: "The call stops and the next model takes over." } },
  { id: "unit-exchanges", area: "team", guards: "context", origin: "computed", value: [[5, ""], [1500, "chars"]], where: at("apps/bot/src/units/minds.ts", "EXCHANGES = 5"),
    fr: { name: "Échanges passés relus", detail: "avec la personne / par message", why: "Autant que la mémoire courte d'ARCHIVE-9 : 10 messages.", reached: "Les plus anciens restent dans les archives." },
    en: { name: "Past exchanges read again, and how much of each message", why: "As many as ARCHIVE-9's short memory: 10 messages.", reached: "Older ones stay in the archives." } },
  { id: "unit-order-wait", area: "team", guards: "time", origin: "computed", value: [[15, "s"], [40, ""]], where: at("apps/bot/src/units/orders.ts", "LOCK_TRIES = 40"),
    fr: { name: "Attente d'un ordre", detail: "écart / essais", why: "Le tour du soir tient l'analyse quelques minutes : l'ordre l'attend au lieu d'échouer.", reached: "L'ordre échoue et l'unité le dit." },
    en: { name: "An order waiting for the analysis: gap / tries", why: "The evening round holds the analysis for a few minutes: the order waits instead of failing.", reached: "The order fails and the unit says so." } },
  { id: "unit-profile", area: "team", guards: "discord", origin: "imposed", value: [[128, "chars"], [400, "chars"]], where: at("apps/bot/src/units/accounts.ts", "BIO_MAX = 400"),
    fr: { name: "Statut / bio", detail: "longueur", why: "Les limites de Discord. La bio garde 100 caractères pour l'adresse du site.", reached: "Une phrase plus courte, ou la précédente." },
    en: { name: "Status / bio", why: "Discord's limits. The bio keeps 100 characters for the site's address.", reached: "A shorter line, or the one before." } },

  // The game
  { id: "game-messages", area: "game", guards: "safety", origin: "computed", value: [[120, ""], [1200, ""], [1, "KB"]], where: at("apps/game/src/socket.ts", "MESSAGES_PER_S = 120"),
    fr: { name: "Messages d'un joueur", detail: "par seconde / d'un coup / taille", why: "Le double de ce qu'une page envoie ; un réseau bloqué peut livrer 10 s d'un coup. Le plus long, une tenue, fait 390 octets.", reached: "La connexion est coupée, la page revient seule." },
    en: { name: "A player's messages: per second / at once / size", why: "Twice what a page sends; a stalled network may deliver 10 s at once. The longest, a look, is 390 bytes.", reached: "The connection is cut and the page comes back by itself." } },
  { id: "game-players", area: "game", guards: "safety", origin: "bench", value: [[60, ""]], where: at("apps/game/src/socket.ts", "PLAYERS_MAX = 60"),
    fr: { name: "Joueurs en même temps", detail: "nombre", why: "Le plus grand nombre mesuré : 23 % d'un cœur, 42 Mbit/s si tous courent.", reached: "« Le jeu est plein »." },
    en: { name: "Players at once", why: "The most that was measured: 23 % of a core, 42 Mbit/s when all run.", reached: "The page says the game is full." } },
  { id: "game-backlog", area: "game", guards: "safety", origin: "computed", value: [[256, "KB"]], where: at("apps/game/src/socket.ts", "BACKLOG_MAX_BYTES = 256 * 1024"),
    fr: { name: "Retard d'un joueur", detail: "données en attente", why: "Environ 3 s de positions à 60 joueurs : au-delà, la page ne lit plus rien.", reached: "La connexion est coupée au lieu de remplir la mémoire." },
    en: { name: "A player's backlog", why: "About 3 s of positions with 60 players: past that, the page no longer reads.", reached: "The connection is cut instead of filling the memory." } },
  { id: "game-silence", area: "game", guards: "time", origin: "imposed", value: [[15, "s"]], where: at("apps/game/src/socket.ts", "HEARTBEAT_MS = 15_000"),
    fr: { name: "Joueur silencieux", detail: "écart entre deux signes de vie", why: "Cloudflare coupe une connexion muette après 100 s ; un joueur perdu ne doit pas rester planté là.", reached: "Sans réponse au suivant, la connexion est coupée." },
    en: { name: "A silent player", why: "Cloudflare cuts a silent connection after 100 s, and someone gone shouldn't be left standing there.", reached: "No answer by the next one: the connection is cut." } },
  { id: "game-answer", area: "game", guards: "time", origin: "computed", value: [[30, "s"]], where: at("apps/game/src/client/net/connection.ts", "ANSWER_MS = 30_000"),
    fr: { name: "Attente d'une réponse pour entrer", detail: "le ticket, puis la connexion", why: "La durée de vie d'un ticket : après, il ne vaut plus rien. Sans fin, une demande perdue laisserait la page dehors pour de bon.", reached: "La page recommence avec un nouveau ticket." },
    en: { name: "Waiting for an answer to get in", why: "A ticket's life: after that it is worth nothing. Without an end, a lost request would leave the page outside for good.", reached: "The page starts again with a new ticket." } },
  { id: "game-renew", area: "game", guards: "safety", origin: "computed", value: [[1, "min"]], where: at("apps/game/src/world.ts", "RENEW_MS = 60_000"),
    fr: { name: "Droit de jouer revérifié", detail: "écart", why: "Une petite requête au site par joueur et par minute, et un départ du serveur compte en 2 min au plus.", reached: "Sans nouveau ticket à la 2e minute, la connexion est coupée." },
    en: { name: "The right to play, checked again", why: "One small request to the site per player and per minute, and leaving the server counts within 2 min.", reached: "No new ticket by the 2nd minute: the connection is cut." } },
  { id: "game-speed", area: "game", guards: "safety", origin: "computed", value: [[2, "s"]], where: at("packages/game-protocol/src/rules.ts", "HELD_MAX_S = 2"),
    fr: { name: "Avance de course", detail: "secondes de course d'un coup", why: "Un réseau lent livre plusieurs positions ensemble ; plus, ce serait se téléporter.", reached: "Le joueur est remis où il était." },
    en: { name: "Running ahead", why: "A slow network delivers several positions together; more would be teleporting.", reached: "The player is put back where they were." } },
  { id: "game-warp", area: "game", guards: "safety", origin: "computed", value: [[1, "s"]], where: at("packages/game-protocol/src/rules.ts", "WARP_MS = 1_000"),
    fr: { name: "Changer d'endroit d'un coup", detail: "écart entre deux", why: "Une porte, la carte, l'arrivée : le jeu n'en enchaîne pas deux dans la même seconde. Sans écart, ce serait courir sans limite.", reached: "Le joueur est remis où il était." },
    en: { name: "Moving somewhere at once", why: "A door, the map, the arrival: the game never chains two within a second. Without a gap it would be running without limit.", reached: "The player is put back where they were." } },
  { id: "game-signs", area: "game", guards: "safety", origin: "computed", value: [[2, ""], [20, ""]], where: at("packages/game-protocol/src/rules.ts", "SIGNS_PER_S = 2"),
    fr: { name: "Tenue, familier, banc et émote", detail: "par seconde / d'un coup", why: "Chacun part à tout le monde et fait redessiner un personnage : à 60 joueurs, 26 Mbit/s au pire. Un réseau bloqué peut livrer 10 s d'un coup.", reached: "La page attend son tour ; au-delà, la connexion est coupée." },
    en: { name: "Look, pet, bench and emote: per second / at once", why: "Each goes to everyone and redraws a character: with 60 players, 26 Mbit/s at worst. A stalled network may deliver 10 s at once.", reached: "The page waits its turn; past that, the connection is cut." } },
  { id: "game-snapshot", area: "gameData", guards: "time", origin: "computed", value: [[1, "min"]], where: at("apps/web/src/server/world.ts", "WORLD_KEPT_MS = 60_000"),
    fr: { name: "Relevé du monde", detail: "durée de vie", why: "Ce qu'il montre se lit en minutes et en heures (« là depuis 2 min », la dernière heure) : plus frais ne se verrait pas, et tous les joueurs partagent un seul calcul.", reached: "Recalculé à la demande suivante ; tout de suite quand un réglage, la liste des salons, un skill, sa caboche ou une version change, et pour une page qui se met à écouter." },
    en: { name: "The world's snapshot", why: "What it shows reads in minutes and hours (here for 2 min, the last hour): fresher wouldn't show, and all players share one computation.", reached: "Worked out again at the next request; at once when a setting, the channel list, a skill, its mind or a version changes, and for a page that starts listening." } },
  { id: "game-releases", area: "gameData", guards: "time", origin: "computed", value: [[500, ""]], where: at("packages/db/src/repositories/releases.ts", "RELEASES_MAX = 500"),
    fr: { name: "Versions dans le relevé du monde", detail: "les plus récentes", why: "Ce que charge la page Versions, où le jeu lit leurs notes : le mur des chroniques en montre 33 et l'étagère un registre par mois, sans une fiche qu'on ne pourrait pas ouvrir. Environ 75 octets chacune.", reached: "Les plus anciennes ne sont ni au mur ni sur l'étagère, comme sur le site." },
    en: { name: "Versions in the world's snapshot", why: "What the Versions page loads, where the game reads their notes: the chronicles' wall shows 33 and the shelf one register a month, none that couldn't be opened. About 75 bytes each.", reached: "The oldest are neither on the wall nor on the shelf, as on the site." } },
  { id: "game-mind", area: "gameData", guards: "context", origin: "computed", value: [[30, ""]], where: at("packages/db/src/repositories/site-pages.ts", "MIND_VERSIONS = 30"),
    fr: { name: "Versions de son esprit", detail: "les plus récentes", why: "Deux réflexions par jour : environ 15 jours. La tapisserie du donjon en montre 11, le rouleau tient les autres ; la page Caboche et le jeu lisent la même liste.", reached: "Les plus anciennes restent en base, sans être montrées." },
    en: { name: "Versions of its mind", why: "Two reflections a day: about 15 days. The keep's tapestry shows 11 and the roll holds the rest; the Caboche page and the game read the same list.", reached: "Older ones stay in the database, not shown." } },
  { id: "game-panels", area: "gameData", guards: "time", origin: "computed", value: [[1, "min"], [5, "min"], [30, "s"], [15, "s"]], where: at("apps/game/src/client/net/site.ts", "MINUTE_FRESH_MS = 60_000"),
    fr: { name: "Panneaux du jeu", detail: "salle d'attente / le reste / après un échec / attente d'une réponse", why: "La salle d'attente se lit en minutes ; le reste change au rythme d'une passe, toutes les 5 min. Un panneau se redessine deux fois par seconde : sans écart, un échec serait redemandé à chaque fois.", reached: "Redemandé au regard suivant ; en attendant, l'ancien reste affiché." },
    en: { name: "The game's panels: waiting room / the rest / after a failure / waiting for an answer", why: "The waiting room reads in minutes; the rest changes with a pass, every 5 min. A panel is redrawn twice a second: without a gap, a failure would be asked again each time.", reached: "Asked again at the next look; meanwhile the old one stays." } },
  { id: "game-live", area: "gameLive", guards: "time", origin: "computed", value: [[0.4, "s"], [1, "min"], [2, "min"], [12, "min"]], where: at("apps/web/src/server/world-live.ts", "DEBOUNCE_MS = 400"),
    fr: { name: "Ce qui se passe, raconté au jeu", detail: "regroupement / relecture complète / jusqu'où elle remonte / pour une action confirmée", why: "Une action s'écrit en plusieurs fois : l'écran direct attend autant. La relecture rattrape un avis de la base perdu, et remonte deux fois son écart, car une ligne porte l'heure du début de son écriture ; une action porte celle de sa demande, et se confirme pendant 10 min.", reached: "Un avis perdu se voit à la relecture suivante." },
    en: { name: "What happens, told to the game: grouping / full reading / how far back it goes / for a confirmed action", why: "One action is written in several goes: the live screen waits as long. The full reading catches a lost notice from the database, and goes back twice its interval, as a row bears the time its writing began; an action bears the time it was asked for, and can be confirmed for 10 min.", reached: "A lost notice shows at the next reading." } },
  { id: "game-live-rows", area: "gameLive", guards: "time", origin: "computed", value: [[200, "lines"]], where: at("packages/db/src/repositories/world-live.ts", "ROWS_MAX = 200"),
    fr: { name: "Lignes par relecture du direct", detail: "par table, les plus récentes", why: "Deux minutes à 100 messages par minute, plus qu'une soirée animée : au-delà, le bourg ne pourrait plus montrer chaque lettre.", reached: "Les plus anciennes ne sont pas racontées ; les totaux du relevé restent justes." },
    en: { name: "Rows per reading of what happens, by table", why: "Two minutes at 100 messages a minute, more than a busy evening: beyond that the town could no longer show each letter.", reached: "The oldest aren't told; the snapshot's totals stay right." } },
  { id: "game-waiting", area: "gameLive", guards: "time", origin: "computed", value: [[5, "s"]], where: at("apps/web/src/server/world-live.ts", "WAITING_KEPT_MS = 5_000"),
    fr: { name: "L'attente, partagée entre les joueurs", detail: "durée de vie", why: "Une page ne la redemande pas plus souvent : elle n'a jamais deux fois la même, et tous partagent un seul calcul.", reached: "Recalculée à la demande suivante ; tout de suite quand un réglage ou la passe avance." },
    en: { name: "The waiting room, one answer for all players", why: "A page asks no more often, so it never gets the same one twice.", reached: "Worked out at the next request; at once when a setting or the round moves." } },
  { id: "game-huts", area: "gameLive", guards: "time", origin: "computed", value: [[3, ""], [15, "min"]], where: at("packages/game-protocol/src/snapshot.ts", "HUTS_MAX = 3"),
    fr: { name: "Cabanes des messages privés", detail: "nombre / silence qui en libère une", why: "Le terrain près de la route de l'est en porte trois. Le silence est celui qui termine une conversation pour l'analyse.", reached: "Une conversation de plus n'a pas de cabane tant qu'aucune ne se libère : ses lettres ne se voient pas, ses décisions comptent." },
    en: { name: "The huts of private messages: how many / the silence that frees one", why: "The land by the east road holds three. The silence is what ends a conversation for the analysis.", reached: "One more conversation has no hut until one is free: its letters don't show, its decisions count." } },
  { id: "game-stream-check", area: "gameLive", guards: "safety", origin: "computed", value: [[25, "s"]], where: at("apps/web/src/server/app.ts", "HEARTBEAT_MS = 25_000"),
    fr: { name: "Droit d'écouter le direct du jeu, revérifié", detail: "écart", why: "Le signe de vie du flux, que Cloudflare couperait après 100 s de silence : deux petites requêtes par joueur.", reached: "Session finie, départ du serveur ou droits changés : le flux se ferme." },
    en: { name: "The right to listen to the game's stream, checked again", why: "The stream's own sign of life, as Cloudflare cuts a silent one after 100 s: two small queries per player.", reached: "Session over, gone from the server or other rights: the stream closes." } },
  { id: "game-again", area: "gameLive", guards: "time", origin: "computed", value: [[5, "s"], [1, "min"], [15, "s"]], where: at("apps/game/src/client/game/data/live.js", "REREAD_MS = 5000"),
    fr: { name: "Ce que la page du jeu relit", detail: "le monde et l'attente / le journal du jour / après une coupure", why: "Une rafale d'événements ne fait qu'une relecture ; le journal suit le rythme de la page Journal ; 15 s couvrent un redémarrage du site.", reached: "Ce qui est montré reste jusqu'à la relecture suivante." },
    en: { name: "Read again: world and waiting room / journal / after a cut", why: "A burst makes one reading; the Journal page's pace; a restart.", reached: "What is shown stays." } },
  { id: "game-letters", area: "gameLive", guards: "time", origin: "eye", value: [[90, "s"], [40, "s"]], where: at("apps/game/src/client/game/data/flows.js", "TRAY_S = 90"),
    fr: { name: "Une lettre du jeu qui attend", detail: "la décision du bot / sa pile", why: "Le bot décide en quelques secondes, et ne dit rien d'un message lu avec le suivant. La pile vient de la relecture de l'attente, 15 s au pire.", reached: "La lettre continue sans décision, ou se range sans pile." },
    en: { name: "A letter that waits: for a decision / for its pile", why: "It decides within seconds, or never when read with the next one. The pile's reading takes 15 s at worst.", reached: "It goes on without." } },
  { id: "game-trial-memory", area: "gameTrial", guards: "safety", origin: "computed", value: [[128, "MB"], [384, "MB"]], where: at("docker/essai.sh", "NEEDED_MB=384"),
    fr: { name: "Essai du jeu", detail: "sa mémoire / mémoire libre pour le lancer", why: "Comme le vrai jeu, qui en prend 37 Mo. Pour le lancer, il faut aussi la place du second site que démarre une mise à jour : 256 Mo.", reached: "L'essai est coupé, ou ne démarre pas. Le reste ne bouge pas." },
    en: { name: "A trial of the game: its memory / free memory to start it", why: "The same as the real game, which takes 37 MB. Starting it also leaves room for the second site an update starts, 256 MB.", reached: "The trial is killed, or doesn't start. Nothing else moves." } },
  { id: "game-trial-wait", area: "gameTrial", guards: "time", origin: "computed", value: [[5, "s"]], where: at("apps/web/src/server/game.ts", "TRIAL_TIMEOUT_MS = 5_000"),
    fr: { name: "Attente de l'essai", detail: "avant sa réponse", why: "Le délai de son contrôle de santé : au-delà, Docker le dit malade aussi.", reached: "« Aucun essai en cours »." },
    en: { name: "Waiting for a trial's answer", why: "The timeout of its health check: past that, Docker calls it sick too.", reached: "The page says nothing is being tried." } },
  { id: "game-trial-list", area: "gameTrial", guards: "safety", origin: "computed", value: [[64, "KB"]], where: at("apps/web/src/server/game.ts", "TRIAL_TEXT_MAX = 64 * 1024"),
    fr: { name: "Page et réglages de l'essai", detail: "ce que le site en lit", why: "Sa page pèse 9 Ko, et 64 Ko font environ 200 essais à cinq variantes. Compté une fois décompressé : une réponse sans fin prendrait la mémoire du site.", reached: "« Aucun essai en cours », ou l'essai ne se règle pas." },
    en: { name: "A trial's page and list of settings, as the site reads them", why: "Its page is 9 KB, and 64 KB are some 200 trials with five variants each. Counted once unpacked: an answer without end would take the site's memory.", reached: "The page says nothing is being tried, or the trial can't be set." } },
  { id: "game-trial-cpu", area: "gameTrial", guards: "safety", origin: "computed", value: [[50, "%"], [64, ""]], where: at("docker/essai.compose.yml", "cpus: 0.5"),
    fr: { name: "Processeur et fils de l'essai", detail: "part d'un cœur / fils d'exécution", why: "Le double de ce que prend le jeu avec 60 joueurs qui courent (23 %). 11 fils au repos, 17 au plus haut mesurés.", reached: "L'essai ralentit, ou n'ouvre plus de fil. Le reste ne bouge pas." },
    en: { name: "A trial's processor and threads: share of a core / threads", why: "Twice what the game takes with 60 people running (23 %). 11 threads at rest and 17 at most were measured.", reached: "The trial slows down, or opens no more threads. Nothing else moves." } },
  { id: "game-trial-log", area: "gameTrial", guards: "safety", origin: "computed", value: [[2, "MB"]], where: at("docker/essai.compose.yml", 'max-file: "2"'),
    fr: { name: "Journal de l'essai", detail: "sa taille", why: "Sur le disque de la base de données. 2 Mo font environ 10 000 lignes, et seules les 20 dernières sont lues.", reached: "Les plus anciennes lignes s'effacent." },
    en: { name: "A trial's log", why: "On the disk of the database. 2 MB are some 10,000 lines, and only the last 20 are read.", reached: "The oldest lines go." } },
  { id: "game-trial-changes", area: "gameTrial", guards: "context", origin: "computed", value: [[200, ""]], where: at("packages/db/src/repositories/settings.ts", "TRIAL_LOG_MAX = 200"),
    fr: { name: "Changements de l'essai", detail: "combien sont gardés", why: "200 fois 200 octets font 40 Ko, relus en entier à chaque ouverture de la page.", reached: "Le plus ancien s'efface." },
    en: { name: "Changes of a trial kept", why: "200 times 200 bytes are 40 KB, read whole each time the page opens.", reached: "The oldest goes." } },

  // Discord
  { id: "discord-message", area: "discord", guards: "discord", origin: "imposed", value: [[2000, "chars"]], where: at("packages/core/src/content.ts", "DISCORD_MAX = 2_000"),
    fr: { name: "Message envoyé", detail: "longueur", why: "La limite de Discord.", reached: "La suite part dans un autre message, coupée sur une phrase." },
    en: { name: "Message sent", why: "Discord's limit.", reached: "The rest goes in another message, split on a sentence." } },
  { id: "discord-status", area: "discord", guards: "discord", origin: "imposed", value: [[5, "s"]], where: at("apps/bot/src/units/accounts.ts", "STATUS_EVERY_MS = 5_000"),
    fr: { name: "Pastille d'ARCHIVE-1 à 8", detail: "écart entre deux changements", why: "Discord accepte 5 changements de statut par 20 s et coupe la connexion au-delà.", reached: "Le dernier état demandé part à la fin de l'attente." },
    en: { name: "Status dot of ARCHIVE-1 to 8", why: "Discord takes 5 status changes per 20 s and drops the connection past that.", reached: "The last state asked for goes out once the wait is over." } },
  { id: "discord-poll", area: "discord", guards: "discord", origin: "imposed", value: [[10, ""], [55, "chars"], [168, "h"]], where: at("apps/bot/src/tools/actions.ts", "answers: z.array(z.string().min(1).max(55)).min(2).max(10)"),
    fr: { name: "Sondage", detail: "réponses / longueur / durée", why: "Les limites des sondages Discord.", reached: "Refusé, il le dit." },
    en: { name: "Poll", why: "Discord's poll limits.", reached: "Refused, and it says so." } },
  { id: "discord-names", area: "discord", guards: "discord", origin: "imposed", value: [[32, "chars"], [100, "chars"]], where: at("apps/bot/src/tools/actions.ts", "nickname: z.string().max(32)"),
    fr: { name: "Pseudo / nom de salon", detail: "longueur", why: "Les limites de Discord.", reached: "Refusé, il le dit." },
    en: { name: "Nickname / channel name", why: "Discord's limits.", reached: "Refused, and it says so." } },
  { id: "discord-file", area: "discord", guards: "discord", origin: "imposed", value: [[10, "MB"]], where: at("apps/bot/src/discord/send-tools.ts", "FILE_MAX_BYTES = 10 * 1024 * 1024"),
    fr: { name: "Fichier qu'il dépose", detail: "CSV ou PDF, taille", why: "La limite d'envoi de Discord sur un serveur sans boost, bots compris.", reached: "Refusé, il le dit." },
    en: { name: "File it posts", why: "Discord's upload limit on a server without boosts, bots included.", reached: "Refused, and it says so." } },
];

/** The list in French, with its labels, as the site shows it. The game isn't in it until members can play. */
export function limitsView() {
  return {
    items: LIMITS.filter((l) => !l.area.startsWith("game")).map((l) => ({ id: l.id, area: l.area, guards: l.guards, origin: l.origin, value: limitValue(l, "fr"), file: l.where.file, name: l.fr.name, detail: l.fr.detail, why: l.fr.why, reached: l.fr.reached })),
    areas: LIMIT_AREAS.filter((k) => !k.startsWith("game")).map((k): [string, string] => [k, LIMIT_LABELS.area[k][0]]),
    guards: LIMIT_GUARDS.map((k): [string, string] => [k, LIMIT_LABELS.guards[k][0]]),
    origins: LIMIT_ORIGINS.map((k): [string, string] => [k, LIMIT_LABELS.origin[k][0]]),
  };
}

/** The limits page of the docs, made from the list above (docs/limits.md). */
export function limitsMarkdown(): string {
  const lines = [
    "# Limits",
    "",
    "Every limit in the code, by area. This page is made from `packages/core/src/limits.ts`, where each limit names the line that sets it; the site shows the same list in Système, Coûts et tokens.",
    "",
    "Where the number comes from: **measured on a bench**, **set after prod** (something went wrong), **picked by eye** (to check against data), **imposed** (Discord's limit) or **worked out** (from a price or a quota).",
  ];
  for (const area of LIMIT_AREAS) {
    const limits = LIMITS.filter((l) => l.area === area);
    if (!limits.length) continue;
    lines.push("", `## Limits: ${LIMIT_LABELS.area[area][1].toLowerCase()}`, "");
    for (const l of limits) {
      lines.push(`- **${l.en.name}**: ${limitValue(l, "en")}. Guards ${LIMIT_LABELS.guards[l.guards][1]}, ${LIMIT_LABELS.origin[l.origin][1]}. ${l.en.why} When reached: ${l.en.reached.charAt(0).toLowerCase()}${l.en.reached.slice(1)} (\`${l.where.file}\`)`);
    }
  }
  return `${lines.join("\n")}\n`;
}
