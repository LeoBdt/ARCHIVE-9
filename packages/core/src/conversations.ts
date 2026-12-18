export interface ChannelMessage {
  channelId: string;
  createdAt: Date;
}

export const CONVERSATION_GAP_MS = 15 * 60_000;

/** Splits messages into conversations: same channel, no silence longer than `maxGapMs`. Oldest first. */
export function groupConversations<T extends ChannelMessage>(messages: readonly T[], maxGapMs = CONVERSATION_GAP_MS): T[][] {
  const byChannel = new Map<string, T[]>();
  for (const message of [...messages].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const list = byChannel.get(message.channelId) ?? [];
    list.push(message);
    byChannel.set(message.channelId, list);
  }

  const conversations: T[][] = [];
  for (const list of byChannel.values()) {
    let current: T[] = [];
    for (const message of list) {
      const last = current.at(-1);
      if (last && message.createdAt.getTime() - last.createdAt.getTime() > maxGapMs) {
        conversations.push(current);
        current = [];
      }
      current.push(message);
    }
    if (current.length > 0) conversations.push(current);
  }
  return conversations.sort((a, b) => (a[0]?.createdAt.getTime() ?? 0) - (b[0]?.createdAt.getTime() ?? 0));
}

/**
 * Packs conversations into batches of at most `max` in weight (one per message by default, or
 * e.g. estimated tokens), so small ones share an AI call. A conversation heavier than that is
 * split into consecutive chunks, never mid-message.
 */
export function packConversations<T>(conversations: readonly T[][], max: number, weight: (item: T) => number = () => 1): T[][][] {
  const batches: T[][][] = [];
  let current: T[][] = [];
  let size = 0;
  const close = () => {
    if (current.length > 0) batches.push(current);
    current = [];
    size = 0;
  };
  for (const conversation of conversations) {
    // Cut where the weight runs out: each chunk holds at least one message.
    const chunks: { items: T[]; weight: number }[] = [];
    let piece: T[] = [];
    let pieceWeight = 0;
    for (const item of conversation) {
      const w = weight(item);
      if (piece.length > 0 && pieceWeight + w > max) {
        chunks.push({ items: piece, weight: pieceWeight });
        piece = [];
        pieceWeight = 0;
      }
      piece.push(item);
      pieceWeight += w;
    }
    if (piece.length > 0) chunks.push({ items: piece, weight: pieceWeight });
    for (const chunk of chunks) {
      if (size + chunk.weight > max && current.length > 0) close();
      current.push(chunk.items);
      size += chunk.weight;
    }
  }
  close();
  return batches;
}
