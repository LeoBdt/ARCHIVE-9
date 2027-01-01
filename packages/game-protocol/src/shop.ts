import type { Emote, Pet } from "./look.ts";

// What is for sale and for how much, what the game pays, and the purse as the server tells it. The page shows these prices, the server
// charges them: a purchase at another price is refused. The rarities are the game's own (net/lists.test.ts compares).

export const ITEM_KINDS = ["piece", "emote", "pet"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const RARITIES = ["commun", "peu", "rare", "epique", "legendaire"] as const;
export type Rarity = (typeof RARITIES)[number];
/** How far a show reaches: around the player, over a region, over the whole kingdom. */
export type Reach = "premium" | "zone" | "map";

/** In ROY. */
export interface Prices {
  piece: Record<Rarity, number>;
  emote: Record<Reach, number>;
  pet: Record<Rarity, number>;
}
export const PRICES: Prices = {
  piece: { commun: 300, peu: 800, rare: 2_000, epique: 6_000, legendaire: 16_000 },
  emote: { premium: 2_000, zone: 6_000, map: 16_000 },
  pet: { commun: 1_500, peu: 4_000, rare: 10_000, epique: 30_000, legendaire: 80_000 },
};

/** The pieces for sale, as they are kept once bought (pieceKey, look.ts). */
export const PIECES_SOLD: Record<Rarity, readonly string[]> = {
  commun: ["hair:twin", "head:tophat", "head:forgecap", "head:merchcap", "head:bardhat", "top:tabard", "legs:hose", "legs:smithlegs", "legs:bardlegs", "shoes:spurs", "shoes:smithboots", "shoes:bardshoes", "shoes:merchboots", "extra:medal", "extra:torch", "extra:tankard", "extra:book", "extra:bouquet", "back:longcape", "back:barrel"],
  peu: ["glasses:goggles", "head:headset", "head:jester", "head:laurel", "head:catears", "top:jerkin", "top:smith", "top:minstrel", "top:merchant", "legs:mailleg", "shoes:sabatons", "extra:lantern", "extra:longsword", "extra:hammer", "extra:scales", "back:lute", "back:banner", "back:hotte", "back:drum"],
  rare: ["hair:goldbraid", "beard:braided", "head:horned", "head:helm", "head:bascinet", "head:ramhorns", "top:motley", "top:plate", "top:surcoat", "legs:greaves", "legs:runelegs", "shoes:babouches", "extra:sword", "back:greatsword", "back:harp"],
  epique: ["hair:ember", "glasses:visor", "head:wizard", "head:crown", "head:magehood", "top:magerobe", "top:enchanter", "legs:starrobe", "shoes:winged", "extra:boost", "extra:staff", "back:dragon", "back:fairy", "back:foxtail"],
  legendaire: ["head:halo", "top:mantle", "extra:tome", "extra:crystal", "back:angel"],
};
export const EMOTES_SOLD: Record<Reach, readonly Emote[]> = {
  premium: ["bal", "geant", "baleine", "orgue", "temps", "bouquet", "trou", "nuee"],
  zone: ["feu", "aurore", "etoiles", "onde"],
  map: ["eclipse", "colosse", "dragon"],
};
/** The two that are missing are never sold: PET_NEEDS, account.ts. */
export const PETS_SOLD: Record<Rarity, readonly Pet[]> = {
  commun: ["bloop", "pigeon", "grenouille", "roy"],
  peu: ["souris", "chouette", "herisson", "luciole", "domino", "zip"],
  rare: ["fragment", "corbeau", "renard", "nuage", "octocat"],
  epique: ["cumslayer", "fantome", "miniarchive", "flammeche", "shuttle", "distributeur"],
  legendaire: ["dragonnet", "baleineau", "trounoir", "tonnerre"],
};

const SOLD: Record<ItemKind, Record<string, readonly string[]>> = { piece: PIECES_SOLD, emote: EMOTES_SOLD, pet: PETS_SOLD };

/** Its rarity, or how far it reaches. Null: not for sale. */
export function rankOf(kind: ItemKind, id: string): string | null {
  return Object.entries(SOLD[kind]).find(([, ids]) => ids.includes(id))?.[0] ?? null;
}

/** Null: not for sale. */
export function priceOf(kind: ItemKind, id: string, prices = PRICES): number | null {
  const rank = rankOf(kind, id);
  return rank === null ? null : ((prices[kind] as Record<string, number>)[rank] ?? null);
}

/** What the game pays, in ROY: once per secret, and once for the first letter. */
export const REWARDS = { secret: 150, letter: 150 } as const;
/** The letter is answered at the castle: whoever claims its reward has found it. The page alone says the letter was read. */
export const LETTER_NEEDS = { kind: "zone", id: "castle" } as const;
export type RewardKind = keyof typeof REWARDS;

export type Owned = Record<ItemKind, string[]>;
export const nothingOwned = (): Owned => ({ piece: [], emote: [], pet: [] });

/** What was bought and won in the game. */
export interface PurseMove {
  kind: ItemKind | RewardKind;
  id: string;
  /** Below 0 for a purchase. */
  amount: number;
  /** ISO, when it was asked for. */
  at: string;
  /** done: paid. answer: nobody answered yet. bank: the bank is empty, the reward stays due. refused: a purchase that wasn't paid, nothing was taken. */
  state: "done" | "answer" | "bank" | "refused";
}

export interface Purse {
  /** down: the ROY service doesn't answer. closed: this game has no key to it, or a refused one. */
  shop: "open" | "down" | "closed";
  /** False when nothing is kept of this player: they can neither buy nor be paid. */
  kept: boolean;
  /** Read from the ROY service, never kept. Null when it can't be. */
  balance: number | null;
  prices: Prices;
  owned: Owned;
  /** The newest first. */
  moves: PurseMove[];
}

/**
 * How a purchase ended. given: paid, and theirs. waiting: the payment left and nobody knows yet, it ends by itself.
 * gone: paid, and their game was erased meanwhile, the purchase with it. All the others: nothing was paid. funds: not enough ROY. price: it changed, the purse that comes with it has the new one.
 */
export type DealEnd = "given" | "waiting" | "gone" | "owned" | "funds" | "price" | "unsold" | "down" | "closed";
