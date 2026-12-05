const TAGS: Record<string, string> = { em: "*", i: "*", strong: "**", b: "**", u: "__", s: "~~", strike: "~~", del: "~~", code: "`" };
const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&mdash;": "\u2014", "&ndash;": "\u2013" };
const TLDS = "fr|com|net|org|io|gg|dev|app|xyz|me|tv|eu|co|be|ch|ca|uk|de|info|ai|ly|to|sh|so|site|online|tech|fm|link|games|wiki";
// A domain nobody wrote a scheme for: not after "://", "@", a dot or a slash.
const BARE_LINK = new RegExp(`(?<![\\w/@.:-])((?:[a-z0-9-]+\\.)+(?:${TLDS}))(?![\\w-])(\\/[^\\s<>()\\[\\]]*[^\\s<>()\\[\\].,;:!?'"])?`, "gi");
// Code blocks and inline code are left as they are.
const CODE = /(```[\s\S]*?```|`[^`\n]*`)/g;
// Spaces around a dash, without crossing a line.
const S = "[ \\t\\u00a0\\u202f]*";
const DASH = "[\\u2013\\u2014]+";

/** Em and en dashes are a model tic: a range keeps a hyphen, a line start becomes a bullet, the rest a comma. */
function dropDashes(text: string): string {
  return text
    .replace(new RegExp(`(\\d)${S}${DASH}${S}(?=\\d)`, "g"), "$1-")
    .replace(new RegExp(`(^|[\\s(])${DASH}(?=\\d)`, "gm"), "$1-")
    .replace(new RegExp(`^([ \\t]*)${DASH}${S}`, "gm"), "$1- ")
    .replace(new RegExp(`${S}${DASH}${S}(?=[.,;:!?…)\\]»"]|$)`, "gm"), "")
    .replace(new RegExp(`([.,;:!?…])${S}${DASH}${S}`, "g"), "$1 ")
    .replace(new RegExp(`\\(${S}${DASH}${S}`, "g"), "(")
    .replace(new RegExp(`${S}${DASH}${S}`, "g"), ", ");
}

function fixProse(text: string): string {
  const prose = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*/gi, "\n")
    .replace(/<p>/gi, "")
    .replace(/<a\s+href="([^"]+)"\s*>([^<]*)<\/a>/gi, (_m, href: string, label: string) => (label && label !== href ? `${label} (${href})` : href))
    .replace(/<(\/?)(em|i|strong|b|u|s|strike|del|code)>/gi, (_m, _slash: string, tag: string) => TAGS[tag.toLowerCase()] ?? "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos|mdash|ndash);/g, (m) => ENTITIES[m] ?? m)
    // gpt-oss writes « bande‑son » with a non-breaking hyphen (U+2011): a plain one reads the same everywhere.
    .replace(/\u2011/g, "-");
  return dropDashes(prose).replace(BARE_LINK, (_m, domain: string, path: string | undefined) => `https://${domain}${path ?? ""}`);
}

/**
 * Last pass on what ARCHIVE-9 sends: HTML the model wrote by habit becomes Discord
 * markdown, a bare domain gets its https://, so Discord makes it a link,
 * non-breaking hyphens become plain ones and em or en dashes go.
 */
export function cleanOutgoing(text: string): string {
  return text
    .split(CODE)
    .map((part, i) => (i % 2 === 1 ? part : fixProse(part)))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
