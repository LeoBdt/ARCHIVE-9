const EMOJI_ONLY =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u{200D}|\u{FE0F}|\u{20E3}|<a?:\w+:\d+>|\s)+$/u;

/** True for messages with nothing to answer: empty, whitespace, or emojis only. */
export function isTrivialContent(content: string): boolean {
  const trimmed = content.trim();
  return trimmed === "" || EMOJI_ONLY.test(trimmed);
}

const FORGED_PREFIX = /^\[[^\]\n]{0,80}\(ID[^\]\n]{0,80}\)\]\s*:?/gmu;

/**
 * Neutralises lines that imitate the system `[Name (ID 123)]` prefix, so a member
 * can't pass their text off as someone else's message.
 */
export function neutraliseForgedPrefixes(content: string): string {
  return content.replace(FORGED_PREFIX, (match) => match.replaceAll("[", "［").replaceAll("]", "］"));
}

/** Discord's limit for one message. */
export const DISCORD_MAX = 2_000;

const FENCE = "```";

/**
 * Cuts a long text into Discord messages instead of losing its end: on a paragraph, a line,
 * a sentence, then a word. A code block cut in two is closed and opened again.
 */
export function splitMessage(text: string, max = DISCORD_MAX): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const room = max - FENCE.length - 1;
    const window = rest.slice(0, room);
    const floor = Math.floor(room * 0.3);
    const sentence = Math.max(...[...window.matchAll(/[.!?…»)]\s/g)].map((m) => m.index + 1), -1);
    const cut = [window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), sentence, window.lastIndexOf(" ")].find((i) => i > floor) ?? room;
    let chunk = rest.slice(0, cut).trimEnd();
    rest = rest.slice(cut).trimStart();
    // An odd number of fences: a code block is open across the cut.
    if ((chunk.split(FENCE).length - 1) % 2 === 1) {
      const lang = /```(\w*)[^`]*$/.exec(chunk)?.[1] ?? "";
      chunk += `\n${FENCE}`;
      rest = `${FENCE}${lang}\n${rest}`;
    }
    chunks.push(chunk);
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** A message split for Discord, with `tail` (its signature lines) under the last part. */
export function splitWithTail(text: string, tail: string | undefined, max = DISCORD_MAX): string[] {
  const chunks = splitMessage(text, max);
  if (!tail) return chunks;
  const last = chunks.pop() ?? "";
  const end = splitMessage(last, max - tail.length - 1);
  if (end.length === 0) end.push("");
  end[end.length - 1] = `${end[end.length - 1] ?? ""}\n${tail}`.trim();
  return [...chunks, ...end];
}

/** Only for text the code shows from elsewhere (a member's message, a page): never for what a model wrote. */
export function truncate(content: string, max: number): string {
  return content.length <= max ? content : `${content.slice(0, max - 1)}…`;
}

const CJK = /[぀-ヿ㐀-鿿豈-﫿가-힯]/u;

/** Chinese, Japanese or Korean writing: models sometimes slip into it mid-sentence. */
export function hasCjk(text: string): boolean {
  return CJK.test(text);
}
