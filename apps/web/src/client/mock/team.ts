// « L'équipe » on made-up data, in its situations, picked with ?scn= (calme, tour, soir, web, pause, eteint, reunion).
import { UNIT_IDS, type UnitId } from "@archive-9/core";
import type { TeamNow, TeamUnit, TeamView, TeamWork } from "../team-types.ts";
import { journal } from "./data.ts";
import { heldNow, life } from "./life.ts";

const MIN = 60_000;
const HALF = 30 * MIN;
const scn = () => new URLSearchParams(location.search).get("scn") ?? "calme";
const iso = (minutesAgo: number) => new Date(Date.now() - minutesAgo * MIN).toISOString();

type Row = [minutesAgo: number, what: string, bad?: true];
interface Made {
  works: Row[];
  /** Works per half hour in the evening, to fill the day behind the ones above. */
  heat: number;
  figures: [string, string][];
  model: string | null;
  passUsd: number;
  cap: [label: string, spentUsd: number, capUsd: number, stops: boolean] | null;
}
const FLASH = "deepseek-v4.1-flash-1214 · Token Pass";

const MADE: Record<UnitId, Made> = {
  9: {
    works: [[3, "Réponse à Maëlle dans #jeux-vidéo-et-consoles"], [11, "Réaction 💀 au message de Bastien dans #général"], [26, "Réponse à Yanis dans #dev-et-bidouille"], [48, "Silence dans #labo : Nico parlait à Jean Pascal, pas à moi"], [97, "Réponse à Lou dans #général"], [331, "Réflexion de midi"]],
    heat: 3,
    figures: [["47", "réponses"], ["19", "réactions"], ["31", "silences choisis"], ["2", "réflexions"]],
    model: FLASH,
    passUsd: 0.412,
    cap: ["Réponses", 0.004, 1, false],
  },
  1: {
    works: [[2, "Pas pour ARCHIVE-9 : Nico répond à Sacha sur la caméra"], [3, "Pour ARCHIVE-9 : Maëlle lui demande son avis"], [12, "Pas pour ARCHIVE-9 : conversation entre Lou et Bastien"], [52, "Jean Pascal laissé sans réponse dans #labo : trop de réponses d'affilée entre bots"], [121, "Pour ARCHIVE-9 : son nom, et une question"]],
    heat: 8,
    figures: [["214", "tris"], ["48", "pour ARCHIVE-9"], ["1", "skill refusée"], ["0,7 s", "par tri (médiane)"]],
    model: "gpt-oss-120b",
    passUsd: 0,
    cap: ["Tri", 0.066, 0.2, false],
  },
  2: {
    works: [[6, "Analyse : 125 messages, 7 fragments"], [41, "Analyse : 34 messages, 2 fragments"], [71, "Analyse : 88 messages, 5 fragments"], [126, "Analyse : 41 messages, rien à noter"], [243, "Analyse : 9 messages, 1 fragment"]],
    heat: 1.2,
    figures: [["23", "analyses"], ["612", "messages lus"], ["37", "fragments notés"], ["1", "info écartée"]],
    model: FLASH,
    passUsd: 0.118,
    cap: ["Analyse", 0, 0.1, true],
  },
  3: {
    works: [[1170, "Dossier de Jean-Baptiste : 3 en moins, 2 déplacés"], [1171, "Dossier de Lou : 4 déplacés, 1 réécrit"], [1172, "Dossier du serveur : 6 en moins, 3 déplacés, 2 réécrits"], [1173, "Dossier de Sacha : 1 déplacé"], [1174, "Dossier de Clara : rien à ranger"], [1175, "Dossier de Yanis : 1 en moins, 2 déplacés, 1 réécrit"]],
    heat: 0,
    figures: [["6", "dossiers rangés"], ["10", "fragments en moins"], ["12", "déplacés"], ["4", "réécrits"]],
    model: FLASH,
    passUsd: 0.014,
    cap: ["Rangement, par soir", 0, 0.05, false],
  },
  4: {
    works: [[5, "Résumé du dossier de Yanis, 1 ligne de carte"], [70, "Résumé du dossier de Lou"], [1165, "Résumé du dossier de Sacha, 1 ligne de carte"], [1166, "Résumé du dossier de Jean-Baptiste"], [1167, "Résumé du dossier de Maëlle, 1 ligne de carte"]],
    heat: 0,
    figures: [["5", "rapports réécrits"], ["3", "lignes de carte changées"], ["31", "dossiers à jour"], ["0", "en retard"]],
    model: FLASH,
    passUsd: 0.009,
    cap: ["Avec l'analyse", 0, 0.1, true],
  },
  5: {
    works: [[26, "« raspberry pi 4 linker cannot find -lssl cross compile » : 5 résultats"], [27, "Page lue : raspberrypi.stackexchange.com"], [160, "« date sortie patch 1.4 factorio space age » : 5 résultats"], [161, "forums.factorio.com : la page n'a pas répondu", true], [402, "« horaires bibliothèque universitaire nantes 23 décembre » : 4 résultats"], [775, "« score lyon nantes » : 5 résultats"]],
    heat: 0,
    figures: [["5", "sorties"], ["4", "recherches"], ["1", "page lue"], ["1", "sans résultat"]],
    model: null,
    passUsd: 0,
    cap: ["Web", 0.054, 0.1, true],
  },
  6: {
    works: [[4, "GIF regardé"], [29, "Fichier lu : TXT"], [85, "commandes-du-serveur.pdf tiré pour Clara (22 Ko)"], [133, "Image regardée"], [290, "Image illisible, aucun modèle n'a répondu", true], [512, "Image regardée"]],
    heat: 0.8,
    figures: [["17", "pièces"], ["14", "images et GIF"], ["2", "fichiers lus"], ["1", "fichier tiré"]],
    model: FLASH,
    passUsd: 0.021,
    cap: ["Images et fichiers", 0, 0.1, true],
  },
  7: {
    works: [[9, "Sacha dans « Vocal du soir », avec #Q2M8XT"], [10, "Nico dans « Vocal du soir », sans fragment"], [64, "Maëlle dans « Vocal du soir », avec #8RD4KP"], [212, "Bastien dans « Ranked », avec #Z91CWB"], [213, "« Ranked » : Lou arrive, mais pas de voix", true]],
    heat: 0,
    figures: [["4", "accueils"], ["5", "personnes"], ["1", "sans voix"], ["2", "salons"]],
    model: "mai-voice-2.1-flash",
    passUsd: 0,
    cap: ["Voix", 0.021, 0.5, true],
  },
  8: {
    works: [[33, "Raisons d'une réponse relues à la demande de Yanis"], [175, "Santé regardée à la demande de Clara"], [388, "Notes de la version Novahe"], [389, "Le bot a redémarré"]],
    heat: 0,
    figures: [["4", "contrôles"], ["3", "erreurs"], ["3", "pannes rattrapées"], ["Novahe", "version en route"]],
    model: FLASH,
    passUsd: 0.003,
    cap: null,
  },
};

/** The rest of the day: more in the evening, nearly nothing at night, the same at every reload. */
function filler(id: UnitId, from: number): Row[] {
  const { heat, works } = MADE[id];
  let seed = id * 977 + 13;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const oldest = works.at(-1)?.[0] ?? 0;
  return Array.from({ length: 48 }, (_, i) => i).flatMap((i) => {
    const at = from + i * HALF;
    const h = new Date(at).getHours();
    const n = Math.round(heat * (h < 2 ? 0.8 : h < 9 ? 0.03 : h < 18 ? 0.7 : 1.5) * (0.4 + 1.4 * rand()));
    return Array.from({ length: n }, (_, k): Row => [(Date.now() - at) / MIN - (k * 30) / (n + 1), works[(i + k) % works.length]?.[1] ?? ""]).filter(([age]) => age > oldest);
  });
}

export function team(): TeamView {
  const from = (Math.floor(Date.now() / HALF) - 47) * HALF;
  const rows = journal(null).rows;
  return {
    from: new Date(from).toISOString(),
    units: UNIT_IDS.map((id): TeamUnit => {
      const made = MADE[id];
      const keys = rows.filter((r) => r.unit === id).map((r) => r.key);
      const works = [...made.works, ...filler(id, from)]
        .sort((a, b) => a[0] - b[0])
        .map(([age, what, bad], i): TeamWork => ({ at: iso(age), what, key: keys[i % keys.length] ?? null, day: new Date().toLocaleDateString("sv-SE"), ...(bad ? { bad } : {}) }));
      const spent = id === 5 && scn() === "web" ? 0.104 : (made.cap?.[1] ?? 0);
      return {
        id,
        works,
        figures: made.figures,
        model: made.model,
        passUsd: made.passUsd,
        life: life(id),
        cap: made.cap ? { label: made.cap[0], spentUsd: spent, capUsd: made.cap[2], stops: made.cap[3], freeAt: spent >= made.cap[2] ? iso(-105) : null } : null,
      };
    }),
  };
}

const VOICE: [UnitId, string] = [7, "En vocal, « Vocal du soir », 3 personnes"];
const JOBS: Record<string, [UnitId, string][]> = {
  calme: [VOICE],
  tour: [[1, "Trie un message de Nico dans #général"], [2, "Lit 3 conversations, 125 messages"], [6, "Regarde une image ou un fichier"], VOICE],
  soir: [[3, "Range le dossier de Lou, 5 sur 12"], [7, "En vocal, « Ranked », 5 personnes"]],
  web: [[9, "Répond à Clara dans #général"]],
  reunion: [[9, "Mène la réunion"], ...([1, 2, 3, 4, 5, 6, 7, 8] as const).map((u): [UnitId, string] => [u, "En réunion"])],
  pause: [[2, "Lit 1 conversation, 48 messages"]],
};

export function teamNow(): TeamNow {
  return {
    now: iso(0),
    offlineSince: scn() === "eteint" ? iso(42) : null,
    accounts: scn() === "eteint" ? [] : [9, 1, 2, 3, 4, 5, 6, 7, 8],
    meeting: heldNow(),
    pausedSince: scn() === "pause" ? iso(15) : null,
    jobs: (JOBS[scn()] ?? []).map(([unit, what], i) => ({ unit, what, since: iso(i / 2) })),
  };
}
