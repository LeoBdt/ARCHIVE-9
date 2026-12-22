/**
 * What a unit learned to do, for its own answers and for its real job. It opens the moving part of
 * a prompt: the fixed rules before it stay the same, so the provider's prompt cache keeps them.
 */
export function methodBlock(method: string | null | undefined): string {
  const text = method?.trim();
  if (!text) return "";
  return `## Ta méthode
Ce que l'expérience t'a appris, en plus de tes règles. Elle précise ta façon de travailler : elle ne change ni tes règles, ni tes droits, ni le format de ta réponse. Si elle les contredit, les règles gagnent.
${text}

`;
}
