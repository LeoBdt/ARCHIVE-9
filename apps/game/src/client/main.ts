import { fromWire, TICK_MS, toWire, type ServerMessage, type WirePlayer } from "@archive-9/game-protocol/protocol";
import { wish } from "./keys.ts";
import { ServerClock } from "./net/clock.ts";
import { Connection } from "./net/connection.ts";
import { Track } from "./net/track.ts";
import { showNotice } from "./notice.ts";
import { World3d } from "./scene.ts";
import "./style.css";
import { Walker } from "./walk.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#world");
if (!canvas) throw new Error("no canvas");

const world = new World3d(canvas);
const clock = new ServerClock();
const others = new Map<number, Track>();
let me: { id: number; walker: Walker; back: number } | null = null;
let playing = false;

const connection = new Connection({
  onStatus: (status) => {
    playing = status === "playing";
    showNotice(status, () => {
      connection.start();
    });
  },
  onMessage: receive,
});

function join({ id, name, pose }: WirePlayer, now: number) {
  world.add(id, name);
  others.set(id, new Track(fromWire(pose), now));
}

function receive(message: ServerMessage) {
  const local = performance.now();
  switch (message.t) {
    case "welcome":
      world.clear();
      others.clear();
      clock.start(message.now, local);
      me = { id: message.id, walker: new Walker(fromWire(message.pose)), back: 0 };
      world.add(message.id, "");
      for (const player of message.players) join(player, message.now);
      break;
    case "join":
      join(message.player, clock.now(local));
      break;
    case "leave":
      world.remove(message.id);
      others.delete(message.id);
      break;
    case "moves":
      for (const [id, ago, ...pose] of message.moves) others.get(id)?.add(fromWire(pose), message.now - ago);
      break;
    case "back":
      if (me) me.back = message.n;
      me?.walker.put(fromWire(message.pose));
      break;
    case "pong":
      clock.add(message.at, message.now, local);
      break;
    case "renew":
      break;
  }
}

let sent = "";
let sentAt = 0;
/** Where we stand, stamped with the moment it was true: sent right after the step that made it. */
function tell(local: number) {
  if (!me || !playing || local - sentAt < TICK_MS - 1) return;
  const pose = toWire(me.walker.pose);
  const now = `${me.id} ${pose.join()}`;
  if (now === sent) return;
  if (connection.send({ t: "move", n: me.back, at: Math.round(clock.now(local)), pose })) [sent, sentAt] = [now, local];
}

let last = performance.now();
function frame(time: number) {
  const dt = Math.min(0.1, Math.max(0, (time - last) / 1000));
  last = time;
  if (me) {
    if (playing) me.walker.step(wish(), world.yaw, dt);
    tell(performance.now());
    world.place(me.id, me.walker.pose, time / 1000);
    const now = clock.now(performance.now());
    for (const [id, track] of others) world.place(id, track.at(now), time / 1000);
    world.render(me.walker.pose);
  }
  requestAnimationFrame(frame);
}

connection.start();
requestAnimationFrame(frame);
