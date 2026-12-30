import { DEVTOOLS, hash, rng } from "../engine/boot.js";
import { CH, DEC, TOOLS, VOICE } from "./server-data.js";

/* ---------- the channels the town is built from: their ids, and test hashes for a small or a big server ---------- */
// CH is in the order the channels were first listened to (prod: channel_directory by listened_at, then id): it decides the places (23-town.js).
// id: the Discord id (made up for the test hashes' own channels). It never changes: the house's place and colours come from it.
// test hashes: salons=N (N channels: the first of the list, then plausible ones) · salon=new | rename | close (one event of a house's life, 89-town-life.js)
const chId = (name) => "13" + String(hash(name)).padStart(16, "0");

export function init() {
{
  const h = decodeURIComponent(DEVTOOLS.address), n = /[#&]salons=(\d+)/.exec(h)?.[1];
  // names as people write them: an emoji nobody drew, a flag, a keycap, a skin tone, no emoji at all, accents, a long name
  const MORE = "📚┃lecture 🎬┃cinéma 🐈┃chats 🍕┃pizza 🏎️┃f1 🎸┃guitare 🌱┃jardin 🧩┃puzzles 🚲┃vélo ⚽┃foot 🎨┃dessin 🧪┃labo 🛠️┃bricolage 🏖️┃plage ☕┃café 📰┃actus 🦊┃firefox 🎂┃anniversaires 🔭┃astro 🧵┃couture 🇯🇵┃japon 🍜┃ramen 🎲┃jeux-de-société 🏔️┃rando général 🐍┃python 🦀┃rust 🎧┃podcasts 📈┃bourse 🧘┃calme 🚗┃covoiturage 🎁┃bons-plans 🗺️┃voyages 💼┃emplois 👋🏽┃présentations 🍺┃apéro 🐟┃aquarium 🔥┃memes 🏠┃coloc 🎹┃piano ⛄┃hiver 🍄┃champignons 📷┃argentique 🥐┃boulangerie 🐶┃chiens 🎮┃manettes 🧊┃minecraft 🏀┃basket 🌍┃langues 🥖┃fromage-et-pain 🎻┃classique 🚆┃trains 🧠┃agent-4 🛰️┃agent-5 🌧️┃météo 🧃┃goûter 🎭┃théâtre 🔑┃escape-game 🪴┃plantes 🥊┃boxe 🦖┃dinos 🍿┃séries-du-dimanche-soir 🎯┃objectifs".split(" ");
  const cat = (name, i) => (name.includes("agent-") ? "AGENTS" : i % 9 === 4 ? null : "TEXTUEL"), r = rng(97);
  const mk = (i) => { const name = MORE[i % MORE.length] + (i >= MORE.length ? `-${Math.floor(i / MORE.length) + 1}` : ""); return { name, cat: cat(name, i), n: Math.floor(3 + r() ** 3 * 900), hp: r() < 0.3 ? 1 + Math.floor(r() * 4) : 0, hb: 0, lively: 0, here: [], ago: {} }; };
  if (n != null) { while (CH.length > +n) CH.pop(); for (let i = 0; CH.length < +n; i++) CH.push(mk(i)); }
  // a channel that has just been added to the ones he listens to: its history is still being caught up
  if (/[#&]salon=new/.test(h)) CH.push({ ...mk(CH.length), site: true });
  for (const c of CH) c.id ??= chId(c.name);
  // nobody listened to yet: nothing was read, nothing decided today (the snapshot says it for DEC)
  if (!CH.length) { if (n != null) for (const k in DEC) DEC[k] = 0; for (const t of TOOLS) t[1] = 0; for (const v of VOICE) v[1].length = 0; }
}
}
