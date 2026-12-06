import { normaliseName } from "./directory.ts";

/** It waits this long after someone sits down before welcoming them. */
export const WELCOME_DELAY_MS = 10_000;
/** Back within this time (a dropped connection, a quick break): no second welcome. */
export const RETURN_GRACE_MS = 30 * 60_000;
/** Quiet time between two welcomes, so arrivals one after the other don't become a stream. */
export const WELCOME_GAP_MS = 20_000;
export const MAX_WELCOMES_PER_HOUR = 12;
/** Past this many people arriving together, a plain hello to the group. */
export const MAX_NAMED_GUESTS = 4;
/** Someone who connected this recently counts as arriving when it walks into their channel. */
export const FRESH_CONNECTION_MS = 60_000;

export interface VoiceChannelInfo {
  id: string;
  /** Humans in it, bots left out. */
  humans: number;
  /** It can connect and speak there. */
  joinable: boolean;
}

/**
 * Where it should be: the joinable channel with the most humans. It stays where it is on a
 * tie, so it doesn't hop back and forth. Null when nobody is in voice.
 */
export function pickVoiceChannel(channels: readonly VoiceChannelInfo[], current: string | null): string | null {
  const open = channels.filter((c) => c.joinable && c.humans > 0);
  const most = Math.max(0, ...open.map((c) => c.humans));
  if (most === 0) return null;
  const here = open.find((c) => c.id === current);
  if (here?.humans === most) return here.id;
  return open.find((c) => c.humans === most)?.id ?? null;
}

interface Pending {
  id: string;
  at: number;
}

/**
 * Who is waiting for a welcome, and when the next one may be said. Pure: every call is given
 * the time, so tests can drive it.
 */
export class WelcomeQueue {
  private pending: Pending[] = [];
  /** Last time each person was in its channel, or left voice. */
  private readonly lastSeen = new Map<string, number>();
  private readonly given: number[] = [];
  private lastEnd = Number.NEGATIVE_INFINITY;
  private busy = false;

  /** Someone sat down in its channel. False when they were around too recently to be welcomed. */
  arrive(id: string, at: number): boolean {
    const seen = this.lastSeen.get(id);
    if (seen !== undefined && at - seen < RETURN_GRACE_MS) return false;
    if (!this.pending.some((p) => p.id === id)) this.pending.push({ id, at });
    return true;
  }

  /** Someone left its channel, or voice altogether. Gone before their welcome: as if they never came. */
  leave(id: string, at: number): void {
    const waited = this.pending.some((p) => p.id === id);
    this.pending = this.pending.filter((p) => p.id !== id);
    if (!waited) this.lastSeen.set(id, at);
  }

  /** These people are around now: a later return within the grace time stays quiet. */
  seen(ids: Iterable<string>, at: number): void {
    for (const id of ids) this.lastSeen.set(id, at);
  }

  /** Forgets who was waiting: it left the channel. */
  clear(): void {
    this.pending = [];
  }

  waiting(): string[] {
    return this.pending.map((p) => p.id);
  }

  /**
   * The people to welcome now, all those waiting at once; or when to look again; or null when
   * nobody waits.
   */
  next(now: number): { guests: string[] } | { at: number } | null {
    if (this.pending.length === 0) return null;
    if (this.busy) return { at: now + 1_000 };
    const oldest = Math.min(...this.pending.map((p) => p.at));
    const hourAgo = now - 60 * 60_000;
    const recent = this.given.filter((t) => t > hourAgo);
    const capFree = recent.length < MAX_WELCOMES_PER_HOUR ? now : (recent[recent.length - MAX_WELCOMES_PER_HOUR] ?? now) + 60 * 60_000;
    const at = Math.max(oldest + WELCOME_DELAY_MS, this.lastEnd + WELCOME_GAP_MS, capFree);
    if (at > now) return { at };
    const guests = this.pending.map((p) => p.id);
    this.pending = [];
    this.busy = true;
    for (const id of guests) this.lastSeen.set(id, now);
    return { guests };
  }

  /** The welcome is said (or given up): the gap starts now. */
  done(now: number, spoke: boolean): void {
    this.busy = false;
    this.lastEnd = now;
    if (spoke) this.given.push(now);
    while (this.given.length > MAX_WELCOMES_PER_HOUR * 2) this.given.shift();
  }
}

// Origins, religion, orientation, disability and health, sex, and private matters: never read aloud.
const SENSITIVE = [
  /\b(origines?|ethni\w*|racis\w*|racial\w*|immigr\w*|sans papiers|nationalit\w*|couleur de peau|arabes?|maghreb\w*|africain\w*|asiatiques?|rebeus?|renois?|feujs?)\b/,
  /\b(religi\w*|musulman\w*|islam\w*|chretien\w*|catholique\w*|cathos?|protestant\w*|juifs?|juives?|judai\w*|bouddhi\w*|hindou\w*|athees?|croyant\w*|pratiquant\w*|mosquee\w*|eglises?|synagogues?|ramadan|careme|dieu|allah|jesus|coran|bible|halal|casher|kippa|voilee?s?)\b/,
  /\b(gays?|homos?|homosex\w*|lesbienne\w*|bisex\w*|heteros?|heterosex\w*|queer|trans|transgenre\w*|non binaire\w*|orientation|coming out|lgbt\w*|pd|tapettes?|tarlouzes?)\b/,
  /\b(handicap\w*|autis\w*|asperger|tdah|hyperacti\w*|dyslex\w*|dyspra\w*|bipolaire\w*|schizo\w*|depress\w*|anxi\w*|burn ?out|psy|psychiatr\w*|psychologue\w*|therap\w*|suicid\w*|maladies?|malades?|cancer\w*|diabet\w*|epilep\w*|hopital|hopitaux|chirurgi\w*|medicaments?|antidepresseurs?|sourde?s?|aveugles?|fauteuil roulant|enceinte|grossesse|avort\w*|fausse couche)\b/,
  /\b(sexe|sexuel\w*|sexy|porno?\w*|nudes?|baise\w*|baiser|coucher avec|branl\w*|masturb\w*|penis|bites?|chattes?|seins?|capotes?|preservatifs?|fetich\w*|kinks?|onlyfans|plan cul|cul|vierges?|puceau|pucelle|erotique\w*)\b/,
  /\b(adresse|telephone|numero de|mot de passe|mdp|salaires?|dettes?|endette\w*|divorc\w*|rupture|largue\w*|son ex|sa ex|mon ex|ex copine|ex copain|petite amie|petit ami|copine|en couple|celibataire|crush|deces|deuil|enterrement|decede\w*|garde a vue|prison|casier judiciaire|drogues?|cocaine|alcoolique\w*)\b/,
];

/** A fragment about what someone is, their body, their sex life or their private matters. */
export function isSensitiveFragment(content: string): boolean {
  const text = normaliseName(content);
  return SENSITIVE.some((pattern) => pattern.test(text));
}

export interface WelcomeCandidate {
  ref: string;
  category: string;
  content: string;
}

/**
 * A few fragments for one welcome, from different drawers when possible, drawn at random
 * so the same few don't always come up. Sensitive ones are left out.
 */
export function sampleFragments<T extends WelcomeCandidate>(candidates: readonly T[], max: number, random: () => number = Math.random): T[] {
  const pool = candidates.filter((c) => !isSensitiveFragment(c.content));
  const shuffled = pool
    .map((c) => ({ c, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.c);
  const picked: T[] = [];
  const drawers = new Set<string>();
  for (const c of shuffled) {
    if (picked.length >= max) break;
    if (!drawers.has(c.category)) {
      picked.push(c);
      drawers.add(c.category);
    }
  }
  for (const c of shuffled) {
    if (picked.length >= max) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return picked;
}

/** A display name a voice can say: emoji and decorations out, the username when nothing is left. */
export function spokenName(displayName: string | null, username: string): string {
  const clean = (s: string) =>
    s
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[^\p{L}\p{N}\s'’-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  return clean(displayName ?? "") || clean(username) || "toi";
}

/** What a speech synthesis can read: no markdown, links, tags, fragment codes or emoji, and not too long. */
export function speakable(text: string, max = 400): string {
  const clean = text
    .replace(/<@!?\d+>/g, "")
    .replace(/<#\d+>/g, "ce salon")
    .replace(/<a?:(\w+):\d+>/g, "")
    .replace(/https?:\/\/\S+/g, "le lien")
    .replace(/#[A-Z0-9]{6}\b/g, "")
    .replace(/-# .*$/gm, "")
    .replace(/[*_~`>|#]/g, "")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Reads a PCM WAV file (16-bit): its sample rate, channels and samples. */
export function readWav(bytes: Uint8Array): { rate: number; channels: number; samples: Int16Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number) => String.fromCharCode(bytes[at] ?? 0, bytes[at + 1] ?? 0, bytes[at + 2] ?? 0, bytes[at + 3] ?? 0);
  if (text(0) !== "RIFF" || text(8) !== "WAVE") throw new Error("not a WAV file");
  let at = 12;
  let rate = 0;
  let channels = 0;
  while (at + 8 <= bytes.length) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt ") {
      channels = view.getUint16(at + 10, true);
      rate = view.getUint32(at + 12, true);
      if (view.getUint16(at + 22, true) !== 16) throw new Error("only 16-bit WAV");
    } else if (id === "data") {
      if (!rate || !channels) throw new Error("no format before the audio");
      const end = Math.min(bytes.length, at + 8 + size);
      const samples = new Int16Array(Math.floor((end - at - 8) / 2));
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(at + 8 + i * 2, true);
      return { rate, channels, samples };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("no audio data");
}

/** Any 16-bit PCM to 48 kHz stereo interleaved, what Discord plays. */
export function toDiscordPcm(samples: Int16Array, rate: number, channels: number): Int16Array {
  const frames = Math.floor(samples.length / channels);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += samples[i * channels + c] ?? 0;
    mono[i] = sum / channels;
  }
  const outFrames = Math.floor((frames * 48_000) / rate);
  const out = new Int16Array(outFrames * 2);
  for (let i = 0; i < outFrames; i++) {
    const pos = (i * rate) / 48_000;
    const j = Math.floor(pos);
    const t = pos - j;
    const value = Math.round((mono[j] ?? 0) * (1 - t) + (mono[Math.min(j + 1, frames - 1)] ?? 0) * t);
    out[i * 2] = value;
    out[i * 2 + 1] = value;
  }
  return out;
}
