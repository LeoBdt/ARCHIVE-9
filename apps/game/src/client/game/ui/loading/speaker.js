/* The way to the loudspeaker, asked for with the page's first script. The state of a context just born says whether the browser lets us play: after a click on the site's
   own link, yes; an address typed, a reload, no, not before a click or a key here. Finding the loudspeaker holds the page for 100 ms, so the context is born without one
   (1 ms) and it is found beside the page's thread. allowed: `ac` is ready to play, `there` tells when it is heard. Otherwise `ac` waits for a click.
   Safari and Firefox have no sinkId on a context: asked early only when a click may have brought the player here. */
export const SPEAKER = { ac: null, allowed: false, there: Promise.resolve() };
const born = () => { try { SPEAKER.ac ??= new AudioContext(); } catch { /* no sound here */ } return SPEAKER.ac; };
export const speaker = born;
export function askSpeaker() {
  if (!globalThis.AudioContext) return;
  if (!("setSinkId" in AudioContext.prototype)) {
    const from = document.referrer && new URL(document.referrer).origin === location.origin, again = performance.getEntriesByType("navigation")[0]?.type === "reload";
    if (navigator.userActivation?.hasBeenActive || (from && !again) || navigator.getAutoplayPolicy?.("audiocontext") === "allowed") SPEAKER.allowed = born()?.state === "running";
    return;
  }
  const a = new AudioContext({ sinkId: { type: "none" } }); SPEAKER.allowed = a.state === "running";
  if (SPEAKER.allowed) SPEAKER.ac = a;
  SPEAKER.there = a.setSinkId("").then(() => { if (SPEAKER.ac === a) { if (a.state === "suspended") return a.resume(); } else { born(); return a.close(); } }).catch(() => { /* no loudspeaker: silent */ });
}
