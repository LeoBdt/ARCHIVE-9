import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./style.css";
import "./style-loading.css";
import "./style-pet-wheel.css";
import "./game/ui/loading/screen.js";
import { LOADER } from "./game/ui/loading/loader.js";
import { Connection } from "./net/connection.ts";
import { loadSaves, SAVES } from "./net/saves.ts";
import { siteLive, type LiveSource } from "./net/live.ts";
import { runsOn, servedPage, watchPage } from "./net/newer.ts";
import { PURSE } from "./net/purse.ts";
import { Session } from "./net/session.ts";
import { loadWorld, type WorldSnapshot } from "./net/world.ts";
import { showNewer } from "./new-version.ts";
import { showNotice } from "./notice.ts";

// Development and a trial have no bank: a made-up purse, unless the page asks for the server's (`?bourse=vraie`, development only).
if ((import.meta.env.DEV && !new URLSearchParams(location.search).get("bourse")) || import.meta.env.MODE === "trial") (await import("./trial/purse.ts")).makeUpPurse();
// What is being tried exists in development and at /jeu-essai, and loads before anything else.
const tried = import.meta.env.DEV || import.meta.env.MODE === "trial" ? await (await import("./trial/start.ts")).startTrials() : undefined;
// The tests and tools exist in development only: the page sent to players never asks for them.
const dev = import.meta.env.DEV ? (await import("./game/dev/index.js")).dev : undefined;
const askTicket = import.meta.env.DEV ? (await import("./dev/account.ts")).devTicket() : undefined;
// Asked for while the game's code loads: the world is built from it, all at once.
const made = import.meta.env.DEV ? (await import("./dev/world.ts")).devWorldUrl() : undefined;
const asked = loadWorld(made);
// What the places being tried tell the others.
const shared = import.meta.env.DEV || import.meta.env.MODE === "trial" ? await import("./trial/shared.ts") : undefined;
// The real game only: a trial and development keep to their browser.
const mine = import.meta.env.DEV || import.meta.env.MODE === "trial" ? Promise.resolve(true) : loadSaves();
// Is this page still the game that is served? Asked when it may have changed: an update's step, a cut that ends, a tab you come back to. Vite reloads by itself in development.
const askNewer = import.meta.env.DEV ? () => undefined : watchPage({ served: servedPage, has: runsOn, tell: showNewer, base: import.meta.env.BASE_URL });
const live: LiveSource = {
  ...siteLive,
  listen: (on) => {
    siteLive.listen({
      events: (events) => {
        on.events(events);
        if (events.some((event) => event.kind === "deploy")) void askNewer();
      },
      open: () => {
        on.open();
        void askNewer();
      },
    });
  },
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void askNewer();
});
// A made-up server plays its own life (game/dev/made-up-life.js).
const source = made !== undefined && !made.includes("monde=site") ? null : live;
const waiting = source ? source.waiting() : Promise.resolve(null);
const code = import("./game/main.js");
code.catch(LOADER.fail);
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
        if (!playing) PURSE.cut();
        // The first time, the loading screen is still up and says it all.
        if (status === "connecting" && !answered) return;
        answered = true;
        resolve();
        // A trial's own updates write no step: its server starting again is what says it.
        if (playing) void askNewer();
        showNotice(status, () => {
          connection.start();
        });
      },
      onMessage: (message) => {
        session.receive(message, performance.now());
        shared?.hear(message);
      },
    });
    const session = new Session(stage, (message) => connection.send(message), SAVES, PURSE);
    shared?.link((message) => connection.send(message));
    stage.NET.tick = (dt: number, now: number) => {
      session.frame(now, dt, playing);
    };
    stage.NET.figures = {
      measure: (on) => {
        connection.measure(on);
      },
      read: (now) => ({ trip: playing ? session.trip : null, waits: !playing || session.waits(now), players: playing ? session.size + 1 : null, cuts: connection.cuts, meter: connection.meter }),
    };
    // A hidden page draws nothing, so you stop where you are: the others are told, or they would wait for the rest of your step.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && playing) session.rest(performance.now());
    });
    // Going to another page keeps this one asleep in the browser, connection open: the others would see you stand there for minutes.
    addEventListener("pagehide", () => {
      SAVES.tell((message) => connection.send(message), Infinity);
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
  world.catch(LOADER.fail);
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

const [answer, ready] = await Promise.all([asked, mine]);
if (typeof answer === "string") showNotice(answer);
else if (!ready) showNotice("unreachable");
else await play(answer);
