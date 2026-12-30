// What a character can wear, play and be followed by: the game's own lists, written out so the server can refuse anything else.
// The two must agree: apps/game/src/client/game/net/lists.test.ts reads the game's code and compares.

export const PIECES = {
  hair: ["short", "long", "curly", "spiky", "bald", "bob", "ponytail", "bun", "mohawk", "afro", "braids", "sideshave", "wavy", "lowtail", "twin", "goldbraid", "ember"],
  beard: ["none", "full", "moustache", "goatee", "sideburns", "long", "stubble", "braided"],
  glasses: ["none", "square", "round", "halfrim", "sun", "monocle", "patch", "goggles", "visor"],
  head: ["none", "hat", "cap", "hood", "beanie", "beret", "straw", "headband", "bandana", "pointed", "flowers", "tophat", "headset", "jester", "horned", "helm", "wizard", "crown", "halo", "laurel", "forgecap", "merchcap", "bardhat", "bascinet", "magehood", "catears", "ramhorns"],
  top: ["waistcoat", "tunic", "braces", "hoodie", "striped", "coat", "doublet", "rolled", "poncho", "dungarees", "tabard", "jerkin", "motley", "plate", "magerobe", "mantle", "surcoat", "enchanter", "smith", "minstrel", "merchant"],
  legs: ["trousers", "shorts", "skirt", "robe", "patched", "baggy", "hose", "greaves", "starrobe", "mailleg", "runelegs", "smithlegs", "bardlegs", "stripes"],
  shoes: ["shoes", "boots", "sandals", "clogs", "poulaines", "sabatons", "winged", "spurs", "babouches", "smithboots", "bardshoes", "merchboots"],
  extra: ["none", "scarf", "apron", "satchel", "necklace", "pouch", "bowtie", "bandolier", "flower", "medal", "lantern", "sword", "boost", "tome", "longsword", "staff", "torch", "tankard", "book", "bouquet", "hammer", "scales", "crystal"],
  back: ["none", "backpack", "cape", "quiver", "blanket", "shield", "longcape", "lute", "greatsword", "dragon", "fairy", "angel", "banner", "barrel", "hotte", "drum", "harp", "foxtail"],
} as const;

/** Dances, gestures, then the shows: around the player, over a region, over the whole kingdom. */
export const EMOTES = [
  ...["gigue", "balancier", "toupie", "protocole", "salut", "hourra", "reverence", "lanterne"] as const,
  ...["bal", "geant", "baleine", "orgue", "temps", "bouquet", "trou", "nuee"] as const,
  ...["feu", "aurore", "etoiles", "onde"] as const,
  ...["eclipse", "colosse", "dragon"] as const,
] as const;
export type Emote = (typeof EMOTES)[number];

export const PETS = ["bloop", "pigeon", "grenouille", "roy", "souris", "chouette", "herisson", "luciole", "domino", "zip", "fragment", "corbeau", "renard", "nuage", "octocat", "cumslayer", "fantome", "miniarchive", "flammeche", "shuttle", "distributeur", "dragonnet", "baleineau", "trounoir", "tonnerre", "cle", "mini9"] as const;
export type Pet = (typeof PETS)[number];

type Piece<Slot extends keyof typeof PIECES> = (typeof PIECES)[Slot][number];

/** The pieces and the colours, nothing else. A colour is #rrggbb: the wardrobe lets people pick any. */
export interface Look {
  skin: string;
  hair: { color: string; shape: Piece<"hair">; part: 1 | -1 };
  beard: Piece<"beard">;
  /** Absent: the hair's. */
  beardColor?: string | undefined;
  glasses: Piece<"glasses">;
  head: Piece<"head">;
  top: { color: string; style: Piece<"top"> };
  legs: Piece<"legs">;
  trousers: string;
  shoes: Piece<"shoes">;
  shoeColor: string;
  extra: Piece<"extra">;
  back: Piece<"back">;
  accent: string;
  accent2: string;
}

export const COLOR = /^#[0-9a-f]{6}$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * The look in a skin the browser kept, whatever became of it since: a piece that no longer exists is left out
 * and a colour that isn't one turns grey, so the server never has a reason to refuse it.
 */
export function toLook(saved: unknown): Look {
  const skin = isObject(saved) ? saved : {};
  const hair = isObject(skin.hair) ? skin.hair : {};
  const top = isObject(skin.top) ? skin.top : {};
  const piece = <Slot extends keyof typeof PIECES>(slot: Slot, value: unknown): Piece<Slot> => {
    const known = PIECES[slot] as readonly [Piece<Slot>, ...Piece<Slot>[]];
    return known.find((id) => id === value) ?? known[0];
  };
  const color = (value: unknown) => {
    const text = typeof value === "string" ? value.toLowerCase() : "";
    return COLOR.test(text) ? text : "#808080";
  };
  return {
    skin: color(skin.skin),
    hair: { color: color(hair.color), shape: piece("hair", hair.shape), part: hair.part === -1 ? -1 : 1 },
    beard: piece("beard", skin.beard),
    ...(skin.beardColor === undefined ? {} : { beardColor: color(skin.beardColor) }),
    glasses: piece("glasses", skin.glasses),
    head: piece("head", skin.head),
    top: { color: color(top.color), style: piece("top", top.style) },
    legs: piece("legs", skin.legs),
    trousers: color(skin.trousers),
    shoes: piece("shoes", skin.shoes),
    shoeColor: color(skin.shoeColor),
    extra: piece("extra", skin.extra),
    back: piece("back", skin.back),
    accent: color(skin.accent),
    accent2: color(skin.accent2),
  };
}
