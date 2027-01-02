import { AC, BUF, snd } from "../sound/sound.js";

/* ---------- the sounds of the places made to explore ----------
   Recordings, all given to the public domain (CC0 1.0), cut, levelled and filtered for the game (sound/places/):
     stone-1..6, wood-1..6   footsteps in boots, on stone and on planks   freesound.org/s/521590, /s/521589   Fission9
     landing                 two feet on hard ground                      freesound.org/s/464489              elynch0901
     missed                  a fall into cloth                            freesound.org/s/496188              JonasTisell
     bell                    a ship's bell, one ring                      freesound.org/s/353233              Sojan
     maze-bell               a church bell                                freesound.org/s/378799              kgeshev
     bowl                    a singing bowl                               freesound.org/s/202003              ryancacophony
     nest                    a small bowl, struck                         freesound.org/s/76888               airtaxi
     lever                   the push bar of a heavy door                 freesound.org/s/835550              Autobot8299
     ride                    a funicular on its way                       freesound.org/s/442493              BonnyOrbit
     sluice                  a gate that creaks, a ratchet winch          freesound.org/s/861827, /s/454148   qubodup, kyles
     drain                   a waterfall, a sink that empties             freesound.org/s/432798, /s/268340   lohmann333, vanoosbree
     splash                  a jump into a lake                           freesound.org/s/628350              Urkki69
     helm                    creaking timber, a rope that strains         freesound.org/s/456814, /s/664929   Breviceps, vestibule-door
     hatch                   an old wooden door, a trapdoor underfoot     freesound.org/s/842232, /s/202106   Sandwichbill, spookymodem
     toll                    the bell of a catholic church                freesound.org/s/120833              odilonmarcenaro
     music-box               a music box wound up, then a glockenspiel    freesound.org/s/171233, and VSCO 2  OrbitalChiller
     harp-1..8, gather, wake, crown, drowse, vault, crank   harp, cymbal, gong, timpani, bells, ratchet   github.com/sgossner/VSCO-2-CE   Versilian Studios
   They are fetched when one comes near a place that has some (warm), never by the game itself. */
const FILES = Object.fromEntries(Object.entries(import.meta.glob("../sound/places/*.mp3", { query: "?url", import: "default", eager: true })).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, -4), url]));
const several = (name, n) => Array.from({ length: n }, (_, i) => `${name}-${i + 1}`);
// what has several takes, and what the game's own recordings already say
const TAKES = { stone: several("stone", 6), wood: several("wood", 6), rung: several("wood", 6), leaves: ["leaf_1", "leaf_2", "leaf_3", "leaf_4"], wheel: ["creak1", "creak2", "creak3"], dock: ["doorClose_2", "doorClose_4"] };
export const RECORDED = [...Object.keys(FILES), ...Object.keys(TAKES)];
let warmed = false; const lastTake = {}, key = (name) => (FILES[name] ? "outing-" + name : name);
/** Fetches them all, once there is something to hear them with. */
export function warm() {
  if (!AC || warmed) return; warmed = true; for (const [name, url] of Object.entries(FILES)) { fetch(url).then((r) => r.arrayBuffer()).then((b) => AC.decodeAudioData(b)).then((b) => (BUF[key(name)] = b), () => { /* it stays silent */ }); }
}
// one of its takes, never the same twice in a row
function take(name) { const all = TAKES[name]; if (!all) return name; let n = Math.floor(Math.random() * (all.length - 1)); if (n >= (lastTake[name] ?? all.length)) n++; lastTake[name] = n; return all[n]; }

export function play(name, at = null, vol = 1, rate = 1) { if (!AC) return; warm(); snd(key(take(name)), at, vol, rate); }
