import { describe, expect, it } from "vitest";
import { strayNumbers } from "./numbers.ts";

describe("strayNumbers", () => {
  it("finds the numbers no source gives, in digits or in words", () => {
    const facts = ["dossiers rangés : 12", "coût : 0,5 $", "1 234 messages"];
    expect(strayNumbers("Douze dossiers, 1234 messages, pour 0.5 $.", facts)).toEqual([]);
    expect(strayNumbers("J'ai rangé 14 dossiers et trois tiroirs.", facts)).toEqual(["14", "trois"]);
    expect(strayNumbers("Une vingtaine de dossiers.", facts)).toEqual(["Une vingtaine"]);
  });

  it("reads compound words as one number", () => {
    expect(strayNumbers("vingt-quatre, quatre-vingt-dix-sept, soixante et onze, trois cent douze, deux mille", ["24 ; 97 ; 71 ; 312 ; 2000"])).toEqual([]);
    expect(strayNumbers("deux trois dossiers", ["2 et 3"])).toEqual([]);
  });

  it("reads hours whatever their shape", () => {
    expect(strayNumbers("Rendez-vous à 21h30.", ["21:30"])).toEqual([]);
    expect(strayNumbers("Rendez-vous à 9 h.", ["21:30"])).toEqual(["9"]);
  });

  it("leaves alone what counts nothing", () => {
    expect(strayNumbers("Le 3 et ARCHIVE-8 ont raison, tous les deux. Un dossier tout neuf, en deux mots. <@123456789012345678>, on est d'accord à 100 %.", [])).toEqual([]);
    expect(strayNumbers("Demande au 8.", [])).toEqual([]);
    expect(strayNumbers("Neuf dossiers, le 3 décembre.", [])).toEqual(["3", "Neuf"]);
  });

  it("wants every fragment reference to come from somewhere", () => {
    expect(strayNumbers("C'est dans #K7QX3M.", ["#K7QX3M · 0.9"])).toEqual([]);
    expect(strayNumbers("C'est dans #K7QX3M.", ["#B2CD3E"])).toEqual(["#K7QX3M"]);
  });
});
