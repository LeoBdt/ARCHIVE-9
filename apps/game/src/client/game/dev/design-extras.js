import { DEVTOOLS, V, hash, rng } from "../engine/boot.js";
import { CH, PEOPLE } from "../data/server-data.js";

// What only the made-up servers have (dev/worlds.ts): two players who walk a loop, and a machine that pretends to work. Not with ?monde=site.
// The design's own (no ?monde in the address) also keeps the bonds it drew on people's arms, which the relations' page doesn't tell, and a
// channel that is no longer listened to, its shutters closed.
const STROLLERS = () => [
  { name: "Zoé", shirt: "#4aa3ff", from: V(6, 0, 62), legs: [[[V(2, 0, 50), V(2, 0, 40), V(10, 0, 30), V(22, 0, 28), V(30, 0, 28), V(31, 0, 31)], 6], [[V(27, 0, 28), V(18, 0, 26), V(8, 0, 16), V(5, 0, 2), V(1.6, 0, -11), V(1.6, 0, -20), V(3.4, 0, -27)], 8], [[V(1.6, 0, -18), V(1.6, 0, -11), V(5, 0, 4), V(4, 0, 30), V(2, 0, 44), V(6, 0, 62)], 3]] },
  { name: "Tom", shirt: "#3ddc84", from: V(-50, 0, 83.4), legs: [[[V(-30, 0, 86), V(-2, 0, 86), V(-2, 0, 60), V(-1.6, 0, 44), V(-12, 0, 28), V(-30, 0, 28), V(-38, 0, 28), V(-41, 0, 29.5)], 7], [[V(-36, 0, 28), V(-20, 0, 27), V(-16.5, 0, 2), V(-24, 0, 0), V(-30, 0, 0), V(-34, 0, 2)], 7], [[V(-27, 0, 0), V(-4, 0, 1), V(-1.6, 0, 44), V(-2, 0, 60), V(-2, 0, 86), V(-50, 0, 86), V(-50, 0, 83.4)], 5]] },
];
// what they put on in the wardrobe, and the antennas of the design's two bots
const WEAR = { "Zoé": { hair: { shape: "ponytail" }, shoes: "boots" }, Tom: { beard: "moustache", shoes: "clogs", shoeColor: "#6b4527" }, "Cum Slayer": { antenna: "double" } };
const AFFINITY = { Nico: 38, Lou: 44, Malik: 24, Kurt: -7, Inès: 12, Sacha: 27, Jade: 18, Théo: 9, Yanis: 21, Camille: 5, Bastien: -3, Zoé: 15, Tom: 31 };
// the others' were drawn from the name, after the rest of the card: a date, a number per member, three peers, the messages, a line
function affinity(name) {
  if (name in AFFINITY) return AFFINITY[name];
  const r = rng(hash(name) + 11), others = PEOPLE.filter((p) => p.inGuild && !p.bot && p.name !== name).length;
  for (let k = 0; k < 1 + others + 1 + Math.min(3, others) + 1 + 1; k++) r();
  return Math.round(-12 + r() * 52);
}

// the pictures of the made-up servers, by the name worlds.ts gives them (« a_ »: one that moves at Discord). One that isn't here can't be read
const PICTURES = import.meta.glob("./pictures/*.svg", { eager: true, query: "?url", import: "default" });
const photo = (avatar) => PICTURES[`./pictures/${avatar.replace(/^a_/, "")}.svg`] ?? `${import.meta.env.BASE_URL}no-such-picture.png`;

export function init() {
  const world = new URLSearchParams(location.search).get("monde");
  if (world === "site") return;
  Object.assign(DEVTOOLS, { strollers: STROLLERS(), wear: WEAR, photo, machine: true });
  if (world !== null) return;
  DEVTOOLS.affinity = affinity;
  CH.find((c) => c.name.endsWith("politique-2027")).unheard = true;
}
