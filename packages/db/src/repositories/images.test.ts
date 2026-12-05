import { parseSearchQuery } from "@archive-9/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Database } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { storageStats } from "./fragments.ts";
import { attachmentsByMessage, pendingImages, saveImageDescription, saveImages } from "./images.ts";
import { upsertMember } from "./members.ts";
import { recentMessages, saveMessage } from "./messages.ts";
import { searchArchives } from "./search.ts";

const url = process.env.TEST_DATABASE_URL;
const TOM = "100000000000000001";
const SELF = "900000000000000000";

describe.skipIf(!url)("images and files", () => {
  let conn: ReturnType<typeof createDb>;
  let db: Database;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await upsertMember(db, { id: TOM, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false });
    await saveMessage(db, { id: "m1", guildId: "g", channelId: "c", authorId: TOM, content: "voilà le planning", replyToId: null, mentionedIds: [], createdAt: new Date() });
    await saveImages(db, [
      { id: "i1", messageId: "m1", url: "https://cdn.test/chat.png", kind: "image", name: "chat.png" },
      { id: "f1", messageId: "m1", url: "https://cdn.test/planning.pdf", kind: "file", name: "planning.pdf" },
      { id: "f2", messageId: "m1", url: "https://cdn.test/clip.mp4", kind: "file", name: "clip.mp4", error: "vidéo" },
    ]);
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("closes a file it can't read on arrival, and keeps the others waiting", async () => {
    expect((await pendingImages(db, { messageIds: ["m1"] }, 10)).map((p) => p.id)).toEqual(["i1", "f1"]);
  });

  it("gives images and files apart, read or not", async () => {
    await saveImageDescription(db, "i1", { description: "Un chat roux.", model: "m", error: null });
    const before = await attachmentsByMessage(db, ["m1"]);
    expect(before.get("m1")).toEqual({
      images: ["Un chat roux."],
      files: [
        { id: "f1", name: "planning.pdf", summary: null, problem: null },
        { id: "f2", name: "clip.mp4", summary: null, problem: "vidéo" },
      ],
    });
    await saveImageDescription(db, "f1", { description: "Planning des matchs de décembre.", model: "m", error: null });
    const [stored] = await recentMessages(db, "c", SELF, 5);
    expect(stored?.images).toEqual(["Un chat roux."]);
    expect(stored?.files?.[0]).toEqual({ id: "f1", name: "planning.pdf", summary: "Planning des matchs de décembre.", problem: null });
  });

  it("finds a message by its file's name and shows what the file says", async () => {
    const found = await searchArchives(db, parseSearchQuery('"planning.pdf"'), { id: TOM, isAdmin: false }, { publicChannelIds: ["c"] });
    expect(found.messages[0]?.images).toEqual(["Un chat roux."]);
    expect(found.messages[0]?.files).toEqual([
      { name: "planning.pdf", summary: "Planning des matchs de décembre.", problem: null },
      { name: "clip.mp4", summary: null, problem: "vidéo" },
    ]);
  });

  it("counts files apart from images", async () => {
    const { counts } = await storageStats(db);
    expect(counts).toMatchObject({ images: 1, images_described: 1, files: 2, files_read: 1 });
  });
});
