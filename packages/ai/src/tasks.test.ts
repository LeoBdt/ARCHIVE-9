import { tool } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildBio, INITIAL_SELF_STATE, OFFLINE_LINES, pickOfflineLine } from "./canned.ts";
import { SERVER_DESCRIPTION } from "./prompts/server.ts";
import { AMBIENT_REMINDER, buildReplyPrompt, NIGHT_REMINDER, MAX_REPLY_STEPS, REPLY_SYSTEM, REPLY_TEMPERATURE, reply, TONE_REMINDER, type ReplyInput } from "./reply.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { mockModel, mockResolver, mockResult, text, toolCall } from "./test-utils.ts";
import { buildSkillCheckPrompt, checkSkill } from "./skill-check.ts";
import { buildStatusPrompt, cleanStatus, writeStatus } from "./status.ts";
import { buildTriagePrompt, triage } from "./triage.ts";

const chain = parseRoute("groq:main");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

describe("triage", () => {
  const input = { transcript: "[Tom (ID 1)] : archive t'en penses quoi ?", targetIds: ["m1"], channelName: "général", conversationNote: "" };

  it("returns the validated decision", async () => {
    const decision = { addressed: [1], interest: 10, reason: "on lui pose une question" };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(decision)))) }));
    const outcome = await triage(ai, input);
    expect(outcome.decision).toEqual({ ...decision, addressed: ["m1"] });
    expect(outcome.ref?.id).toBe("groq:main");
  });

  it("turns the numbers of a burst into message IDs, in order, ignoring unknown ones", async () => {
    const decision = { addressed: [3, 1, 7], interest: 10, reason: "A et C lui parlent" };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(decision)))) }));
    const outcome = await triage(ai, { ...input, targetIds: ["a", "b", "c"] });
    expect(outcome.decision?.addressed).toEqual(["a", "c"]);
  });

  it("keeps an overly long reason whole instead of failing", async () => {
    const decision = { addressed: [], interest: 3, reason: "x".repeat(500) };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(decision)))) }));
    expect((await triage(ai, input)).decision?.reason).toHaveLength(500);
  });

  it("returns no decision instead of throwing when the output is unusable", async () => {
    for (const content of [text("pas du json"), text(JSON.stringify({ addressed: "maybe" })), []]) {
      const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(content)) }));
      const outcome = await triage(ai, input);
      expect(outcome.decision).toBeNull();
      expect(outcome.usage[0]?.status).toBe("error");
    }
  });

  it("puts the computed note first and the transcript in the data zone", () => {
    const prompt = buildTriagePrompt({ transcript: "LIGNE", targetIds: [], channelName: "jeux", conversationNote: "Il a parlé il y a 12 s." });
    expect(prompt).toContain("Salon : jeux. Il a parlé il y a 12 s.");
    expect(prompt).toMatch(/<donnees>\nLIGNE\n<\/donnees>/);
    expect(buildTriagePrompt({ transcript: "", targetIds: [], channelName: null, conversationNote: "" })).toContain("inconnu");
  });
});

const baseInput: ReplyInput = {
  now: new Date("2026-01-01T20:00:00Z"),
  timezone: "Europe/Paris",
  channelName: "général",
  isDm: false,
  inAgents: true,
  addressed: true,
  targetId: "42",
  targetAuthorId: "1",
  triageReason: null,
  transcript: "[Tom (ID 1)] : salut archive",
  participants: [{ id: "1", name: "Tom", isBot: false, summary: null, affinity: null, trust: null, feeling: null, introduced: false }],
  selfState: INITIAL_SELF_STATE,
};

describe("buildReplyPrompt", () => {
  it("asks for an introduction on first contact", () => {
    const prompt = buildReplyPrompt(baseInput);
    expect(prompt).toContain("premier échange");
    expect(prompt).toContain("aucune relation enregistrée");
    expect(prompt).toContain("message cible est #42");
    expect(prompt.endsWith(TONE_REMINDER)).toBe(true);
  });

  it("describes known relations, summaries, state and ambient mode", () => {
    const prompt = buildReplyPrompt({
      ...baseInput,
      addressed: false,
      triageReason: "question au groupe",
      isDm: true,
      participants: [{ id: "1", name: "Tom", isBot: true, summary: "aime le café", card: "Prénom : Tom · Âge : 19 ans", affinity: 40, trust: 70, feeling: "complice", introduced: true }],
      selfState: { mood: "grognon", opinions: ["le café est surcoté"], runningJokes: ["Tom et ses retards"], notes: "rien" },
    });
    expect(prompt).not.toContain("premier échange");
    expect(prompt).toContain("affinité 40 (de -50 à 50), confiance 70 (de 0 à 50), ressenti : complice");
    expect(prompt).toContain("Carte : Prénom : Tom · Âge : 19 ans\n  Fiche : aime le café");
    expect(prompt).toContain("ton tri a relevé ce message (question au groupe)");
    expect(prompt).toContain("c'est toi qui décides si tu parles");
    expect(prompt).toContain("un petit mot si tu as un souvenir qui s'y rattache");
    expect(prompt.endsWith(`${TONE_REMINDER}${AMBIENT_REMINDER}`)).toBe(true);
    expect(prompt).toContain("message privé");
    expect(prompt).toContain("Blagues récurrentes : Tom et ses retards");
    expect(prompt).not.toContain("récemment ailleurs");
  });

  it("asks it to leave the hour alone after midnight", () => {
    expect(buildReplyPrompt(baseInput)).not.toContain(NIGHT_REMINDER);
    const late = buildReplyPrompt({ ...baseInput, now: new Date("2026-01-01T00:30:00Z") });
    expect(late.endsWith(`${TONE_REMINDER}${NIGHT_REMINDER}`)).toBe(true);
    const lateAmbient = buildReplyPrompt({ ...baseInput, addressed: false, now: new Date("2026-01-01T04:59:00Z") });
    expect(lateAmbient.endsWith(`${NIGHT_REMINDER}${AMBIENT_REMINDER}`)).toBe(true);
  });

  it("says where it is, and asks for restraint outside AGENTS", () => {
    expect(buildReplyPrompt(baseInput)).toContain("salon #général, dans la catégorie AGENTS");
    const outside = buildReplyPrompt({ ...baseInput, inAgents: false });
    expect(outside).toContain("hors de la catégorie AGENTS");
    expect(outside).toContain("du troll");
  });

  it("says when it is only named after someone else", () => {
    const note = "Le message interpelle d'abord cûm slayer : la demande s'adresse à lui, toi tu es seulement cité.";
    expect(buildReplyPrompt({ ...baseInput, mentionNote: note })).toContain(`réponds (sauf si le message te demande explicitement de te taire).\n${note}`);
  });

  it("gives recent feedback, resolutions and each person's preferences", () => {
    const prompt = buildReplyPrompt({
      ...baseInput,
      feedback: [{ authorName: "Léa", content: "Tu es trop agressif avec les nouveaux." }],
      selfState: { ...INITIAL_SELF_STATE, resolutions: ["je pique moins les nouveaux"] },
      participants: baseInput.participants.map((p) => ({ ...p, preferences: ["Vouvoie-moi."] })),
    });
    expect(prompt).toContain("## Ce qu'on t'a reproché récemment");
    expect(prompt).toContain("- Léa : Tu es trop agressif avec les nouveaux.");
    expect(prompt).toContain("Tes résolutions (ce que tu as décidé de changer chez toi, à appliquer) : je pique moins les nouveaux");
    expect(prompt).toContain("Ses préférences, à respecter avec cette personne : Vouvoie-moi.");
    expect(buildReplyPrompt(baseInput)).not.toContain("reproché");
  });

  it("knows its version", () => {
    const prompt = buildReplyPrompt({ ...baseInput, version: { label: "Novahe (a1b2c3d)", since: new Date("2026-01-01T08:00:00Z") } });
    expect(prompt).toContain("Ta version actuelle : Novahe (a1b2c3d), en ligne depuis le 1 janvier 2026 à 09:00.");
  });

  it("adds the short memory of the target author", () => {
    const said = { id: "7", authorId: "1", authorName: "Tom", authorIsBot: false, isSelf: false, content: "j'ai stage lundi", replyToId: null, createdAt: new Date("2026-01-01T18:00:00Z") };
    const prompt = buildReplyPrompt({ ...baseInput, elsewhere: [{ where: "en message privé", messages: [said] }, { where: "#jeux", messages: [] }] });
    expect(prompt).toContain("## Ce que Tom t'a dit récemment ailleurs");
    expect(prompt).toMatch(/### en message privé\n<donnees>\n19:00 #7 \[Tom \(ID 1\)\] : j'ai stage lundi\n<\/donnees>/);
    expect(prompt).not.toContain("#jeux");
  });

  it("tells it about the server", () => {
    const prompt = buildReplyPrompt({ ...baseInput, server: { id: "5", name: "Le Royaume", summary: "Débats CS2." } });
    expect(prompt).toContain("## Le serveur\nNom : Le Royaume (ID 5).\nCe que tu en as appris : Débats CS2.");
    expect(buildReplyPrompt(baseInput)).not.toContain("## Le serveur");
  });
});

describe("skills in the reply prompt", () => {
  it("lists the skills with their author", () => {
    const prompt = buildReplyPrompt({
      ...baseInput,
      skills: [
        { name: "Météo", kind: "permanent", rule: "Parle de la pluie.", authorName: "Lea" },
        { name: "Pizza", kind: "triggered", rule: "L'ananas est un crime.", authorName: null },
        { name: "Donut", kind: "permanent", rule: "Un donut en fin de message.", authorName: "Léo", until: "21:00" },
      ],
    });
    expect(prompt).toContain("## Skills qui s'appliquent ici");
    expect(prompt).toContain("- Météo, par Lea : Parle de la pluie.");
    expect(prompt).toContain("- Pizza (déclenchée par ce message), par un ancien membre : L'ananas est un crime.");
    expect(prompt).toContain("- Donut (jusqu'à 21:00), par Léo : Un donut en fin de message.");
    expect(buildReplyPrompt(baseInput)).not.toContain("## Skills");
  });
});

describe("status line", () => {
  const input = { now: baseInput.now, timezone: "Europe/Paris", selfState: { ...INITIAL_SELF_STATE, mood: "grognon" }, previous: ["Je classe les silences."] };

  it("gives the mood and the previous lines as data", () => {
    const prompt = buildStatusPrompt(input);
    expect(prompt).toContain("Humeur : grognon");
    expect(prompt).toContain("« Je classe les silences. »");
    expect(prompt).toMatch(/<donnees>[\s\S]*<\/donnees>$/);
  });

  it("keeps one clean line within Discord's limit", () => {
    expect(cleanStatus(" « J'archive\nles nuages » ")).toBe("J'archive les nuages");
    expect(cleanStatus("x".repeat(200))).toBeNull();
    expect(cleanStatus(" \" ")).toBeNull();
  });

  it("returns the small model's line", async () => {
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify({ status: "Humeur : corrompu mais fonctionnel." })))) }));
    expect((await writeStatus(ai, input)).status).toBe("Humeur : corrompu mais fonctionnel.");
  });
});

describe("checkSkill", () => {
  const draft = { name: "Pizza", kind: "triggered" as const, triggers: ["pizza", "ananas"], rule: "L'ananas est un crime." };

  it("puts the skill in the data zone", () => {
    expect(buildSkillCheckPrompt(draft)).toBe("<donnees>\nNom : Pizza\nS'applique : quand un message contient : pizza, ananas\nConsigne : L'ananas est un crime.\n</donnees>");
  });

  it("returns the small model's verdict", async () => {
    const verdict = { ok: false, reason: "harcèlement ciblé" };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(verdict)))) }));
    expect((await checkSkill(ai, draft)).verdict).toEqual(verdict);
  });

  it("refuses when no model can check it", async () => {
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(new Error("down")) }));
    const { verdict, usage } = await checkSkill(ai, draft);
    expect(verdict.ok).toBe(false);
    expect(usage[0]?.status).toBe("error");
  });
});

describe("reply", () => {
  it("stops as soon as a send tool is called", async () => {
    const send = vi.fn(() => Promise.resolve({ sent: true }));
    const tools = { sendReply: tool({ description: "send", inputSchema: z.object({ content: z.string() }), execute: send }) };
    const model = mockModel(mockResult(toolCall("sendReply", { content: "yo" })));
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": model }));
    const factory = vi.fn(() => tools);
    const outcome = await reply(ai, baseInput, factory);
    expect(outcome.ok).toBe(true);
    expect(factory).toHaveBeenCalledWith(expect.objectContaining({ id: "groq:main" }), false);
    expect(send).toHaveBeenCalledOnce();
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("requires a tool at every step and leaves only speaking or silence at the last", async () => {
    const lookup = vi.fn(() => Promise.resolve({ ok: true }));
    const tools = {
      searchArchives: tool({ description: "search", inputSchema: z.object({ q: z.string() }), execute: lookup }),
      sendReply: tool({ description: "send", inputSchema: z.object({ content: z.string() }), execute: () => Promise.resolve({ sent: true }) }),
      staySilent: tool({ description: "silence", inputSchema: z.object({ reason: z.string() }), execute: () => ({ silent: true }) }),
    };
    // A model that keeps looking things up whenever it may.
    const model = mockModel(() => mockResult(toolCall("searchArchives", { q: "x" })));
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": model }));
    await reply(ai, baseInput, () => tools);
    const calls = model.doGenerateCalls;
    expect(calls).toHaveLength(MAX_REPLY_STEPS);
    for (const call of calls) {
      expect(call.toolChoice).toEqual({ type: "required" });
      expect(call.temperature).toBe(REPLY_TEMPERATURE);
    }
    expect(calls[0]?.tools?.map((t) => t.name)).toContain("searchArchives");
    expect(calls.at(-1)?.tools?.map((t) => t.name).sort()).toEqual(["sendReply", "staySilent"]);
    // Only the last step is told it's the last.
    expect(JSON.stringify(calls.at(-1)?.prompt.at(-1))).toContain("Dernier tour");
    expect(JSON.stringify(calls.at(-2)?.prompt)).not.toContain("Dernier tour");
  });
});

describe("persona", () => {
  it("knows the server and keeps the sarcasm occasional", () => {
    expect(REPLY_SYSTEM).toContain(SERVER_DESCRIPTION);
    expect(REPLY_SYSTEM).toContain("Une pique en fin de message");
    expect(REPLY_SYSTEM).toContain("péter un câble");
    expect(REPLY_SYSTEM).toContain("c'est l'ancien message qui a tort");
    expect(REPLY_SYSTEM).toContain("jamais de toi-même");
    expect(REPLY_SYSTEM).toContain("`/skills`");
    expect(REPLY_SYSTEM).toContain("## La règle du serveur pour les bots");
    expect(REPLY_SYSTEM).toContain("Ne promets jamais de t'en souvenir autrement");
    expect(REPLY_SYSTEM).toContain("`forgetMyFacts`");
    expect(REPLY_SYSTEM).toContain("une logique que tu dois avoir");
  });
});

describe("bio", () => {
  it("fits Discord's 400 characters and shows the version", () => {
    const bio = buildBio("Zérum (49b68ca)");
    expect(bio.length).toBeLessThanOrEqual(400);
    expect(bio.endsWith("Version : Zérum (49b68ca)")).toBe(true);
    const withSite = buildBio("Zérum (49b68ca)", "https://archives.example.fr/");
    expect(withSite.startsWith("Mes archives : https://archives.example.fr\nIA d'archivage")).toBe(true);
    expect(withSite.length).toBeLessThanOrEqual(400);
  });
});

describe("canned lines", () => {
  it("picks a line from the list", () => {
    expect(pickOfflineLine(() => 0)).toBe(OFFLINE_LINES[0]);
    expect(pickOfflineLine(() => 0.999)).toBe(OFFLINE_LINES.at(-1));
    expect(OFFLINE_LINES).toContain(pickOfflineLine());
  });
});
