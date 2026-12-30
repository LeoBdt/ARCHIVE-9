import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { getJson, type Home, type Viewer } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { LiveScreen } from "../components/LiveScreen.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { makeBus, resume, routed, soundInit, tone } from "../../../../screen/src/client/sound.ts";
import { WayDoor } from "./Ways.tsx";
import { openDirect } from "../openDirect.ts";

const DRAWER_TABS = ["#7cc4ff", "#6ee7a8", "#f5c04a", "#c4a0ff", "#ff8a95", "#7cc4ff", "#f5c04a", "#6ee7a8", "#ff8a95", "#c4a0ff", "#6ee7a8", "#7cc4ff"];

/** The first moment of le direct's intro: the click, then the address typing itself. Entering by the door turns the sound on. */
function clickSound(): void {
  try {
    localStorage.setItem("a9-son", "1");
  } catch {
    // No storage: the sound is on all the same.
  }
  if (!soundInit()) return;
  void resume();
  routed(makeBus(1), () => {
    tone(2200, 0.03, { vol: 0.25 });
    tone(700, 0.05, { vol: 0.2, delay: 0.01 });
    for (let i = 0; i < 6; i++) tone(2600 + i * 90, 0.012, { vol: 0.05, delay: 0.1 + i * 0.025 });
  });
}

/** The door: the live screen or the back office, and a third way in for whoever has one. */
export function Hub({ viewer }: { viewer: Viewer }) {
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["home"], queryFn: () => getJson<Home>("/api/home"), refetchInterval: 60_000 });
  const [leaving, setLeaving] = useState<"direct" | "bureau" | null>(null);
  const go = (door: "direct" | "bureau") => {
    setLeaving(door);
    if (door === "direct") clickSound();
    const wait = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 520;
    setTimeout(() => {
      // Le direct takes over this page, the sound already let in; the mock only has a stub.
      if (door === "direct" && import.meta.env.MODE !== "mock") void openDirect();
      else void navigate(door === "direct" ? "/direct" : "/accueil");
    }, wait);
  };
  return (
    <main className={`hub${leaving ? ` leaving ${leaving}` : ""}`}>
      <header className="hub-top">
        <span className="state" style={{ color: data?.paused ? "var(--faint)" : "var(--green)" }}>
          <i style={{ background: data?.paused ? "var(--faint)" : "var(--green)" }} />
          {data?.paused ? "EN VEILLE" : "EN LIGNE"}
        </span>
        <span className="hub-brand">ARCHIVE-9</span>
        <span className="hub-me">
          <Avatar id={viewer.id} name={viewer.name} hash={viewer.avatar} size={24} />
          {viewer.name}
        </span>
      </header>
      <h1 className="sr-only">{viewer.game ? `Le direct, le bureau, ${viewer.game.door.name}` : "Le direct ou le bureau"}</h1>
      <div className={`doors${viewer.game ? " three" : ""}`}>
        <button
          type="button"
          className="door door-direct"
          onClick={() => {
            go("direct");
          }}
        >
          <span className="mini-live">
            <LiveScreen icon={data?.icon} last={data?.feed[0]?.text ?? "Rien de nouveau pour l'instant"} />
          </span>
          <b>Le direct</b>
          <span>en ce moment</span>
          <span className="door-url">/direct</span>
        </button>
        <button
          type="button"
          className="door door-bureau"
          onClick={() => {
            go("bureau");
          }}
        >
          <span className="door-drawers" aria-hidden="true">
            {DRAWER_TABS.map((c, i) => (
              <i key={i} style={{ ["--tab" as string]: c, animationDelay: `${String(i * 0.07)}s` }} />
            ))}
          </span>
          <b>Le bureau</b>
          <span>dossiers, archives</span>
          <span className="door-url">/accueil</span>
        </button>
        {viewer.game && <WayDoor way={viewer.game.door} inside={viewer.game.ways.length > 1} />}
      </div>
    </main>
  );
}

/** In the mock, which has no live screen behind it. */
export function DirectStub() {
  return (
    <main className="hub direct-stub">
      <Sprite cell={10} mood="amused" />
      <h1 className="hub-brand">Le direct</h1>
      <p className="soft">Le direct ne tourne pas dans la maquette.</p>
      <Link to="/" className="button-ghost small">
        Revenir au hub
      </Link>
    </main>
  );
}
