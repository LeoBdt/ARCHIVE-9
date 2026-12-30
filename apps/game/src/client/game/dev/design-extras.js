import { CH, VOICE } from "../data/server-data.js";

// The design's own server (no ?monde in the address) has two things the site's snapshot can't say: who is in a voice channel, and a channel that
// is no longer listened to, its shutters closed.
export function init() {
  if (new URLSearchParams(location.search).get("monde") !== null) return;
  VOICE[0][1].push("Lou", "Jade", "Kurt");
  CH.find((c) => c.name.endsWith("politique-2027")).unheard = true;
}
