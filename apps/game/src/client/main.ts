import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./style.css";

// The tests and tools exist in development only: the page sent to players never asks for them.
const dev = import.meta.env.DEV ? (await import("./game/dev/index.js")).dev : undefined;
const { start } = await import("./game/main.js");
await start(dev);
if (import.meta.env.DEV) document.body.dataset.up = "1";
