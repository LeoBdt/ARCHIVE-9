// The samples and the music are files of the page, fetched when they are needed (the mockup carried every sample inside the page).
const urls = (found) => Object.fromEntries(Object.entries(found).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf(".")), url]));
const oggs = urls(import.meta.glob("./files/*.ogg", { query: "?url", import: "default", eager: true }));
const mp3s = urls(import.meta.glob("./files/*.mp3", { query: "?url", import: "default", eager: true }));
const music = urls(import.meta.glob("./music/*.mp3", { query: "?url", import: "default", eager: true }));

/** Each sample's address by name, in the order the loading screen counts them. */
export const SOUND_FILES = { ...oggs, ...mp3s };
/** What the way in does not wait for: the shop's music (2.7 MB for a minute and a half, as much as the thirteen next ones together) and the animals, fetched when you come near them. */
export const LATER = new Set(["shop_music", "sheep_1", "sheep_2", "sheep_3", "duck_1", "duck_2", "crow_1", "dove_1", "dove_2", "rat_1", "rat_2", "owl_1", "owl_2", "bee_1", "bee_2"]);
/** At low priority: the loading screen's own notes are asked first, and a note that comes too late is a note lost. */
export const soundBytes = (name) => fetch(SOUND_FILES[name], { priority: "low" }).then((answer) => answer.arrayBuffer());
export const musicFile = (id) => music[id];
