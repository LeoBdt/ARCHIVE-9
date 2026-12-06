import { describe, expect, it } from "vitest";
import {
  isSensitiveFragment,
  MAX_WELCOMES_PER_HOUR,
  pickVoiceChannel,
  readWav,
  RETURN_GRACE_MS,
  sampleFragments,
  speakable,
  spokenName,
  toDiscordPcm,
  WELCOME_DELAY_MS,
  WELCOME_GAP_MS,
  WelcomeQueue,
} from "./voice.ts";

const MIN = 60_000;

describe("pickVoiceChannel", () => {
  it("goes where most people are", () => {
    const channels = [
      { id: "a", humans: 1, joinable: true },
      { id: "b", humans: 3, joinable: true },
      { id: "c", humans: 2, joinable: true },
    ];
    expect(pickVoiceChannel(channels, null)).toBe("b");
    expect(pickVoiceChannel(channels, "a")).toBe("b");
  });

  it("stays put on a tie", () => {
    const channels = [
      { id: "a", humans: 2, joinable: true },
      { id: "b", humans: 2, joinable: true },
    ];
    expect(pickVoiceChannel(channels, "b")).toBe("b");
    expect(pickVoiceChannel(channels, null)).toBe("a");
  });

  it("skips channels it can't join and leaves when voice is empty", () => {
    expect(pickVoiceChannel([{ id: "afk", humans: 5, joinable: false }, { id: "a", humans: 1, joinable: true }], null)).toBe("a");
    expect(pickVoiceChannel([{ id: "a", humans: 0, joinable: true }], "a")).toBeNull();
    expect(pickVoiceChannel([{ id: "afk", humans: 3, joinable: false }], null)).toBeNull();
    expect(pickVoiceChannel([], "a")).toBeNull();
  });
});

describe("WelcomeQueue", () => {
  it("waits 10 seconds before welcoming", () => {
    const q = new WelcomeQueue();
    expect(q.next(0)).toBeNull();
    expect(q.arrive("léo", 1_000)).toBe(true);
    expect(q.next(5_000)).toEqual({ at: 1_000 + WELCOME_DELAY_MS });
    expect(q.next(1_000 + WELCOME_DELAY_MS)).toEqual({ guests: ["léo"] });
    expect(q.next(1_000 + WELCOME_DELAY_MS)).toBeNull();
  });

  it("forgets someone who leaves before their welcome, and welcomes them when they settle", () => {
    const q = new WelcomeQueue();
    q.arrive("léo", 0);
    q.leave("léo", 3_000);
    expect(q.next(20_000)).toBeNull();
    expect(q.arrive("léo", 30_000)).toBe(true);
    expect(q.next(40_000)).toEqual({ guests: ["léo"] });
  });

  it("welcomes people arriving together in one go", () => {
    const q = new WelcomeQueue();
    q.arrive("a", 0);
    q.arrive("b", 2_000);
    q.arrive("a", 3_000);
    expect(q.waiting()).toEqual(["a", "b"]);
    expect(q.next(WELCOME_DELAY_MS)).toEqual({ guests: ["a", "b"] });
  });

  it("never speaks over itself and keeps a gap between welcomes", () => {
    const q = new WelcomeQueue();
    q.arrive("a", 0);
    expect(q.next(WELCOME_DELAY_MS)).toEqual({ guests: ["a"] });
    q.arrive("b", 11_000);
    expect(q.next(25_000)).toEqual({ at: 26_000 });
    q.done(30_000, true);
    expect(q.next(31_000)).toEqual({ at: 30_000 + WELCOME_GAP_MS });
    expect(q.next(30_000 + WELCOME_GAP_MS)).toEqual({ guests: ["b"] });
  });

  it("stays quiet for someone back from a short break", () => {
    const q = new WelcomeQueue();
    q.arrive("a", 0);
    q.next(WELCOME_DELAY_MS);
    q.done(15_000, true);
    q.leave("a", 5 * MIN);
    expect(q.arrive("a", 20 * MIN)).toBe(false);
    expect(q.next(25 * MIN)).toBeNull();
    q.leave("a", 21 * MIN);
    expect(q.arrive("a", 21 * MIN + RETURN_GRACE_MS)).toBe(true);
  });

  it("stays quiet for those already there", () => {
    const q = new WelcomeQueue();
    q.seen(["a", "b"], 0);
    expect(q.arrive("a", 10 * MIN)).toBe(false);
    expect(q.arrive("c", 10 * MIN)).toBe(true);
  });

  it("caps welcomes per hour", () => {
    const q = new WelcomeQueue();
    let now = 0;
    for (let i = 0; i < MAX_WELCOMES_PER_HOUR; i++) {
      q.arrive(`m${String(i)}`, now);
      now += WELCOME_DELAY_MS;
      expect(q.next(now)).toEqual({ guests: [`m${String(i)}`] });
      q.done(now, true);
      now += WELCOME_GAP_MS;
    }
    q.arrive("late", now);
    const next = q.next(now + WELCOME_DELAY_MS);
    expect(next).toEqual({ at: WELCOME_DELAY_MS + 60 * MIN });
  });

  it("doesn't count a welcome it gave up on", () => {
    const q = new WelcomeQueue();
    let now = 0;
    for (let i = 0; i < MAX_WELCOMES_PER_HOUR + 2; i++) {
      q.arrive(`m${String(i)}`, now);
      now += WELCOME_DELAY_MS;
      expect(q.next(now)).toEqual({ guests: [`m${String(i)}`] });
      q.done(now, false);
      now += WELCOME_GAP_MS;
    }
  });

  it("drops everyone waiting when cleared", () => {
    const q = new WelcomeQueue();
    q.arrive("a", 0);
    q.clear();
    expect(q.next(WELCOME_DELAY_MS)).toBeNull();
  });
});

describe("isSensitiveFragment", () => {
  it.each([
    "Il est musulman pratiquant",
    "Elle est d'origine marocaine",
    "Il a fait son coming-out l'an dernier",
    "Il est autiste et TDAH",
    "Elle a fait un burn-out",
    "Il a parlé de sa vie sexuelle",
    "Il vient de se faire larguer par sa copine",
    "Son adresse est 12 rue des Lilas",
    "Il est passé en garde à vue",
  ])("refuses « %s »", (text) => {
    expect(isSensitiveFragment(text)).toBe(true);
  });

  it.each(["Il joue à Valorant tous les soirs", "Elle déteste l'ananas sur la pizza", "Il promet de finir son jeu depuis deux ans", "Il transforme tout en mème"])("accepts « %s »", (text) => {
    expect(isSensitiveFragment(text)).toBe(false);
  });
});

describe("sampleFragments", () => {
  const candidates = [
    { ref: "A", category: "games", content: "Joue à Valorant" },
    { ref: "B", category: "games", content: "Fan de Zelda" },
    { ref: "C", category: "tastes", content: "Déteste l'ananas" },
    { ref: "D", category: "identity", content: "Il est croyant" },
    { ref: "E", category: "habits", content: "Se couche à 5 h" },
  ];

  it("spreads the picks over drawers and leaves sensitive ones out", () => {
    const picked = sampleFragments(candidates, 3, () => 0.5);
    expect(picked.map((c) => c.ref)).toEqual(["A", "C", "E"]);
    expect(sampleFragments(candidates, 10, () => 0.5).map((c) => c.ref)).toEqual(["A", "C", "E", "B"]);
  });

  it("varies with the draw", () => {
    let n = 0;
    const reversed = () => 1 - (n++ % 10) / 10;
    expect(sampleFragments(candidates, 1, reversed)[0]?.ref).toBe("E");
  });

  it("is empty when nothing fits", () => {
    expect(sampleFragments([], 3)).toEqual([]);
  });
});

describe("spokenName", () => {
  it("keeps what a voice can say", () => {
    expect(spokenName("🔥 Léo 🔥", "leo")).toBe("Léo");
    expect(spokenName("✨✨", "jean_pascal")).toBe("jean pascal");
    expect(spokenName(null, "★")).toBe("toi");
  });
});

describe("speakable", () => {
  it("strips what a voice can't read", () => {
    expect(speakable("**Salut** <@123> — regarde https://x.y #K7QX3M 🎉")).toBe("Salut, regarde le lien");
    expect(speakable("Bon.\n-# noyau-deepseek")).toBe("Bon.");
  });

  it("cuts long text at a sentence end", () => {
    const text = `${"Une phrase assez longue pour remplir. ".repeat(20)}Fin`;
    const cut = speakable(text, 100);
    expect(cut.length).toBeLessThanOrEqual(100);
    expect(cut.endsWith(".")).toBe(true);
    expect(speakable("mot ".repeat(50), 30).endsWith("…")).toBe(true);
  });
});

function wav(rate: number, channels: number, samples: number[]): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const write = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    view.setInt16(44 + i * 2, s, true);
  });
  return bytes;
}

describe("audio", () => {
  it("reads a WAV file", () => {
    expect(readWav(wav(22_050, 1, [1, -2, 3]))).toEqual({ rate: 22_050, channels: 1, samples: Int16Array.from([1, -2, 3]) });
    expect(() => readWav(new Uint8Array(44))).toThrow("not a WAV file");
  });

  it("turns any rate into 48 kHz stereo", () => {
    const out = toDiscordPcm(Int16Array.from([100, 100, 100]), 24_000, 1);
    expect(out.length).toBe(12);
    expect([...out]).toEqual(Array<number>(12).fill(100));
    expect([...toDiscordPcm(Int16Array.from([100, 300]), 48_000, 2)]).toEqual([200, 200]);
  });
});
