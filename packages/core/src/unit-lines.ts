// What ARCHIVE-1, 2, 3, 5 and 6 say on their own: written by the code, so it costs nothing and never makes anything up.

const pick = <T>(lines: readonly T[], random: () => number): T => lines[Math.floor(random() * lines.length)] ?? (lines[0] as T);
const s = (n: number) => (n > 1 ? "s" : "");

/** 1 closes a loop between bots, until a human writes. */
export function doorLine(bot: string, random: () => number = Math.random): string {
  return pick(
    [
      `On ferme. ${bot}, reviens avec un humain.`,
      `${bot}, ça fait assez d'allers-retours entre machines. La porte rouvre au prochain humain.`,
      `Stop ici : deux bots qui se répondent, ça ne finit jamais. Un humain et je rouvre.`,
      `Porte fermée pour les bots. ${bot} n'a rien fait de mal, c'est la règle de la maison.`,
      `Le chef a assez parlé avec ${bot}. J'attends quelqu'un de vivant.`,
    ],
    random,
  );
}

/** 3's report, once the evening tidy is done. */
export function tidyLine(report: { dossiers: number; done: number; planned: number }, random: () => number = Math.random): string {
  const { dossiers, done, planned } = report;
  const files = `${String(dossiers)} dossier${s(dossiers)}`;
  if (done === 0 && planned === 0) {
    return pick([`Tour du soir fait : ${files}, rien à redire. Ça m'inquiète presque.`, `${files} relu${s(dossiers)} ce soir, tout était à sa place.`, `Rien à ranger ce soir, et pourtant j'ai ouvert ${files}.`], random);
  }
  const work = [done ? `${String(done)} changement${s(done)}` : "", planned ? `${String(planned)} proposition${s(planned)} qui ${planned > 1 ? "attendent" : "attend"} un admin` : ""].filter(Boolean).join(", ");
  return pick([`Tour du soir terminé : ${files}, ${work}.`, `${files} rangé${s(dossiers)} ce soir : ${work}. Essuyez vos pieds.`, `J'ai passé le balai dans ${files} : ${work}.`, `Ménage fait. ${files}, ${work}.`], random);
}

/** 5 brings its sources itself. `sources` is the line ARCHIVE-9 would have put under its answer. */
export function sourcesLine(sources: string, random: () => number = Math.random): string {
  const said = sources.replace(/^-# /, "");
  return `${pick(["J'en reviens.", "Rapporté de dehors.", "C'est moi qui suis sorti.", "Pour vérifier :"], random)} ${said.charAt(0).toUpperCase()}${said.slice(1)}`;
}

/** 6 drops the file itself. */
export function fileLine(names: string[], random: () => number = Math.random): string {
  const many = names.length > 1;
  return pick(many ? ["Tout chaud.", "Imprimés, vérifiés.", "Voilà les tirages."] : ["Tout chaud.", "Imprimé, vérifié.", "Voilà le tirage.", "Attention, l'encre est fraîche."], random);
}

/** 2 and 3 say an order is done; `result` is a whole sentence. */
export function orderLine(result: string, random: () => number = Math.random): string {
  return `${pick(["C'est fait.", "Voilà.", "Terminé."], random)} ${result}`;
}
