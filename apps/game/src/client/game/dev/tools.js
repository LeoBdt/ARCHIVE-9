import { DEVTOOLS } from "../engine/boot.js";

// What the mockup read from the page itself: the options after # in the address, and the last error, shown in the tab's title.
DEVTOOLS.address = location.hash;
const fault = (text) => {
  DEVTOOLS.fault = text;
  document.title = "ERR " + text;
};
addEventListener("unhandledrejection", (e) => fault(String(e.reason?.stack ?? e.reason).slice(0, 400)));
addEventListener("error", (e) => fault(e.message + " " + (e.error?.stack ?? "").slice(0, 300)));
