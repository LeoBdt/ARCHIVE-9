import { DEVTOOLS } from "../engine/boot.js";

// What the mockup read from the page itself: the options after # in the address, and the last error, shown in the tab's title.
DEVTOOLS.address = location.hash;
// ?accueil=2: the second version of the entry's screens (entry/). ?arrivee=a, b or c: another way in, once they are read (onboarding/)
const asked = new URLSearchParams(location.search);
DEVTOOLS.entry = asked.get("accueil") === "2";
DEVTOOLS.arrival = asked.get("arrivee") ?? "";
const fault = (text) => {
  DEVTOOLS.fault = text;
  document.title = "ERR " + text;
};
addEventListener("unhandledrejection", (e) => fault(String(e.reason?.stack ?? e.reason).slice(0, 400)));
addEventListener("error", (e) => fault(e.message + " " + (e.error?.stack ?? "").slice(0, 300)));
