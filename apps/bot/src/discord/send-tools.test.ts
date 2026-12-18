import { extractText, getDocumentProxy } from "unpdf";
import { MessageFlags, type Message, type SendableChannels } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { createSendTools, type SendState } from "./send-tools.ts";

function fakes() {
  let n = 0;
  const reply = vi.fn((options: { content: string }) => Promise.resolve({ id: `r${String(++n)}`, content: options.content }));
  const send = vi.fn((options: { content: string }) => Promise.resolve({ id: `s${String(++n)}`, content: options.content }));
  const react = vi.fn(() => Promise.resolve());
  const target = { reply, react } as unknown as Message;
  const channel = { send } as unknown as SendableChannels;
  return { target, channel, reply, send, react };
}

const opts = { toolCallId: "t", messages: [], context: {} };

describe("send tools", () => {
  it("replies to the target and records the message", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, f.target, state);
    await tools.sendReply.execute({ content: "  salut  " }, opts);
    expect(f.reply).toHaveBeenCalledWith({ content: "salut" });
    expect(state.sentMessageIds).toEqual(["r1"]);
  });

  it("answers a message that waited, and only one that waited", async () => {
    const f = fakes();
    const other = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, f.target, state, undefined, [Object.assign(other.target, { id: "42" })]);
    await tools.sendReply.execute({ content: "toi aussi", messageId: "#42" }, opts);
    await tools.sendReply.execute({ content: "et toi", messageId: "999" }, opts);
    expect(other.reply).toHaveBeenCalledWith({ content: "toi aussi" });
    expect(f.reply).toHaveBeenCalledWith({ content: "et toi" });
  });

  it("adds the fallback tag to the first message only", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, f.target, state, "-# noyau-gpt-oss-120b");
    await tools.sendReply.execute({ content: "un" }, opts);
    await tools.sendMessage.execute({ content: "deux" }, opts);
    expect(f.reply).toHaveBeenCalledWith({ content: "un\n-# noyau-gpt-oss-120b" });
    expect(f.send).toHaveBeenCalledWith({ content: "deux" });
    expect(state.sentMessageIds).toEqual(["r1", "s2"]);
  });

  it("sends a long reply in several messages, the tag under the last", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, f.target, state, "-# tag");
    const text = Array.from({ length: 700 }, (_, i) => `mot${String(i)}`).join(" ");
    await tools.sendReply.execute({ content: text }, opts);
    const first = f.reply.mock.calls[0]?.[0].content ?? "";
    const rest = f.send.mock.calls.map((c) => c[0].content);
    expect([first, ...rest].every((p) => p.length <= 2000)).toBe(true);
    expect([first, ...rest].join(" ").replace("\n-# tag", "")).toBe(text);
    expect(rest.at(-1)?.endsWith("\n-# tag") ?? first.endsWith("\n-# tag")).toBe(true);
    expect(state.sentMessageIds).toHaveLength(1 + rest.length);
  });

  it("reacts without counting as a message", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    await createSendTools(f.channel, f.target, state).addReaction.execute({ emoji: "😂" }, opts);
    expect(f.react).toHaveBeenCalledWith("😂");
    expect(state).toEqual({ sentMessageIds: [], reacted: true, silenced: false });
  });
});

describe("links and files", () => {
  it("never lets a link unfold into a preview card", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, f.target, state);
    await tools.sendReply.execute({ content: "tiens https://archive9.fr/journal" }, opts);
    await tools.sendMessage.execute({ content: "et sans lien" }, opts);
    expect(f.reply).toHaveBeenCalledWith({ content: "tiens https://archive9.fr/journal", flags: MessageFlags.SuppressEmbeds });
    expect(f.send).toHaveBeenCalledWith({ content: "et sans lien" });
  });

  it("joins the file it made to its next message, once", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(Object.assign(f.channel, { name: "commandes" }), f.target, state);
    const made = await tools.makeFile.execute({ format: "csv", name: "Commandes", columns: ["qui", "quoi"], rows: [["Max", "coin coin"]] }, opts);
    expect(made).toMatchObject({ ok: true, file: "commandes.csv", where: "#commandes" });
    await tools.sendReply.execute({ content: "voilà" }, opts);
    await tools.sendMessage.execute({ content: "autre chose" }, opts);
    const files = (f.reply.mock.calls[0]?.[0] as { files?: { name: string }[] }).files;
    expect(files?.map((a) => a.name)).toEqual(["commandes.csv"]);
    expect(f.send.mock.calls[0]?.[0]).toEqual({ content: "autre chose" });
    expect(state.files).toEqual([]);
  });

  it("makes a PDF dated, placed and signed from the call, not from the model", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const target = Object.assign(f.target, { member: { displayName: "Guy" }, author: { username: "guy_42" } });
    const tools = createSendTools(Object.assign(f.channel, { name: "🦆・bouffe" }), target, state, undefined, [], "Europe/Paris");
    const made = await tools.makeFile.execute({ format: "pdf", name: "Commandes", title: "Commandes du coin coin", sections: [{ title: "Les commandes", columns: ["Qui", "Prix"], rows: [["Max", "12,50 €"]], total: ["TOTAL", "12,50 €"] }] }, opts);
    expect(made).toMatchObject({ ok: true, file: "commandes.pdf", where: "#🦆・bouffe" });
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(state.files?.[0]?.data ?? [])), { mergePages: true });
    for (const part of ["#bouffe", "demandé par Guy", "à la demande de Guy.", "| TOTAL | 12,50 € |"]) expect(text.replace(/ +/g, " ")).toContain(part);
    expect(text).toMatch(/\d\d\/\d\d\/20\d\d \d\d:\d\d/);
  });

  it("refuses a PDF with nothing in it, takes a table sent like a CSV", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    const tools = createSendTools(f.channel, Object.assign(f.target, { author: { username: "max", globalName: "Max" } }), state);
    expect(await tools.makeFile.execute({ format: "pdf", name: "x", sections: [{ title: "vide" }] }, opts)).toMatchObject({ ok: false });
    expect(await tools.makeFile.execute({ format: "pdf", name: "x", columns: ["a"], rows: [["b"]] }, opts)).toMatchObject({ ok: true, where: "MP" });
  });

  it("refuses a CSV without columns", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    expect(await createSendTools(f.channel, f.target, state).makeFile.execute({ format: "csv", name: "x" }, opts)).toMatchObject({ ok: false });
    expect(state.files).toBeUndefined();
  });
});

describe("staySilent", () => {
  it("marks the run as a deliberate silence", async () => {
    const f = fakes();
    const state: SendState = { sentMessageIds: [], reacted: false, silenced: false };
    await createSendTools(f.channel, f.target, state).staySilent.execute({ reason: "rien à dire" }, opts);
    expect(state.silenced).toBe(true);
    expect(f.reply).not.toHaveBeenCalled();
  });
});
