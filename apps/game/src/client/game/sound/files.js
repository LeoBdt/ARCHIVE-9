// The samples and the music are files of the page, fetched when they are needed (the mockup carried every sample inside the page).
const urls = (found) => Object.fromEntries(Object.entries(found).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, path.lastIndexOf(".")), url]));
const oggs = urls(import.meta.glob("./files/*.ogg", { query: "?url", import: "default", eager: true }));
const mp3s = urls(import.meta.glob("./files/*.mp3", { query: "?url", import: "default", eager: true }));
const music = urls(import.meta.glob("./music/*.mp3", { query: "?url", import: "default", eager: true }));

/** Each sample's address by name, in the order the loading screen counts them. */
export const SOUND_FILES = { ...oggs, ...mp3s };
export const soundBytes = (name) => fetch(SOUND_FILES[name]).then((answer) => answer.arrayBuffer());
export const musicFile = (id) => music[id];
