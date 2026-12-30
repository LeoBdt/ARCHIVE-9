import { DEVTOOLS, hash } from "../engine/boot.js";
import { DOSSIERS } from "../data/server-data.js";



export function init() {
// test hook: #ds=N fills the archives up to N dossiers of a few fragments (past 40 places a third aisle opens: 40-castle.js archLayout)
{ const n = +(/[#&]ds=(\d+)/.exec(DEVTOOLS.address)?.[1] ?? 0); for (let i = DOSSIERS.length; i < n; i++) { const name = `Membre ${i + 1}`; DOSSIERS.push({ name, items: Array.from({ length: 1 + (hash(name) % 6) }, (_, k) => hash(name + k) % 7) }); } }
}
