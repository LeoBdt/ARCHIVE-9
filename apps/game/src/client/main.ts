import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./style.css";
import { LOAD2 } from "./game/ui/loading2/switch.js";
import { Connection } from "./net/connection.ts";
import { siteLive } from "./net/live.ts";
import { Session } from "./net/session.ts";
import { loadWorld, type WorldSnapshot } from "./net/world.ts";
import { showNotice } from "./notice.ts";

// What is being tried exists in development and at /jeu-essai, and loads before anything else.
const tried = import.meta.env.DEV || import.meta.env.MODE === "trial" ? await (await import("./trial/start.ts")).startTrials() : undefined;
// The tests and tools exist in development only: the page sent to players never asks for them.
const dev = import.meta.env.DEV ? (await import("./game/dev/index.js")).dev : undefined;
const askTicket = import.meta.env.DEV ? (await import("./dev/account.ts")).devTicket() : undefined;
// Asked for while the game's code loads: the world is built from it, all at once.
const made = import.meta.env.DEV ? (await import("./dev/world.ts")).devWorldUrl() : undefined;
const asked = loadWorld(made);
// A made-up server plays its own life (game/dev/made-up-life.js).
const source = made !== undefined && !made.includes("monde=site") ? null : siteLive;
const waiting = source ? source.waiting() : Promise.resolve(null);
const code = import("./game/main.js");
code.catch(LOAD2.fail);
const { start } = await code;
const { LOAD } = await import("./game/ui/loading-screen.js");
const stage = await import("./game/net/others.js");

/** Joins the others. Resolves once the server answered, whatever it said. */
function join(): Promise<void> {
  return new Promise((resolve) => {
    let playing = false;
    let answered = false;
    // Playing, or about to: the page takes its place again when you come back to it.
    let wanted = true;
    const connection = new Connection({
      ...(askTicket ? { askTicket } : {}),
      onStatus: (status) => {
        playing = status === "playing";
        wanted = playing || status === "connecting" || status === "lost";
        stage.NET.frozen = !playing;
        // The first time, the loading screen is still up and says it all.
        if (status === "connecting" && !answered) return;
        answered = true;
        resolve();
        showNotice(status, () => {
          connection.start();
        });
      },
      onMessage: (message) => {
        session.receive(message, performance.now());
      },
    });
    const session = new Session(stage, (message) => connection.send(message));
    stage.NET.tick = (dt: number, now: number) => {
      session.frame(now, dt, playing);
    };
    // A hidden page draws nothing, so you stop where you are: the others are told, or they would wait for the rest of your step.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && playing) session.rest(performance.now());
    });
    // Going to another page keeps this one asleep in the browser, connection open: the others would see you stand there for minutes.
    addEventListener("pagehide", () => {
      connection.stop();
    });
    addEventListener("pageshow", (event) => {
      if (event.persisted && wanted) connection.start();
    });
    connection.start();
  });
}

async function play(snapshot: WorldSnapshot): Promise<void> {
  const world = start(dev, snapshot, { source, waiting: await waiting }, tried);
  world.catch(LOAD2.fail);
  // null: a page in development without an account, which plays alone.
  if (askTicket !== null) {
    // The way in opens once the server is there too (loadDone, camera/arrival.js).
    let arrived: (() => void) | undefined;
    (LOAD.waits as Promise<void>[]).push(new Promise<void>((resolve) => (arrived = resolve)));
    await world;
    await join();
    arrived?.();
  } else await world;
  if (import.meta.env.DEV) document.body.dataset.up = "1";
}

const answer = await asked;
if (typeof answer === "string") showNotice(answer);
else await play(answer);
