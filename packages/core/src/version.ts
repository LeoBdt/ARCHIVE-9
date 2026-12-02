// Three syllables of two letters, each a consonant and a vowel, so every name reads easily
// and le direct can drop them in one by one.
const STARTS = ["No", "Ka", "Mi", "Ve", "Sy", "Lu", "Ny", "Sa", "Zé", "Ta", "Ri", "Ko", "Né", "Da", "Fi", "Ro"];
const MIDDLES = ["va", "li", "ra", "lè", "ru", "ly", "na", "ma", "no", "se", "ta", "vo", "ri", "ze", "mé", "lo"];
const ENDS = ["he", "ro", "ne", "re", "lo", "ra", "xa", "ny", "ka", "ve", "mi", "sé", "no", "ry", "za", "té"];

/** An invented word for a deployment (« Novahe »), always the same for a given commit. */
export function versionName(sha: string): string | null {
  if (!/^[0-9a-f]{8,40}$/i.test(sha)) return null;
  const [a = 0, b = 0, c = 0] = [0, 2, 4].map((i) => parseInt(sha.slice(i, i + 2), 16));
  return `${STARTS[a % 16] ?? ""}${MIDDLES[b % 16] ?? ""}${ENDS[c % 16] ?? ""}`;
}

/** « Novahe (a1b2c3d) », or « dev » for a local run without a commit. */
export function versionLabel(sha: string | undefined): string {
  const name = sha ? versionName(sha) : null;
  return name && sha ? `${name} (${sha.slice(0, 7)})` : "dev";
}
