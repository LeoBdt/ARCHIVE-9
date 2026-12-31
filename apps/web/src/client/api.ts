export interface Viewer {
  id: string;
  name: string;
  avatar: string | null;
  isAdmin: boolean;
  isOwner: boolean;
  optedOut: boolean;
  /** The hub's third door and what is behind it. Only there for someone it leads somewhere. */
  game?: { door: Way; ways: Way[] };
}

export interface Way {
  href: string;
  name: string;
  text: string;
  icon: "keep" | "wrench" | "sliders";
  /** A page of the site; the others are pages of their own. */
  inside?: true;
}

export type FeedKind = "learned" | "action" | "skill" | "relation" | "memory" | "system";
export type MoodIcon = "neutral" | "amused" | "curious" | "tired" | "annoyed" | "glitch";
export type SelfSource = "initial" | "reflection" | "rollback" | "midday";

export interface Home {
  counts: { messages: number; facts: number; dossiers: number; skills: number };
  closest: { id: string; name: string; isBot: boolean; avatar: string | null; tagline: string | null; affinity: number; trust: number; messages: number; facts: number }[];
  skills: { name: string; kind: "triggered" | "permanent"; rule: string; author: string | null; uses: number; expiresAt: string | null }[];
  feed: { at: string; kind: FeedKind; text: string }[];
  mood: string | null;
  icon: MoodIcon | null;
  moodAt: string | null;
  moodSource: SelfSource | null;
  status: string | null;
  statusAt: string | null;
  paused: boolean;
  version: { label: string; startedAt: string } | null;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`HTTP ${String(status)}`);
    this.status = status;
  }
}

export async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin" });
  if (!response.ok) throw new HttpError(response.status);
  return (await response.json()) as T;
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `HTTP ${String(response.status)}`);
  return data;
}

/** Starts the Discord login; Better Auth answers with the URL to go to. */
export async function signIn(): Promise<void> {
  const response = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "discord", callbackURL: "/", errorCallbackURL: "/acces?erreur=1" }),
  });
  const body = (await response.json()) as { url?: string };
  if (body.url) window.location.assign(body.url);
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  window.location.assign("/acces");
}

export type FactNature = "fact" | "reported" | "probable_joke" | "inference";

export interface Category {
  key: string;
  label: string;
  color: string;
  createdBy?: string;
  createdAt?: string;
  /** Made for this dossier only. */
  personal?: boolean;
  reason?: string | null;
}

/** Someone the Royaume page names. */
export interface RoyaumePerson {
  id: string;
  name: string;
  avatar: string | null;
  isBot: boolean;
}

export interface RoyaumeChannel {
  id: string;
  name: string;
  category: string | null;
  topic: string | null;
  listened: boolean;
  n: number;
  lastHour: number;
  /** Messages in this hour of the day, on average over the last 90 days. */
  usual: number;
  lastAt: string | null;
  /** Who wrote here in the last 45 minutes, newest first. */
  here: (RoyaumePerson & { at: string })[];
}

/** A fragment of the server's dossier; channel is a public channel's name, else null. */
export interface RoyaumeFragment {
  ref: string;
  content: string;
  category: string;
  createdAt: string;
  channel: string | null;
}

export interface RoyaumeStats {
  now: string;
  bots: boolean;
  hour: number;
  today: { n: number; people: number };
  /** The best day before today. */
  record: { day: string; n: number; people: number } | null;
  hours: { today: number[]; usual: number[] };
  channels: RoyaumeChannel[];
  privateChannels: number;
  members: { people: number; bots: number };
  firstAt: string | null;
  pairs: { a: RoyaumePerson; b: RoyaumePerson; n: number; link: { ref: string; content: string; memberId: string } | null }[];
  pairCount: number;
  server: {
    id: string;
    name: string;
    facts: number;
    lastFactAt: string | null;
    report: { text: string; at: string; facts: number } | null;
    jokes: { total: number; latest: RoyaumeFragment[] };
    noted: RoyaumeFragment[];
  } | null;
  runningJokes: { list: string[]; at: string } | null;
  /** ARCHIVE-9's status line, as on Discord; null when paused. */
  status: string | null;
}

/** One channel's sheet. */
export interface RoyaumeRoom {
  writers: (RoyaumePerson & { n: number })[];
  fragments: RoyaumeFragment[];
}

export interface DossierSummary {
  id: string;
  name: string;
  aliases: string[];
  isBot: boolean;
  isWebhook: boolean;
  avatar: string | null;
  tagline: string | null;
  affinity: number | null;
  trust: number | null;
  facts: number;
  messages: number;
  firstSeenAt: string;
  changedAt: string | null;
}

export interface Fact {
  id: string;
  category: string;
  nature: FactNature;
  confidence: number;
  content: string;
  reportedByName: string | null;
  source: string | null;
  sourceMessageId: string | null;
  /** #K7QX3M, never changes. */
  ref: string;
  /** Arrival order in the dossier, to sort by; never shown. */
  number: number;
  createdAt: string;
  /** Messages it was read from. */
  sources: number;
  corrected: { at: string; by: string | null; reason: string; before: string } | null;
}

export interface RelationEvent {
  affinityDelta: number;
  trustDelta: number;
  reason: string;
  sourceMessageId: string | null;
  createdAt: string;
}

export interface Dossier {
  id: string;
  name: string;
  aliases: string[];
  isBot: boolean;
  /** Discord has no account behind this ID: a webhook posting as someone. */
  isWebhook: boolean;
  /** What deleting it takes away; only the owner gets it, only for a webhook. */
  erase: { messages: number; facts: number; elsewhere: number } | null;
  /** The server's own dossier: no relationship, no messages of its own. */
  isServer: boolean;
  avatar: string | null;
  isMine: boolean;
  canEdit: boolean;
  firstSeenAt: string;
  summary: string | null;
  tagline: string | null;
  summaryAt: string | null;
  messages: number;
  relationship: { affinity: number; trust: number; feeling: string | null; howTheyTreatMe: string | null } | null;
  facts: Fact[];
  categories: Category[];
  events: RelationEvent[];
  history: { day: string; affinity: number; trust: number }[];
  changedAt: string | null;
  /** The six base fields, then the lines ARCHIVE-9 added (removed ones too, for the past). Empty for the server. */
  card: CardLine[];
  /** Older states of the fragments, for the dossier at a date. */
  past: PastFact[];
  /** Drawn from the messages at each opening; null for the server. */
  stats: DossierStats | null;
}

export interface CardValue {
  value: string;
  note: string | null;
  /** Each fragment it comes from, and its identifier now (merges followed); null when gone. */
  refs: { ref: string; now: string | null }[];
  unsure: boolean;
  saidAt: string | null;
  validFrom: string;
  supersededAt: string | null;
  /** Who wrote it on the site; null when ARCHIVE-9 did. */
  by: string | null;
  reason: string | null;
}

export interface CardLine {
  key: string;
  label: string;
  /** When ARCHIVE-9 had this line on the card; empty for the six base fields. */
  periods: { reason: string; addedAt: string; removedAt: string | null }[];
  hidden: boolean;
  /** Oldest first; empty when hidden from this viewer. */
  values: CardValue[];
}

export interface PastFact {
  ref: string;
  category: string;
  nature: FactNature;
  confidence: number;
  content: string;
  number: number;
  createdAt: string;
  endedAt: string;
}

export interface DossierStats {
  /** 90 days, weekday (0 = Monday) × hour. */
  heat: number[][];
  heatTotal: number;
  weeks: { week: string; n: number }[];
  /** Public channels by name; null = the others together. */
  channels: { name: string | null; n: number }[];
  lastAt: string | null;
  lastChannel: string | null;
  peers: { id: string; name: string; avatar: string | null; n: number }[];
}

export interface MessageContext {
  found: boolean;
  isDm?: boolean;
  hidden?: boolean;
  channelName?: string | null;
  link?: string | null;
  at?: string;
  messages?: { id: string; author: string; content: string; at: string; isTarget: boolean }[];
}

export interface Relations {
  people: { id: string; name: string; isBot: boolean; avatar: string | null; affinity: number; trust: number; feeling: string | null; week: number; weekTrust: number; changedAt: string }[];
  moves: { memberId: string; name: string; avatar: string | null; affinityDelta: number; trustDelta: number; reason: string; sourceMessageId: string | null; createdAt: string }[];
}

export interface SelfStateView {
  mood: string;
  opinions: string[];
  runningJokes: string[];
  notes: string;
  resolutions?: string[];
  icon?: MoodIcon;
}

export interface Esprit {
  history: { version: number; label: number; state: SelfStateView; source: SelfSource; createdAt: string }[];
  pending: { id: string; author: string; content: string; about: string | null; source: string; createdAt: string }[];
  reviewed: {
    id: string;
    author: string;
    content: string;
    about: string | null;
    source: string;
    verdict: "adopted" | "partial" | "ignored" | null;
    verdictReason: string | null;
    reviewedLabel: number | null;
    reviewedAt: string;
    createdAt: string;
  }[];
  status: string | null;
  version: { label: string; startedAt: string } | null;
  reflectionHours: { midday: number; evening: number };
  paused: boolean;
}

export interface SkillView {
  id: string;
  name: string;
  kind: "triggered" | "permanent";
  triggers: string[];
  rule: string;
  authorId: string | null;
  author: string | null;
  channelId: string | null;
  channelName: string | null;
  memberId: string | null;
  memberName: string | null;
  uses: number;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  revisions: number;
  canEdit: boolean;
}

export interface SkillRevision {
  name: string;
  kind: string;
  triggers: string[];
  rule: string;
  editedBy: string | null;
  createdAt: string;
}

export interface RequestView {
  id: string;
  kind: string;
  status: "pending" | "running" | "done" | "failed";
  steps: { at: string; kind: "step" | "say" | "error"; text: string }[];
  result: Record<string, unknown> | null;
  createdAt: string;
  finishedAt: string | null;
}


export interface Release {
  id: string;
  kind: "core" | "site" | "screen";
  label: string;
  sha: string;
  previousSha: string | null;
  comment: string | null;
  items: { text: string; sha: string; type?: "new" | "changed" | "fixed" | "removed" }[];
  commits: { sha: string; title: string }[];
  createdAt: string;
}

export interface SystemView {
  /** OpenRouter's count against ours, per UTC day, and how each cost is known. */
  openrouter: {
    days: { day: string; openrouterUsd: number; countedUsd: number; unknown: number; from: string; to: string; open: boolean }[];
    sources: { source: "exact" | "reported" | "estimated" | "free" | "token-pass" | null; calls: number; costUsd: number }[];
    balanceUsd: number | null;
    takenAt: string | null;
  };
  daily: { day: string; task: string; costUsd: number; calls: number; inputTokens: number; outputTokens: number; reasoningTokens: number; cachedInputTokens: number; passDebitUsd: number; errors: number }[];
  byModel: {
    task: string;
    model: string;
    provider: string;
    calls: number;
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    costUsd: number;
    /** What its Token Pass calls were worth at the public price; null off the pass. */
    passUsd: number | null;
    upstreams: string[] | null;
    medianMs: number | null;
    errors: number;
    fallbacks: number;
    served: string[] | null;
  }[];
  byPerson: { id: string; name: string; avatar: string | null; costUsd: number; replies: number }[];
  last24: { costUsd: number; replyCostUsd: number; calls: number; errors: number };
  speed: { median: number | null; p95: number | null };
  releases: { core: Release[]; site: Release[] };
  budgets: { key: BudgetKey; inForce: number; spent: number; passCalls: number; source: "env" | "site" | "default" }[];
  limits: LimitsView;
  paused: boolean;
  version: { label: string; startedAt: string } | null;
  /** Vercel's Token Pass: null before its first reading (no key, or no pass). */
  pass: TokenPassView | null;
  chains: ChainsView;
}

/** Amounts in dollars of the subscription, as Vercel counts the pass, unless « public price » is said. */
export interface TokenPassView {
  takenAt: string;
  grantedUsd: number;
  usedUsd: number;
  monthStartsAt: string;
  monthEndsAt: string | null;
  /** Public price per dollar of the subscription (×10 for DeepSeek). */
  marketRatio: number | null;
  /** Our own count at the public price. */
  ourMonthUsd: number;
  /** Where the month ends at the pace of the last 7 days. */
  projectedShare: number | null;
  window: { startedAt: string; endsAt: string | null; usedUsd: number | null; limitUsd: number | null; ourUsd: number; calls: number; cacheShare: number | null } | null;
  windows: { startedAt: string; endsAt: string | null; open: boolean; usedUsd: number | null; limitUsd: number | null; ourUsd: number; calls: number; fullAt: string | null; fallbacks: number | null }[];
  byTask: { task: string; passCalls: number; passUsd: number; fallbacks: number; costUsd: number }[];
}

/** The chains the bot published, the pass's pauses running, Vercel's versions it doesn't use yet. */
export interface ChainsView {
  chains: { task: string; models: string[] }[];
  publishedAt: string | null;
  pauses: { id: string; reason: string; until: string }[];
  fresh: { id: string; pinned: string; seenAt: string }[];
}

export type PassAlert =
  | { kind: "window" | "month"; share: number; usedUsd: number; limitUsd: number; endsAt: string | null }
  | { kind: "pause"; reason: string; until: string; model: string }
  | { kind: "version"; version: string; pinned: string; seenAt: string };

/** Every limit of the code, with the French labels of its areas, guards and origins. */
export interface LimitsView {
  items: { id: string; area: string; guards: string; origin: string; value: string; file: string; name: string; detail: string; why: string; reached: string }[];
  areas: [string, string][];
  guards: [string, string][];
  origins: [string, string][];
}

export interface SettingsView {
  paused: boolean;
  spontaneity: number;
  showFallbackTag: boolean;
  showModelAlways: boolean;
  showWebSources: boolean;
  botLoopMax: number;
  listenedChannelIds: string[];
  reflectionHours: { midday: number; evening: number };
  tidyDryRun: boolean;
  voicePresence: boolean;
  channels: { id: string; name: string; category: string | null; isPublic?: boolean; voice?: boolean }[];
  /** Listened channels that can still be read back once, and how many messages at most. */
  catchUp: { ready: string[]; max: number };
  budgets: BudgetsView;
}

export type BudgetKey = "reply" | "triage" | "analysis" | "vision" | "voice" | "web";
export type BudgetChoices = Record<BudgetKey, { source: "env" | "site"; usd: number }>;

/** The daily caps: who decides each one, what the .env says, what applies, what was spent over 24 h. */
export interface BudgetsView {
  choices: BudgetChoices;
  env: Partial<Record<BudgetKey, number>>;
  defaults: Record<BudgetKey, number>;
  inForce: Record<BudgetKey, number>;
  spent: Record<BudgetKey, number>;
}

export interface AccessRow {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  isAdmin: boolean;
  isOwner: boolean;
}

export interface SearchFragment {
  id: string;
  ref: string;
  memberId: string;
  memberName: string;
  avatar: string | null;
  category: string;
  categoryLabel: string | null;
  nature: FactNature;
  confidence: number;
  content: string;
  createdAt: string;
}

export interface SearchMessage {
  id: string;
  channelId: string;
  channelName: string | null;
  isDm: boolean;
  authorId: string;
  authorName: string;
  avatar: string | null;
  content: string;
  images: string[] | null;
  files: { name: string; summary: string | null; problem: string | null }[] | null;
  createdAt: string;
}

export interface SearchView {
  empty?: true;
  tookMs: number;
  people: { id: string; name: string }[];
  fragments: SearchFragment[];
  messages: SearchMessage[];
  dossiers: { id: string; name: string; username: string; avatar: string | null; tagline: string | null; facts: number }[];
  skills: { id: string; name: string; kind: string; rule: string; authorName: string | null; createdAt: string }[];
  journal: { id: string; messageId: string; channelName: string | null; authorName: string; content: string | null; sent: string | null; createdAt: string }[];
  relations: { memberId: string; memberName: string; affinityDelta: number; trustDelta: number; reason: string; createdAt: string }[];
  query: { text: string; phrases: string[] };
}

export interface FactOperationView {
  id: string;
  memberId: string;
  memberName: string;
  factId: string | null;
  ref: string | null;
  op: "move" | "rewrite" | "merge" | "delete" | "drawer" | "field_add" | "field_set" | "field_remove" | "field_hide";
  status: "done" | "planned" | "applied" | "dismissed" | "failed";
  reason: string;
  details: {
    before?: string;
    after?: string;
    from?: string;
    to?: string;
    merged?: { id: string; ref: string; content: string }[];
    drawer?: { key: string; label: string };
    field?: { key: string; label: string; before?: string | null; after?: string | null; refs?: string[]; hidden?: boolean; by?: string };
  };
  run: "nightly" | "cleanup" | "analysis" | "site";
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface NoteView {
  id: string;
  kind: "gap" | "wish";
  content: string;
  reason: string | null;
  label: number | null;
  source: "reflection" | "conversation";
  status: "open" | "done" | "declined" | "later";
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
}

export interface TechniqueView {
  isOwner: boolean;
  tidyDryRun: boolean;
  operations: FactOperationView[];
  notes: NoteView[];
  drawers: { key: string; label: string; reason: string | null; owner: string | null; member_id: string | null; count: number; created_at: string }[];
  storage: { counts: Record<string, number | string | null>; tables: { name: string; bytes: number; rows: number }[] };
}

/** How the live screen ("le direct") behaves: values only, the labels are the site's. */
export interface LiveScreenSettings {
  rotation: { key: string; seconds: number; on: boolean }[];
  music: { on: boolean; music: number; effects: number; parts: Record<string, boolean> };
  night: { start: number; end: number; mute: boolean; dim: boolean; sunrise: boolean };
  milestones: Record<string, number>;
  ages: Record<string, boolean>;
  audience: { machine: boolean; names: boolean };
  animations: Record<string, { image: boolean; sound: boolean }>;
}

/** What one kiosk changes from the general settings, by section; a missing section follows them. */
export type ScreenOverrides = Partial<Pick<LiveScreenSettings, "rotation" | "music" | "night" | "audience" | "animations">>;

/** A page showing le direct right now. */
export interface OpenScreen {
  id: string;
  name: string;
  /** The kiosk key it came with; null in a browser. */
  keyId: string | null;
  kind: "kiosque" | "navigateur";
  since: string;
  sound: boolean;
  music: string | null;
}

export interface ScreenKey {
  id: string;
  /** The screen's name. */
  name: string;
  /** The member it belongs to. */
  owner: string;
  settings: ScreenOverrides;
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  isMine: boolean;
}

export interface DirectView {
  settings: LiveScreenSettings;
  screens: OpenScreen[];
  keys: ScreenKey[];
  /** What the viewer's next screen will be called. */
  nextName: string;
  lastMilestone: { label: string; at: string } | null;
}

/** What is being tried, set by those who may. Its words come with it: this code goes to everyone, and says nothing of it. */
export interface TrialsView {
  running: boolean;
  state: string;
  version: { name: string; href: string | null } | null;
  link: { href: string; text: string } | null;
  /** Each reads « value, label », or how long ago and when for a date. */
  facts: { label: string; value?: string; at?: string; share?: number }[];
  itemsTitle: string;
  says: string;
  /** `first`: what the version starts with. */
  items: { id: string; name: string; about: string | null; choices: { id: string; name: string }[]; choice: string; first: string }[];
  saves: { prefix: string; title: string; text: string; before: string; button: string; ask: string; done: string; none: string };
  logTitle: string;
  log: { at: string; by: string | null; what: string; from: string | null; to: string }[];
}

export interface TesterRow {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  level: string | null;
  /** Let in when and by whom, and when they last opened it; null before the site kept it. */
  since: string | null;
  by: string | null;
  opened: string | null;
  /** Still on the server. */
  here: boolean;
}

export interface TestersView {
  title: string;
  levels: { id: string; name: string }[];
  people: TesterRow[];
}
