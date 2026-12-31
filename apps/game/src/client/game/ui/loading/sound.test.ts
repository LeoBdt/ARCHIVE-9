import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Note { buffer: string; at: number; rate: number; stopped: number }
const notes: Note[] = [];
let permitted = true;
const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
class FakeAudio {
  destination = {};
  state = permitted ? "running" : "suspended";
  get currentTime() {
    return this.state === "running" ? performance.now() / 1000 : 0;
  }
  setSinkId() {
    return Promise.resolve();
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  close = () => Promise.resolve();
  createGain = () => ({ ...node(), gain: param() });
  createWaveShaper = () => ({ ...node(), curve: null });
  createStereoPanner = () => ({ ...node(), pan: param() });
  createBufferSource() {
    const note: Note = { buffer: "", at: 0, rate: 1, stopped: Infinity };
    return {
      ...node(), buffer: null as { name: string } | null, playbackRate: param(), onended: null,
      start(at: number) {
        notes.push(Object.assign(note, { buffer: this.buffer?.name ?? "", at, rate: this.playbackRate.value }));
      },
      stop: (at = 0) => (note.stopped = Math.min(note.stopped, at)),
    };
  }
}
const files = { hold: false, waiting: [] as (() => void)[] };
const heard = (name: string) => notes.filter((n) => n.buffer.startsWith(name) && n.stopped > n.at);

async function loading() {
  vi.resetModules();
  const { askSpeaker } = await import("./speaker.js");
  askSpeaker();
  const { Chimes } = (await import("./sound.js")) as unknown as { Chimes: new (still: boolean) => { at: (id: string, v: number) => void; wake: () => boolean; enter: () => void; fail: () => void } };
  const chimes = new Chimes(true);
  await vi.advanceTimersByTimeAsync(10);
  return chimes;
}
const pass = async (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  notes.length = 0;
  permitted = true;
  Object.assign(files, { hold: false, waiting: [] });
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("document", { hidden: false, addEventListener: vi.fn() });
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = (b: unknown) => Promise.resolve(b); });
  vi.stubGlobal("fetch", (url: string) => new Promise((done) => {
    const name = /([^/]+)\.mp3/.exec(url)?.[1] ?? url;
    const give = () => { done({ arrayBuffer: () => Promise.resolve({ name, duration: 4, numberOfChannels: 1 }) }); };
    if (files.hold) files.waiting.push(give);
    else give();
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the loading screen's orchestra", () => {
  it("strikes one chord a step, each fuller than the last, and stops holding after the sixth", async () => {
    const chimes = await loading();
    const struck: number[] = [];
    for (const step of ["engine", "land", "castle", "around", "image", "sounds"]) {
      const before = notes.length;
      chimes.at(step, 1);
      struck.push(notes.slice(before).filter((n) => !n.buffer.startsWith("sub_cordes")).length);
      await pass(1000);
    }
    expect(heard("known_bell")).toHaveLength(2);
    expect(heard("gate_gong")).toHaveLength(1);
    expect(heard("pm_choir")).toHaveLength(1);
    const end = notes.length;
    await pass(20_000);
    expect(notes).toHaveLength(end);
    expect(struck.every((n) => n > 0)).toBe(true);
  });

  it("holds the chord for as long as a step takes", async () => {
    const chimes = await loading();
    chimes.at("engine", 1);
    await pass(60_000);
    expect(Math.max(...heard("sub_cordes").map((n) => n.at))).toBeGreaterThan(60);
    chimes.fail();
    expect(heard("sub_cordes").filter((n) => n.at > performance.now() / 1000 + 0.1)).toEqual([]);
  });

  it("waits for a press where the browser wants one, then comes in on the chord of the moment", async () => {
    permitted = false;
    const chimes = await loading();
    chimes.at("engine", 1);
    await pass(500);
    chimes.at("land", 1);
    await pass(500);
    expect(notes).toEqual([]);
    expect(chimes.wake()).toBe(true);
    // What was struck before stays silent.
    expect(heard("secret_thump")).toEqual([]);
    expect(heard("sub_cordes").length).toBeGreaterThan(0);
    chimes.at("castle", 1);
    expect(heard("secret_thump")).toHaveLength(1);
  });

  it("brings a held note in when its file comes late, and lets a struck one go", async () => {
    files.hold = true;
    const chimes = await loading();
    chimes.at("engine", 1);
    await pass(800);
    for (const give of files.waiting) give();
    await pass(10);
    expect(heard("gate_gong")).toEqual([]);
    const [first] = heard("sub_cordes");
    expect(first?.at).toBeCloseTo(performance.now() / 1000, 1);
  });

  it("leaves nothing of the piece behind once you are through", async () => {
    const chimes = await loading();
    chimes.at("engine", 1);
    await pass(300);
    chimes.enter();
    const now = performance.now() / 1000;
    expect(heard("sub_cordes").every((n) => n.at <= now && n.stopped < now + 0.3)).toBe(true);
    expect(heard("arch_chord")).toHaveLength(1);
  });
});
