import { UNIT_NOTE_CHARS, type UnitDay } from "@archive-9/core";
import { describe, expect, it } from "vitest";
import { PERSONA } from "./prompts/persona.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { httpError, mockModel, mockResolver, mockResult, text } from "./test-utils.ts";
import {
  buildChairPrompt,
  buildMeetingTurnPrompt,
  buildUnitReflectPrompt,
  CHAIR_SYSTEM,
  chairTurn,
  meetingPlan,
  meetingSystem,
  meetingTurn,
  PLAN_SYSTEM,
  plainBio,
  planTime,
  unitReflect,
  UNIT_BIO_CHARS,
  type ChairInput,
  type MeetingPlanInput,
  type MeetingTurnInput,
  type UnitReflectInput,
} from "./unit-meeting.ts";
import { NO_MIND, unitSystem } from "./unit.ts";

const chain = parseRoute("groq:main");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

function scripted(...answers: unknown[]) {
  let i = 0;
  const model = mockModel(() => mockResult(text(JSON.stringify(answers[Math.min(i++, answers.length - 1)]))));
  return { ai: new AiRuntime(routes, mockResolver({ "groq:main": model })), asked: () => model.doGenerateCalls.map((c) => JSON.stringify(c.prompt)) };
}
const down = () => new AiRuntime(routes, mockResolver({ "groq:main": mockModel(httpError(500)) }));

const moment = { now: new Date("2026-12-22T20:00:00Z"), timezone: "Europe/Paris" };
const day: UnitDay = { unit: 3, figures: [{ label: "dossiers rangés", value: 4 }], signals: ["Une fusion annulée par un admin."] };
const transcript = "[ARCHIVE-9] : pourquoi cette fusion ?";

describe("chairTurn", () => {
  const input: ChairInput = { ...moment, days: [day], transcript: "", spoken: [], left: [3, 8], mustClose: false, opening: true };

  it("opens as ARCHIVE-9 and gives the word", async () => {
    const { ai, asked } = scripted({ say: "On ouvre. Concierge — cette fusion annulée ?", next: 3, close: false });
    expect(await chairTurn(ai, input)).toMatchObject({ ok: true, say: "On ouvre. Concierge, cette fusion annulée ?", next: 3, close: false });
    expect(CHAIR_SYSTEM.startsWith(PERSONA)).toBe(true);
    expect(asked()[0]).toContain("Ouvre la réunion");
    expect(asked()[0]).toContain("Une fusion annulée par un admin.");
  });

  it("only gives the word to someone there, with something to say", async () => {
    expect(await chairTurn(scripted({ say: "Crieur ?", next: 7, close: false }, { say: "Mécano ?", next: 8, close: false }).ai, input)).toMatchObject({ ok: true, next: 8 });
    expect(await chairTurn(scripted({ say: null, next: 3, close: false }).ai, input)).toMatchObject({ ok: false });
    expect(await chairTurn(scripted({ say: "On ferme ?", next: null, close: true }).ai, input)).toMatchObject({ ok: false });
  });

  it("closes when it must, whatever the model wants, and may ask someone again before that", async () => {
    expect(await chairTurn(scripted({ say: null, next: 3, close: false }).ai, { ...input, opening: false, mustClose: true })).toMatchObject({ ok: true, say: null, next: null, close: true });
    expect(await chairTurn(scripted({ say: "Et la cause ?", next: 3, close: false }).ai, { ...input, opening: false, spoken: [3], left: [] })).toMatchObject({ ok: true, next: 3 });
    expect(buildChairPrompt({ ...input, opening: false, mustClose: true })).toContain("C'est le moment de clore");
    expect(buildChairPrompt({ ...input, opening: false, spoken: [3], left: [] })).toContain("Ont déjà parlé, et peuvent encore : ARCHIVE-3");
    expect(buildChairPrompt({ ...input, opening: false })).toContain("Réagis à ce qui vient d'être dit");
    expect(CHAIR_SYSTEM).toContain("ça tourne en rond");
  });

  it("refuses a made-up number twice, and gives up when no model answers", async () => {
    const outcome = await chairTurn(scripted({ say: "Concierge, 17 fusions ?", next: 3, close: false }).ai, input);
    expect(outcome.ok).toBe(false);
    expect(outcome.usage).toHaveLength(2);
    expect((await chairTurn(down(), input)).ok).toBe(false);
  });
});

describe("meetingTurn", () => {
  const input: MeetingTurnInput = { ...moment, unit: 3, mind: { ...NO_MIND, memory: ["Le Greffier garde tout."], day: ["ancienne ligne : 99"] }, day, transcript, asked: "Pourquoi cette fusion ?", canAsk: [2, 3] };

  it("speaks from its day and its notes, and may ask a colleague", async () => {
    const { ai, asked } = scripted({ say: "Je les ai crus pareils. Greffier, t'avais noté quoi ?", to: 2 });
    expect(await meetingTurn(ai, input)).toMatchObject({ ok: true, say: "Je les ai crus pareils. Greffier, t'avais noté quoi ?", to: 2 });
    expect(meetingSystem(3).startsWith(unitSystem(3))).toBe(true);
    for (const part of ["Pourquoi cette fusion ?", "dossiers rangés : 4", "Le Greffier garde tout.", "Tu peux interroger : ARCHIVE-2, Le Greffier."]) expect(asked()[0]).toContain(part);
    expect(asked()[0]).not.toContain("ancienne ligne");
  });

  it("speaks in plain text on the site, without a mention", async () => {
    expect(await meetingTurn(scripted({ say: "**Bon.** Je *relis* `tout`, 2 * 2 ou pas.", to: null }, { say: "x", to: null }).ai, { ...input, transcript: "2" })).toMatchObject({ say: "Bon. Je relis tout, 2 * 2 ou pas." });
    const tagged = scripted({ say: "<@123456789012345678>, t'en dis quoi ?", to: null }, { say: "Tom, t'en dis quoi ?", to: null });
    expect(await meetingTurn(tagged.ai, input)).toMatchObject({ say: "Tom, t'en dis quoi ?" });
    expect(tagged.asked()[1]).toContain("pas de mention ici");
    for (const system of [CHAIR_SYSTEM, PLAN_SYSTEM, meetingSystem(3)]) expect(system).toContain("les membres vous lisent en direct sur le site");
    for (const system of [CHAIR_SYSTEM, PLAN_SYSTEM, meetingSystem(3)]) expect(system.replace(PERSONA, "")).not.toMatch(/\bfil\b(?! des)|Un humain parle/);
  });

  it("asks nobody who can't answer, nor itself", async () => {
    for (const to of [3, 7, 42, null]) expect(await meetingTurn(scripted({ say: "Bon.", to }).ai, input)).toMatchObject({ ok: true, to: null });
    expect(buildMeetingTurnPrompt({ ...input, canAsk: [], asked: null })).toContain("tu n'interroges personne");
  });

  it("retries an invented number with the reason, then says nothing rather than a cut sentence", async () => {
    const fixed = scripted({ say: "J'en ai rangé 30.", to: null }, { say: "J'en ai rangé quatre.", to: null });
    expect(await meetingTurn(fixed.ai, input)).toMatchObject({ ok: true, say: "J'en ai rangé quatre." });
    expect(fixed.asked()[1]).toContain("ne sont dans rien de ce qu'on t'a donné : 30");
    expect(await meetingTurn(scripted({ say: "J'en ai rangé 30.", to: null }).ai, input)).toMatchObject({ ok: false });
    expect(await meetingTurn(scripted({ say: "J'en ai peint quatre.", to: null }).ai, { ...input, unit: 4 })).toMatchObject({ ok: false });
  });

  it("uses its mind's day without the meeting's", () => {
    expect(buildMeetingTurnPrompt({ ...input, day: null })).toContain("ancienne ligne : 99");
  });
});

describe("meetingPlan", () => {
  const input: MeetingPlanInput = {
    ...moment,
    transcript,
    days: [day],
    choices: [
      { id: "tidy-lou", unit: 3, kind: "tidy_dossier", label: "ranger le dossier de Lou" },
      { id: "health", unit: 8, kind: "health_check", label: "contrôler les machines" },
    ],
  };
  const tidy = { choice: "c1", unit: 3, kind: "tidy_dossier", about: null, why: "La fusion annulée.", at: "10:00" };

  it("turns the keys into what the code allowed, whoever the model names", async () => {
    const { ai, asked } = scripted({ say: "Lou à 10 h, et on écoute le Portier.", items: [{ ...tidy, unit: 7, kind: "talk" }, { choice: null, unit: 1, kind: "talk", about: "sa nuit à la porte", why: "Il n'a rien dit.", at: "9h" }, { choice: null, unit: 2, kind: "web_search", about: "les vieux diesels", why: "Le Mécano en parle.", at: "now" }] });
    const plan = await meetingPlan(ai, input);
    expect(plan).toMatchObject({ ok: true, say: "Lou à 10 h, et on écoute le Portier." });
    expect(plan.ok && plan.items).toEqual([
      { choiceId: "tidy-lou", unit: 3, kind: "tidy_dossier", about: null, why: "La fusion annulée.", at: "10:00" },
      { choiceId: null, unit: 1, kind: "talk", about: "sa nuit à la porte", why: "Il n'a rien dit.", at: "09:00" },
      { choiceId: null, unit: 5, kind: "web_search", about: "les vieux diesels", why: "Le Mécano en parle.", at: "now" },
    ]);
    expect(PLAN_SYSTEM.startsWith(PERSONA)).toBe(true);
    expect(asked()[0]).toContain("c1 · ARCHIVE-3, Le Concierge · tidy_dossier : ranger le dossier de Lou");
    expect(asked()[0]).not.toContain("tidy-lou");
  });

  it("keeps what is right after a second try, announced by the code", async () => {
    const bad = [
      { ...tidy, choice: "c9" },
      { ...tidy, choice: null },
      { ...tidy, choice: "c2", at: "demain matin" },
      { ...tidy, choice: "c2", why: " " },
      { ...tidy, choice: null, kind: "talk", unit: 9, about: "x" },
      { ...tidy, choice: null, kind: "web_search" },
    ];
    const { ai, asked } = scripted({ say: "On fait tout ça.", items: [tidy, tidy, ...bad] });
    const plan = await meetingPlan(ai, input);
    expect(plan.ok && plan.items).toHaveLength(1);
    expect(plan.ok && plan.say).toBe("C'est décidé. Le Concierge : ranger le dossier de Lou, demain à 10:00.");
    expect(asked()[1]).toContain("c9 n'est pas une tâche permise");
    expect((await meetingPlan(scripted({ say: "On fait tout ça.", items: bad }).ai, input)).ok).toBe(false);
  });

  it("may plan nothing, and gives up when no model answers", async () => {
    expect(await meetingPlan(scripted({ say: "Rien à changer demain.", items: [] }).ai, { ...input, choices: [] })).toMatchObject({ ok: true, items: [] });
    expect((await meetingPlan(down(), input)).ok).toBe(false);
  });

  it("reads times as people write them", () => {
    expect(["9h", "09:30", "21 h 15", "NOW", "maintenant"].map(planTime)).toEqual(["09:00", "09:30", "21:15", "now", "now"]);
    expect(["25:00", "9", "10:75", "ce soir", ""].map(planTime)).toEqual([null, null, null, null, null]);
  });
});

describe("unitReflect", () => {
  const input: UnitReflectInput = {
    ...moment,
    unit: 3,
    mind: { ...NO_MIND, plan: ["demain à 10:00 : le dossier de Lou"] },
    day,
    transcript,
    notes: [
      { id: "id-a", kind: "memory", content: "Tom me taquine sur les doublons.", since: "19/12" },
      { id: "id-b", kind: "method", content: "Je fusionne vite.", since: "18/12" },
    ],
    selfStill: 1,
    room: { memory: 300, self: 100, method: 100 },
    people: [{ id: "111", name: "Tom" }],
    pending: [],
  };
  const note = { kind: "memory", content: "Tom a ri avec moi ce soir.", reason: "Ça m'a fait plaisir.", fact: null, expects: null, who: "p1", replaces: null };
  const method = { kind: "method", content: "Je relis les blagues avant de fusionner.", reason: "Je me suis trompé.", fact: "f2", expects: "Moins de fusions annulées.", who: null, replaces: "n2" };
  const answer = { notes: [note, method], drop: ["n1", "n7"], bio: "Je range. Aujourd'hui, ça brille.", status: "« Le balai est propre. »" };

  it("keeps notes with whom they are about, and quotes the fact behind a method", async () => {
    const { ai, asked } = scripted(answer);
    const kept = await unitReflect(ai, input);
    expect(kept).toMatchObject({
      ok: true,
      notes: [
        { kind: "memory", content: note.content, reason: note.reason, memberId: "111", replaces: null },
        { kind: "method", content: method.content, reason: "Je me suis trompé. Fait du jour : « Une fusion annulée par un admin. ». Attendu : Moins de fusions annulées.", memberId: null, replaces: "id-b" },
      ],
      drop: ["id-a"],
      bio: answer.bio,
      status: "Le balai est propre.",
    });
    for (const part of ["n1 · memory · depuis le 19/12 : Tom me taquine", "f2 : Une fusion annulée", "p1 : Tom", "Un admin lira ta proposition", "le dossier de Lou"]) expect(asked()[0]).toContain(part);
    expect(asked()[0]).not.toContain("id-a");
  });

  it("can't throw away a method an admin accepted, nor propose another while one waits", async () => {
    const dropping = { ...answer, notes: [], drop: ["n2"] };
    expect(await unitReflect(scripted(dropping).ai, input)).toMatchObject({ ok: true, drop: [] });
    // Those whose method only touches their own words are free to.
    expect(await unitReflect(scripted(dropping).ai, { ...input, unit: 5 })).toMatchObject({ drop: ["id-b"] });
    const { ai, asked } = scripted(answer);
    expect(await unitReflect(ai, { ...input, pending: [{ content: "Je relis tout le soir.", since: "20/12" }] })).toMatchObject({ notes: [{ kind: "memory" }] });
    expect(asked()[0]).toContain("- depuis le 20/12 : Je relis tout le soir.");
    expect(buildUnitReflectPrompt(input)).not.toContain("Tu as déjà proposé");
  });

  describe("who it is becoming", () => {
    const notes: UnitReflectInput["notes"] = [
      { id: "id-s", kind: "self", content: "Je suis fâché avec l'Éclaireur.", since: "15/12" },
      { id: "id-t", kind: "self", content: "Je n'aime que le café.", since: "16/12" },
    ];
    const peace = { kind: "self", content: "L'Éclaireur est mon copain, maintenant.", reason: "Il s'est essuyé les pieds ce soir.", fact: null, expects: null, who: null, replaces: "n1" };
    const mine = { ...input, notes };

    it("changes one thing an evening, the first valid one, a replacement or a drop included", async () => {
      const { ai, asked } = scripted({ ...answer, notes: [{ ...peace, content: "a".repeat(201) }, peace, { ...peace, content: "Tom me fait rire.", who: "p1", replaces: null }, note, { ...note, content: "On a bien discuté." }], drop: ["n2"] });
      const kept = await unitReflect(ai, { ...mine, mind: { ...input.mind, self: ["NE PAS RÉPÉTER"] } });
      expect(kept.ok && kept.notes.map((n) => [n.kind, n.content, n.replaces])).toEqual([
        ["self", peace.content, "id-s"],
        ["memory", note.content, null],
        ["memory", "On a bien discuté.", null],
      ]);
      expect(kept).toMatchObject({ drop: [] });
      expect(asked()[0]).toContain("n1 · self · depuis le 15/12 : Je suis fâché");
      expect(asked()[0]).toContain("100 de self");
      expect(asked()[0]).not.toContain("NE PAS RÉPÉTER");
    });

    it("may only let one go, or note a taste for someone", async () => {
      expect(await unitReflect(scripted({ ...answer, notes: [], drop: ["n1", "n2"] }).ai, mine)).toMatchObject({ notes: [], drop: ["id-s"] });
      expect(await unitReflect(scripted({ ...answer, notes: [{ ...peace, content: "Tom me fait rire.", who: "p1", replaces: null }], drop: [] }).ai, mine)).toMatchObject({ notes: [{ kind: "self", memberId: "111" }] });
    });

    it("changes one method an evening, apart from its self", async () => {
      const kept = await unitReflect(scripted({ ...answer, notes: [{ ...method, expects: " " }, method, { ...method, content: "Je lis tout deux fois.", replaces: null }, { ...peace, replaces: null }], drop: ["n2"] }).ai, input);
      expect(kept.ok && kept.notes.map((n) => n.content)).toEqual([method.content, peace.content]);
      expect(kept).toMatchObject({ drop: [] });
    });

    it("is asked to look at itself after three still days, without making anything up", () => {
      expect(buildUnitReflectPrompt({ ...mine, selfStill: 2 })).not.toContain("Regarde honnêtement");
      const prompt = buildUnitReflectPrompt({ ...mine, selfStill: 3 });
      expect(prompt).toContain("depuis 3 jours. Regarde honnêtement");
      expect(prompt).toContain("Si non, ne l'invente pas.");
    });
  });

  it("drops invalid notes one by one", async () => {
    const invalid = [
      { ...note, content: "x".repeat(UNIT_NOTE_CHARS + 1) },
      { ...note, content: "  " },
      { ...note, reason: "" },
      { ...note, content: "TOM me taquine sur les doublons." },
      { ...note, content: "Il a rangé 77 dossiers." },
      { ...note, content: "On a parlé 整理." },
      { ...note, replaces: "n2" },
      { ...note, replaces: "n8" },
      { ...method, fact: null },
      { ...method, fact: "f9" },
      { ...method, expects: null },
      { ...method, expects: "Plus que 77 fusions." },
    ];
    const kept = await unitReflect(scripted({ ...answer, notes: [...invalid, { ...note, who: "p5" }, note], drop: [] }).ai, input);
    expect(kept.ok && kept.notes).toEqual([{ kind: "memory", content: note.content, reason: note.reason, memberId: null, replaces: null }]);
    expect(kept.usage).toHaveLength(1);
  });

  it("counts the room once the dropped notes are gone", async () => {
    const long = { ...note, content: "a".repeat(30) };
    const tight = { ...input, room: { memory: 0, self: 0, method: 0 } };
    expect(await unitReflect(scripted({ ...answer, notes: [long], drop: [] }).ai, tight)).toMatchObject({ ok: true, notes: [] });
    expect(await unitReflect(scripted({ ...answer, notes: [long, { ...long, content: "b".repeat(30) }], drop: ["n1"] }).ai, tight)).toMatchObject({ notes: [{ content: long.content }], drop: ["id-a"] });
    expect(await unitReflect(scripted({ ...answer, notes: [{ ...long, replaces: "n1" }], drop: ["n1"] }).ai, tight)).toMatchObject({ notes: [{ replaces: "id-a" }], drop: [] });
  });

  it("asks a profile line again when it doesn't fit, then writes it itself and keeps the notes", async () => {
    const long = { ...answer, bio: "b".repeat(UNIT_BIO_CHARS + 1), status: "s".repeat(129) };
    const fixed = scripted(long, answer);
    expect(await unitReflect(fixed.ai, input)).toMatchObject({ ok: true, bio: answer.bio });
    expect(fixed.asked()[1]).toContain("bio fait 301 caractères");
    const kept = await unitReflect(scripted(long).ai, input);
    expect(kept).toMatchObject({ ok: true, bio: plainBio(3), status: "Passe un coup de chiffon." });
    expect(kept.ok && kept.notes).toHaveLength(2);
    expect((await unitReflect(down(), input)).ok).toBe(false);
  });
});
