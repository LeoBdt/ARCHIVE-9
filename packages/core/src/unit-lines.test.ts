import { describe, expect, it } from "vitest";
import { tallyTidy } from "./tidy.ts";
import { healthLine, ofWhom, onBehalf, passLine, releaseLine, startLine, taskWords, tidyLine, tidyWork, tookWords } from "./unit-lines.ts";

const every = [0, 0.34, 0.67, 0.99].map((n) => () => n);

describe("the units' own lines", () => {
  it("3 says its evening round is the usual one, on nobody's order", () => {
    for (const random of every) {
      const line = tidyLine({ dossiers: 6, done: 14, planned: 2 }, random);
      expect(line).toMatch(/soir/);
      expect(line).toMatch(/personne|hors de toute demande/);
      expect(line).toMatch(/6 dossiers relus.*14 changements, 2 propositions qui attendent un admin\.$/);
      expect(tidyLine({ dossiers: 1, done: 0, planned: 0 }, random)).toMatch(/1 dossier relu, tout était à sa place\.$/);
    }
  });

  it("names a task, and never a channel it wasn't given", () => {
    expect(taskWords("tidy_dossier", { whose: ofWhom("Lou") })).toBe("le rangement du dossier de Lou");
    expect(taskWords("rewrite_report", { whose: ofWhom("Alice") })).toBe("la réécriture du rapport d'Alice");
    expect(taskWords("tidy_dossier", { whose: ofWhom(null) })).toBe("le rangement du dossier du serveur");
    expect(taskWords("read_channel", { channel: "labo" })).toBe("la lecture de #labo");
    expect(taskWords("read_channel", { channel: null })).toBe("la lecture d'un salon privé");
    expect(taskWords("web_search", { about: "les sorties" })).toBe("une recherche sur le web (les sorties)");
  });

  it("counts what a tidy did, one by one", () => {
    const row = (op: string, status = "done", merged = 0) => ({ op, status, merged });
    expect(tidyWork(tallyTidy([row("merge", "done", 2), row("merge", "done", 1), row("rewrite"), row("move"), row("delete"), row("merge", "planned", 1)]))).toEqual([
      "2 fusions",
      "1 fragment reformulé",
      "1 fragment déplacé",
      "1 fragment supprimé",
      "1 proposition qui attend un admin",
    ]);
    expect(tidyWork(tallyTidy([]))).toEqual([]);
  });

  it("4 starts without a figure, 2 and 3 with theirs", () => {
    for (const random of every) {
      expect(startLine(3, "de Lou", 42, random)).toMatch(/dossier de Lou.*42 fragments/);
      expect(startLine(2, "#labo", 1, random)).toMatch(/#labo.*1 message/);
      expect(startLine(4, "de Lou", 42, random)).not.toMatch(/\d/);
    }
  });

  it("8 tells a version, a pass gone dry and the state of the machines", () => {
    expect(releaseLine("Novahe", ["Le tri est plus rapide.", "Autre"])).toBe("Nouvelle version dans le moteur : Novahe. Le plus gros morceau : Le tri est plus rapide.");
    expect(releaseLine("Novahe", [])).toBe("Nouvelle version dans le moteur : Novahe.");
    expect(passLine(false, "GPT-OSS chez Groq", "jusqu'à 21:14")).toBe("Le Token Pass est à sec pour cette fenêtre de 5 h. C'est GPT-OSS chez Groq qui tourne à la place, jusqu'à 21:14.");
    expect(healthLine({ calls: 120, failed: 0, resting: 1, pending: 1 })).toBe("Contrôle des machines : 120 appels sur 24 h, aucun raté, 1 modèle au repos, 1 message en attente d'analyse.");
  });

  it("rounds a duration, and says who speaks for whom", () => {
    expect([200, 40_000, 125_000].map(tookWords)).toEqual(["1 s", "40 s", "2 min"]);
    expect(onBehalf(3, "C'est fait.")).toBe("De la part d'ARCHIVE-3, Le Concierge : C'est fait.");
  });
});
