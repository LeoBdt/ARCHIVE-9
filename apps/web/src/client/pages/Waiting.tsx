import "../waiting.css";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { getJson } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Failed } from "../components/PageError.tsx";
import { PixelIcon, type PixelIconName } from "../components/PixelIcon.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { TIME_ZONE, usd } from "../format.ts";
import { ANALYSIS_DONE_SHOWN_MS, currentRow, dur, hm, MIN, nextRow, pl, STEPS, type StepRow } from "../waiting-steps.ts";
import type { PassStep, WaitKind, WaitingCatchUp, WaitingConversation, WaitingPacket, WaitingPerson, WaitingView } from "../waiting-types.ts";

/** Messages shown per conversation before « Afficher N plus anciens ». */
const SHOW = 5;
/** Items shown per tile before « Afficher N de plus ». */
const TILE = 4;
const hms = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { timeZone: TIME_ZONE });
const day = (t: string) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: TIME_ZONE });
const mins = (ms: number) => {
  const m = Math.max(0, Math.round(ms / MIN));
  return m >= 60 ? `${String(Math.floor(m / 60))} h ${String(m % 60).padStart(2, "0")}` : `${String(m)} min`;
};
const fr = (n: number) => n.toLocaleString("fr-FR");
/** A countdown with its seconds running, so it can't pass for a time of day: « 21:49:58 », « 03:07 ». */
const inTime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${String(h)}:${mm}:${ss}` : `${mm}:${ss}`;
};
const k = (color: string) => ({ "--k": color }) as CSSProperties;
const STEP: Record<string, string> = { purge: "le ménage", vecteurs: "l'index de recherche", résumés: "les rapports", réflexion: "ma réflexion", rangement: "le rangement des dossiers" };
const STAGE = { rassembler: "je rassemble ma journée", enquête: "j'enquête sur mes difficultés", réfléchir: "je réfléchis", écrire: "j'écris ce que j'en retiens" } as const;
const STEP_ICON: Record<PassStep, PixelIconName> = { purge: "bin", vecteurs: "find", résumés: "page", analyse: "scroll", réflexion: "bulb", rangement: "broom" };
/** How each rule reads a conversation, and its colour. */
const RULE: Record<WaitKind, [string, string]> = {
  done: ["FINIE", "var(--green)"],
  open: ["EN COURS", "var(--yellow)"],
  long: ["EN ATTENTE DEPUIS 1 H", "var(--bronze)"],
  full: ["UN PAQUET PLEIN", "var(--bronze)"],
  reflection: ["AVANT LA RÉFLEXION", "var(--purple)"],
  catchup: ["RATTRAPAGE", "var(--bronze)"],
  order: ["SUR DEMANDE", "var(--bronze)"],
};
const REFLECTION = { midday: "RÉFLEXION DE MIDI", evening: "RÉFLEXION DU SOIR" };

/** The server's clock, moved by how long since that answer came back (not since the page opened). */
function useClock(serverNow: string | undefined, receivedAt: number): number {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      tick((n) => n + 1);
    }, 1000);
    return () => {
      clearInterval(id);
    };
  }, []);
  if (!serverNow || !receivedAt) return Date.now();
  return new Date(serverNow).getTime() + (Date.now() - receivedAt);
}

/** The pass grid goes on while the page waits for its next answer. */
const passAt = (next: number, tickMs: number, now: number) => (next >= now ? next : next + Math.ceil((now - next) / tickMs) * tickMs);

/** When a conversation is read, seen from now: a pass gone by means the next one. */
function whenOf(c: WaitingConversation, next: number, tickMs: number, now: number): number {
  const at = new Date(c.plan.at).getTime();
  if (c.plan.reading || c.plan.afterCatchUp) return at;
  return passAt(Math.max(at, next), tickMs, now);
}

function Face({ p, size }: { p: WaitingPerson; size: number }) {
  return (
    <span className="w-av" aria-hidden="true">
      <Avatar id={p.memberId} name={p.name} hash={p.avatar} size={size} />
    </span>
  );
}

/** One way to be read: how far along it is, and what happens when it gets there. */
function Lane({ label, value, share, text, win }: { label: string; value: string; share: number; text: string; win: boolean }) {
  return (
    <div className={`w-lane${win ? " win" : ""}`}>
      <span className="w-lane-h">
        <span>{label}</span>
        <span>{value}</span>
      </span>
      <span className="w-meter" aria-hidden="true">
        <i style={{ width: `calc(${String(Math.min(1, Math.max(0, share)) * 100)}% - 2px)` }} />
      </span>
      <small>{text}</small>
    </div>
  );
}

function Conversation({ c, view, now, next }: { c: WaitingConversation; view: WaitingView; now: number; next: number }) {
  const [all, setAll] = useState(false);
  const { rules } = view;
  const p = c.plan;
  const when = whenOf(c, next, rules.tickMs, now);
  const first = new Date(c.firstAt).getTime();
  const settle = String(rules.settleMs / MIN);
  const chip = RULE[p.kind];
  // Three ways to be read; the first one there wins.
  const finished = rules.finishedAfterMs / MIN;
  const maxWait = rules.maxWaitMs / MIN;
  const silent = Math.min(finished, Math.max(0, Math.floor((now - new Date(c.lastAt).getTime()) / MIN)));
  const waited = Math.min(maxWait, Math.max(0, Math.floor((now - first) / MIN)));
  const win = p.kind === "open" || p.kind === "done" ? "silence" : p.kind === "long" ? "wait" : p.kind === "full" ? "weight" : "";
  const settled = `je lis les ${String(p.read)} messages de plus de ${settle} min`;
  const label = p.reading
    ? ["CE TOUR, EN LECTURE", true]
    : p.afterCatchUp
      ? [view.catchup?.endsAt ? `APRÈS LE RATTRAPAGE, VERS ${hm(when)}` : "APRÈS LE RATTRAPAGE", true]
      : when === next
        ? [`PROCHAIN TOUR ${hm(when)}`, false]
        : [`TOUR DE ${hm(when)}`, true];

  const shown = all ? c.messages : c.messages.slice(-SHOW);
  const offset = c.messages.length - shown.length;
  // Read in part: the messages after the first `read` wait for a later pass.
  const partial = p.kind !== "done" && p.kind !== "open" && p.read < c.count;
  const cut = partial ? Math.max(0, p.read - offset) : -1;
  return (
    <article className="w-conv" style={k(chip[1])}>
      <div className="w-conv-h">
        <div className="w-conv-t">
          <b>{c.where}</b>
          {c.people.length > 0 && <span>{c.people.join(", ")}</span>}
          <span className="w-state">{chip[0]}</span>
        </div>
        <span className={`w-at${label[1] ? " later" : ""}`}>{label[0]}</span>
        <div className="w-race">
          <Lane
            label="SILENCE"
            value={`${String(silent)} / ${String(finished)} min`}
            share={silent / finished}
            win={win === "silence"}
            text={win !== "silence" ? "un nouveau message remet à zéro" : p.kind === "done" ? "finie, je la lis en entier" : `finie à ${hm(p.quietAt ?? when)} si personne n'écrit`}
          />
          <Lane label="ATTENTE" value={`${String(waited)} / ${String(maxWait)} min`} share={waited / maxWait} win={win === "wait"} text={win === "wait" ? settled : `à ${String(maxWait / 60)} h, vers ${hm(first + rules.maxWaitMs)}`} />
          <Lane
            label="POIDS"
            value={`${fr(c.tokens)} / ${fr(rules.fullTokens)} tokens`}
            share={c.tokens / rules.fullTokens}
            win={win === "weight"}
            text={win === "weight" ? settled : c.tokens < rules.fullTokens ? `${fr(rules.fullTokens - c.tokens)} tokens avant un paquet plein` : "un paquet plein"}
          />
        </div>
      </div>
      {c.hidden ? (
        <p className="w-hidden">{pl(c.count, "message")} : je n'en montre que le nombre.</p>
      ) : (
        <>
          {offset > 0 && (
            <div className="w-more">
              <button
                type="button"
                className="w-btn"
                onClick={() => {
                  setAll(true);
                }}
              >
                Afficher {offset} plus ancien{offset > 1 ? "s" : ""}
              </button>
            </div>
          )}
          <ol className="w-msgs">
            {shown.map((m, i) => (
              <Row key={m.id} cutHere={i === cut && cut < shown.length} keep={cut >= 0 && i >= cut} settle={settle}>
                <time>{hm(m.at)}</time>
                <Face p={{ memberId: m.authorId, name: m.name, avatar: m.avatar }} size={34} />
                <p>
                  <span className="w-who">{m.name}</span>
                  {m.content || "(sans texte)"}
                </p>
              </Row>
            ))}
          </ol>
        </>
      )}
    </article>
  );
}

function Row({ cutHere, keep, settle, children }: { cutHere: boolean; keep: boolean; settle: string; children: ReactNode }) {
  return (
    <>
      {cutHere && (
        <li className="w-cut" aria-hidden="true">
          PLUS RÉCENTS QUE {settle} MIN : PLUS TARD
        </li>
      )}
      <li className={keep ? "keep" : undefined}>{children}</li>
    </>
  );
}

/**
 * A packet's messages count as read only when its answer comes back. Meanwhile: how many it has
 * probably gone through at the recent pace, never all of them before the answer.
 */
function packetGuess(p: WaitingPacket | null, now: number): number {
  if (!p?.expectedMs) return 0;
  const elapsed = now - new Date(p.since).getTime();
  return Math.max(0, Math.min(p.messages - 1, Math.floor((p.messages * elapsed) / p.expectedMs)));
}

/** « depuis 00:47, environ 2 min », or that it runs longer than expected. */
function packetTime(p: WaitingPacket, now: number): string {
  const elapsed = now - new Date(p.since).getTime();
  const since = `depuis ${dur(elapsed)}`;
  if (!p.expectedMs) return since;
  return elapsed > p.expectedMs ? `${since}, plus long que prévu (environ ${mins(p.expectedMs)})` : `${since}, environ ${mins(Math.max(MIN, p.expectedMs))}`;
}

function CatchUp({ c, now }: { c: WaitingCatchUp; now: number }) {
  const guess = c.phase === "analyse" ? Math.min(packetGuess(c.packet, now), c.total - c.analysed) : 0;
  const on = c.phase === "archivage" ? 1 : c.phase === "attente" ? 2 : 3;
  const waited = c.waitingSince ? (c.analysingSince ? new Date(c.analysingSince).getTime() : now) - new Date(c.waitingSince).getTime() : null;
  const steps: [string, string][] = [
    ["LECTURE", `${String(c.found)} trouvés`],
    ["ARCHIVAGE", `${String(c.stored)} rangés`],
    ["MON TOUR", waited === null ? "après l'archivage" : c.analysingSince ? `attendu ${dur(waited)}` : `depuis ${dur(waited)}`],
    ["ANALYSE", `${String(c.analysed)} sur ${String(c.total)}`],
    ["FINI", c.endsAt ? `vers ${hm(c.endsAt)}` : "à estimer"],
  ];
  const share = (n: number) => (n / Math.max(1, c.total)) * 100;
  return (
    <div className="w-catch" style={k("var(--yellow)")}>
      <div className="w-catch-h">
        <span className="w-badge">RATTRAPAGE</span>
        <b>
          {c.channel === null ? "Salon privé" : `#${c.channel}`} : {c.total} messages
        </b>
        <small>
          lancé par {c.requester} {c.via === "site" ? "depuis le site" : "avec /rattraper"} à {hm(c.startedAt)}
        </small>
      </div>
      <ol className="w-steps">
        {steps.map(([l, n], i) => (
          <li key={l} className={i < on ? "done" : i === on ? "on" : undefined}>
            {l}
            <small>{n}</small>
          </li>
        ))}
      </ol>
      <div className="w-big-bar" role="progressbar" aria-valuenow={c.analysed} aria-valuemax={c.total} aria-label="Messages lus">
        <i style={{ width: `calc(${String(share(c.analysed))}% - 6px)` }} />
        {c.packet && <em style={{ left: `calc(${String(share(c.analysed))}% + 3px)`, width: `calc(${String(share(Math.min(c.packet.messages, c.total - c.analysed)))}% - 3px)` }} />}
        {guess > 0 && <b style={{ left: `calc(${String(share(c.analysed))}% + 3px)`, width: `calc(${String(share(guess))}% - 3px)` }} />}
      </div>
      <div className="w-figs">
        <div className="w-fig">
          <span>LUS</span>
          <b>
            {c.analysed} / {c.total}
          </b>
          <small>
            {Math.round(share(c.analysed))} %{guess > 0 ? `, environ ${String(guess)} de plus dans le paquet en cours` : ""}
          </small>
        </div>
        <div className="w-fig">
          <span>PAQUET EN COURS</span>
          <b>{c.packet ? pl(c.packet.messages, "message") : "aucun"}</b>
          <small>{c.packet ? `${c.packet.of > 1 ? `${String(c.packet.index)} sur ${String(c.packet.of)}, ` : ""}${packetTime(c.packet, now)}` : c.phase === "analyse" ? "je prépare le suivant" : "pas encore"}</small>
        </div>
        <div className="w-fig">
          <span>FIN ESTIMÉE</span>
          <b>{c.endsAt ? hm(c.endsAt) : "à estimer"}</b>
          <small>{!c.endsAt ? "dès les premiers messages lus" : c.analysed > 0 ? `au rythme des ${String(c.analysed)} premiers` : "au rythme de mes dernières analyses"}</small>
        </div>
        <div className="w-fig" style={k("var(--yellow)")}>
          <span>DÉPENSÉ</span>
          <b>{usd(c.costUsd)}</b>
          <small>
            sur {usd(c.capUsd)} au plus, {pl(c.facts, "fragment")}
          </small>
          <span className="w-mini">
            <i style={{ width: `calc(${String(Math.min(1, c.costUsd / Math.max(c.capUsd, 1e-9)) * 100)}% - 2px)` }} />
          </span>
        </div>
      </div>
    </div>
  );
}

interface TileItem {
  key: string;
  who: WaitingPerson | null;
  text: string;
  side: string;
  why?: string;
}

function Tile({ icon, color, label, items, count = items.length }: { icon: PixelIconName; color: string; label: string; items: TileItem[]; count?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, TILE);
  return (
    <div className="w-tile" style={k(color)}>
      <div className="w-tile-h">
        <span className="w-ic">
          <PixelIcon name={icon} size={20} />
        </span>
        <b>{count}</b>
        <span>{label}</span>
      </div>
      {items.length > 0 && (
        <ul>
          {shown.map((it) => (
            <li key={it.key}>
              {it.who ? <Face p={it.who} size={24} /> : <span />}
              <span>{it.text}</span>
              <small>{it.side}</small>
              {it.why && <span className="w-w">{it.why}</span>}
            </li>
          ))}
        </ul>
      )}
      {!all && items.length > TILE && (
        <button
          type="button"
          className="w-btn"
          onClick={() => {
            setAll(true);
          }}
        >
          Afficher {items.length - TILE} de plus
        </button>
      )}
    </div>
  );
}

function EmptyTile({ icon, label }: { icon: PixelIconName; label: string }) {
  return (
    <div className="w-tile">
      <div className="w-tile-h">
        <span className="w-ic">
          <PixelIcon name={icon} size={14} />
        </span>
        <b>0</b>
        <span>{label}</span>
      </div>
    </div>
  );
}

interface Pin {
  key: string;
  at: number;
  color: string;
  icon: PixelIconName;
  label: string;
}

/**
 * The hour ahead: a notch per pass, and above each what it reads or does. Labels too close go up
 * a level. Stems sit in a box as wide as the track, so a stem and its notch land on the same pixel.
 */
function Ruler({ pins, x, children }: { pins: Pin[]; x: (v: number) => string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState<ReadonlySet<string>>(new Set());
  useLayoutEffect(() => {
    const els = [...(box.current?.querySelectorAll<HTMLElement>(".w-pin") ?? [])];
    const placed = els.map((el) => ({ key: el.dataset.key ?? "", l: el.offsetLeft - el.offsetWidth / 2, r: el.offsetLeft + el.offsetWidth / 2 })).sort((a, b) => a.l - b.l);
    const ends = [-Infinity, -Infinity];
    const raised: string[] = [];
    for (const p of placed) {
      const level = p.l > (ends[0] ?? -Infinity) + 6 ? 0 : 1;
      if (level) raised.push(p.key);
      ends[level] = Math.max(ends[level] ?? -Infinity, p.r);
    }
    if (raised.length !== up.size || raised.some((r) => !up.has(r))) setUp(new Set(raised));
  });
  return (
    <div className="w-ruler" aria-label="L'heure qui vient, un trait par tour">
      <div className="w-pins" ref={box}>
        {pins.map((p) => (
          <span key={p.key} data-key={p.key} className={`w-pin${up.has(p.key) ? " up" : ""}`} style={{ left: x(p.at), ...k(p.color) }}>
            <PixelIcon name={p.icon} size={9} />
            {p.label}
          </span>
        ))}
      </div>
      <div className="w-stems" aria-hidden="true">
        {pins.map((p) => (
          <i key={p.key} className={up.has(p.key) ? "up" : undefined} style={{ left: x(p.at), ...k(p.color) }} />
        ))}
      </div>
      {children}
    </div>
  );
}

function Chain({ row }: { row: StepRow }) {
  return (
    <ol className="w-chain">
      {STEPS.map(([step, label]) => {
        const v = row[step];
        return (
          <li key={step} className={`w-st w-${v.state}`}>
            <span className="w-st-h">
              <PixelIcon name={STEP_ICON[step]} size={13} />
              {label}
            </span>
            <em>{v.tag}</em>
            {v.note && <small>{v.note}</small>}
          </li>
        );
      })}
    </ol>
  );
}

/** « Je relis ma journée : 312 messages dans 9 conversations, 64 fragments appris, 3 avis reçus » */
function rereading(kind: "midday" | "evening" | null, reads: NonNullable<WaitingView["pass"]>["reflectionReads"]): string {
  const what = `Je relis ${kind === "midday" ? "ma matinée" : "ma journée"}`;
  if (!reads) return what;
  const feedback = reads.feedback === null ? "" : reads.feedback ? `, ${String(reads.feedback)} avis reçu${reads.feedback > 1 ? "s" : ""}` : ", aucun avis reçu";
  return `${what} : ${pl(reads.messages, "message")} dans ${pl(reads.conversations, "conversation")}, ${pl(reads.facts, "fragment")} appris${feedback}`;
}

/** « 47 s », « 1 min 02 » */
const tookFor = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${String(s)} s` : `${String(Math.floor(s / 60))} min ${String(s % 60).padStart(2, "0")}`;
};

/** Three columns: each tile goes to the shortest one, by its rows, then the empty ones, stacked, too. */
function masonry<T>(tiles: T[], rows: (t: T) => number, empty: T[]): (T | T[])[][] {
  const cols: (T | T[])[][] = [[], [], []];
  const high = [0, 0, 0];
  const put = (item: T | T[], h: number) => {
    const i = high.indexOf(Math.min(...high));
    cols[i]?.push(item);
    high[i] = (high[i] ?? 0) + h;
  };
  for (const t of tiles) put(t, 2 + rows(t));
  if (empty.length) put(empty, empty.length);
  return cols;
}

/** What ARCHIVE-9 has lined up, live: the next pass step by step, what runs now, the messages waiting and when each is read, the rest. */
export function Waiting() {
  const { data, isError, dataUpdatedAt } = useQuery({ queryKey: ["waiting"], queryFn: () => getJson<WaitingView>("/api/waiting"), refetchInterval: 15_000 });
  const now = useClock(data?.now, dataUpdatedAt);
  if (!data) return isError ? <Failed what="En attente" /> : <main className="page wt" aria-busy="true" />;
  const { rules, catchup: c } = data;
  const tick = rules.tickMs;
  const next = data.next ? passAt(new Date(data.next).getTime(), tick, now) : null;
  const paused = data.pause && new Date(data.pause.until).getTime() > now ? data.pause : null;
  const step = data.step as PassStep | null;
  const passStart = step && data.pass ? new Date(data.pass.startedAt).getTime() : null;
  const catching = c?.phase === "analyse" ? c : null;
  const total = data.conversations.reduce((s, x) => s + x.count, 0);
  const plans = next === null ? [] : data.conversations.map((x) => ({ c: x, when: whenOf(x, next, tick, now) }));
  const atNext = plans.filter((x) => x.when === next && !x.c.plan.reading);
  const readyMsgs = atNext.reduce((s, x) => s + x.c.plan.read, 0);
  const reading = data.conversations.filter((x) => x.plan.reading);
  const readingMsgs = reading.reduce((s, x) => s + x.plan.read, 0);
  const endsAt = catching?.endsAt ? new Date(catching.endsAt).getTime() : null;
  const stepSince = data.stepSince ? new Date(data.stepSince).getTime() : now;
  const reflectionAt = data.reflection.at ? new Date(data.reflection.at).getTime() : null;
  const eveningAt = data.reflection.eveningAt ? new Date(data.reflection.eveningAt).getTime() : null;
  const packet = data.analysis?.packet ?? null;
  const reflecting = step === "réflexion";
  const reflectionNow = data.pass?.reflection ?? null;
  const stage = data.pass?.reflectionStage ?? null;
  const settle = String(rules.settleMs / MIN);
  const stepName = step === "réflexion" && reflectionNow ? REFLECTION[reflectionNow].toLowerCase() : (step ?? "");
  const stepNo = step ? STEPS.findIndex(([s]) => s === step) + 1 : 0;

  // The bubble: what I do, in a sentence or two, from the same data.
  let say: ReactNode;
  if (next === null || !data.online) say = "Je suis hors ligne : rien ne bouge avant mon retour, vos messages attendent.";
  else if (paused)
    say =
      paused.reason === "budget" ? (
        <>
          J'ai dépensé mon budget d'analyse des dernières 24 h (<b>{usd(data.budget.spentUsd)}</b> sur {usd(data.budget.capUsd)}). Les tours continuent sans analyse jusqu'à <b>{hm(paused.until)}</b> ; vos {pl(total, "message")} m'attendent.
        </>
      ) : (
        <>
          Mon dernier paquet a raté. Les tours continuent sans analyse jusqu'à <b>{hm(paused.until)}</b> ; les messages restent en attente.
        </>
      );
  else if (passStart !== null && step === "analyse")
    say = (
      <>
        Tour de <b>{hm(passStart)}</b>, étape {stepNo} sur 6 : {packet ? <>je lis <b>{pl(packet.messages, "message")}</b>{packet.of > 1 ? `, paquet ${String(packet.index)} sur ${String(packet.of)}` : ""}</> : readingMsgs ? <>je lis <b>{pl(readingMsgs, "message")}</b></> : "je prépare les paquets"}. Ce qui devient prêt pendant que je lis, je le lis dans la foulée.
      </>
    );
  else if (passStart !== null && reflecting)
    say = (
      <>
        Tour de <b>{hm(passStart)}</b> : j'ai lu ce qui avait plus de {settle} min, je réfléchis à ma journée depuis <b>{mins(now - stepSince)}</b>.{reflectionNow === "evening" && data.tidy.items.length ? ` Ensuite je range ${pl(data.tidy.items.length, "dossier")}.` : ""}
      </>
    );
  else if (passStart !== null && step)
    say = (
      <>
        Tour de <b>{hm(passStart)}</b>, étape {stepNo} sur 6 : je fais {STEP[step] ?? step}.
      </>
    );
  else if (catching)
    say = (
      <>
        Je rattrape <b>{catching.channel === null ? "un salon privé" : `#${catching.channel}`}</b> : {catching.analysed} messages lus sur {catching.total}. Mes tours continuent, mais sans analyse : vos messages prêts passent juste après{endsAt ? <>, vers <b>{hm(endsAt)}</b></> : null}.
      </>
    );
  else if (c?.phase === "archivage")
    say = (
      <>
        J'archive <b>{c.channel === null ? "un salon privé" : `#${c.channel}`}</b> pour le rattraper : {c.stored} messages rangés sur {c.found}.
      </>
    );
  else if (readyMsgs)
    say = (
      <>
        Au tour de <b>{hm(next)}</b>, je lis <b>{pl(readyMsgs, "message")}</b>.{total - readyMsgs > 0 ? ` Les ${String(total - readyMsgs)} autres attendent leur règle, plus bas.` : ""}
      </>
    );
  else if (total)
    say = (
      <>
        Rien à lire au tour de <b>{hm(next)}</b> : j'attends que les conversations se calment.
      </>
    );
  else
    say = (
      <>
        Rien à lire pour l'instant. Prochain tour à <b>{hm(next)}</b>.
      </>
    );

  const yellow = paused !== null || step !== null || catching !== null;
  const tape = next === null ? "PROCHAIN TOUR" : paused ? "ANALYSE EN PAUSE" : passStart !== null ? `TOUR DE ${hm(passStart)}` : endsAt ? "FIN DU RATTRAPAGE" : "PROCHAIN TOUR";
  const lcd = next === null ? "--:--" : paused ? dur(new Date(paused.until).getTime() - now) : passStart !== null ? dur(now - passStart) : endsAt ? dur(endsAt - now) : dur(next - now);
  const caption = next === null ? "hors ligne" : paused ? `reprise à ${hm(paused.until)}, prochain tour ${hm(next)}` : passStart !== null ? `en cours : ${stepName}, puis tour de ${hm(next)}` : endsAt ? `vers ${hm(endsAt)}, au rythme actuel` : `à ${hm(next)}, un tour toutes les ${String(tick / MIN)} min`;

  // The hour ahead, from 5 minutes ago.
  const span = 60 * MIN;
  const from = now - 5 * MIN;
  const x = (v: number) => `${String(((v - from) / span) * 100)}%`;
  const passes: number[] = [];
  if (next !== null) for (let v = next - 2 * tick; v <= from + span; v += tick) if (v >= from) passes.push(v);
  const marks: number[] = [];
  for (let v = Math.ceil(from / (10 * MIN)) * 10 * MIN; v <= from + span; v += 10 * MIN) marks.push(v);
  const byPass = new Map<number, string[]>();
  for (const p of plans) if (!p.c.plan.reading && p.when <= from + span) byPass.set(p.when, [...(byPass.get(p.when) ?? []), p.c.hidden ? "MP" : p.c.where]);
  const pins: Pin[] = [...byPass].map(([v, names]) => ({ key: `r${String(v)}`, at: v, color: v === next ? "var(--green)" : "var(--yellow)", icon: "scroll", label: names.length > 1 ? `${String(names.length)} conversations` : (names[0] ?? "") }));
  const purgeAt = data.purgeAt ? passAt(new Date(data.purgeAt).getTime(), tick, now) : null;
  if (purgeAt !== null && purgeAt <= from + span && !(step === "purge" && purgeAt === passStart)) pins.push({ key: "purge", at: purgeAt, color: "var(--text-soft)", icon: "bin", label: "MÉNAGE" });
  if (passStart !== null && step) pins.push({ key: "now", at: passStart, color: "var(--yellow)", icon: STEP_ICON[step], label: "EN COURS" });

  // What a pass does: the one running, and the next.
  const current = currentRow(data, now);
  const nextSteps = next === null ? null : nextRow(data, next, { messages: readyMsgs, conversations: atNext.length }, endsAt);

  // Running now. The panel stays mounted, with its bar, so the page doesn't move when an analysis starts or ends.
  const doneAt = data.analysisDone ? new Date(data.analysisDone.endedAt).getTime() : null;
  const justDone = data.analysisDone && doneAt !== null && step !== "analyse" && now - doneAt < ANALYSIS_DONE_SHOWN_MS ? data.analysisDone : null;
  const bar = (share: number | null, label: string) => (
    <div className="w-big-bar" role="progressbar" aria-label={label} aria-valuenow={share === null ? undefined : Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}>
      {share !== null && <i style={{ width: `calc(${String(share * 100)}% - 6px)` }} />}
    </div>
  );
  let run: ReactNode = (
    <div className="w-catch idle" style={k("var(--yellow)")}>
      <div className="w-catch-h">
        <span className="w-badge">ANALYSE</span>
        <b>Rien en ce moment</b>
        <small>{next === null ? "hors ligne" : `prochain tour à ${hm(next)}`}</small>
      </div>
      {bar(null, "Analyse")}
    </div>
  );
  if (c) run = <CatchUp c={c} now={now} />;
  else if (justDone)
    run = (
      <div className="w-catch" style={k("var(--green)")}>
        <div className="w-catch-h">
          <span className="w-badge">TERMINÉ</span>
          <b>{justDone.messages > 0 ? `${pl(justDone.messages, "message")} lu${justDone.messages > 1 ? "s" : ""}, ${pl(justDone.facts, "fragment")}` : "Rien de lu"}</b>
          <small>
            fini à {hm(justDone.endedAt)}
            {justDone.failed ? ", un paquet a raté : ses messages repassent plus tard" : ""}
          </small>
          <Link className="w-btn w-go" to="/journal?g=analysis">
            Voir au Journal
          </Link>
        </div>
        {bar(1, "Analyse terminée")}
      </div>
    );
  else if (step === "analyse") {
    // Never full before the bot says so: the last 8 % wait for the answer.
    const share = packet?.expectedMs ? Math.min(0.92, (now - new Date(packet.since).getTime()) / packet.expectedMs) : 0;
    run = (
      <div className="w-catch" style={k("var(--yellow)")}>
        <div className="w-catch-h">
          <span className="w-badge">ANALYSE</span>
          <b>{packet ? `Paquet ${String(packet.index)} sur ${String(packet.of)} : ${pl(packet.messages, "message")}${packet.tokens ? `, ${fr(packet.tokens)} tokens` : ""}` : "Je prépare les paquets"}</b>
          <small>{packet ? packetTime(packet, now) : `depuis ${dur(now - stepSince)}`}</small>
        </div>
        {bar(share, "Paquet en cours")}
        {reading.length > 0 && (
          <ul className="w-reads">
            {reading.map((r) => (
              <li key={r.id}>
                <b>{r.where}</b>
                <span className="w-badge" style={k(RULE[r.plan.kind][1])}>
                  {RULE[r.plan.kind][0]}
                </span>
                <small>
                  {pl(r.plan.read, "message")}
                  {r.plan.read < r.count ? `, ${String(r.count - r.plan.read)} attendent` : ""}
                </small>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  } else if (reflecting)
    run = (
      <div className="w-catch" style={k("var(--purple)")}>
        <div className="w-catch-h">
          <span className="w-badge">{reflectionNow ? REFLECTION[reflectionNow] : "RÉFLEXION"}</span>
          <b>{rereading(reflectionNow, data.pass?.reflectionReads)}</b>
          <small>
            {stage ? `étape ${String(stage.stages.indexOf(stage.stage) + 1)} sur ${String(stage.stages.length)} : ${STAGE[stage.stage]}, ` : ""}depuis {dur(now - stepSince)}
          </small>
        </div>
        {stage && bar(stage.stages.indexOf(stage.stage) / stage.stages.length, "Étapes de la réflexion")}
      </div>
    );
  else if (step === "rangement" && data.pass?.tidy)
    run = (
      <div className="w-catch" style={k("var(--bronze)")}>
        <div className="w-catch-h">
          <span className="w-badge">RANGEMENT</span>
          <b>Je range le dossier de {data.pass.tidy.name}</b>
          <small>
            dossier {data.pass.tidy.index} sur {data.pass.tidy.of}, depuis {dur(now - stepSince)}
          </small>
        </div>
        {bar((data.pass.tidy.index - 1) / data.pass.tidy.of, "Dossiers rangés")}
      </div>
    );
  else if (step)
    run = (
      <div className="w-catch" style={k("var(--blue)")}>
        <div className="w-catch-h">
          <span className="w-badge">TÂCHE</span>
          <b>Je fais {STEP[step] ?? step}</b>
          <small>depuis {dur(now - stepSince)}</small>
        </div>
      </div>
    );

  // Other appointments: what comes next, counted down; what is done is in the Journal.
  const s = (n: number) => (n > 1 ? "s" : "");
  const queueText = `${pl(data.tidy.items.length, "dossier")}${data.tidy.items.length ? ` (${[data.tidy.changed ? `${String(data.tidy.changed)} modifié${s(data.tidy.changed)}` : "", data.tidy.older ? `${String(data.tidy.older)} plus ancien${s(data.tidy.older)}` : ""].filter(Boolean).join(" + ")})` : ""}`;
  const tidying = step === "rangement";
  const refreshing = step === "résumés" || step === "vecteurs";
  const reflectionKind = reflecting ? reflectionNow : data.reflection.kind;
  const reflectionText = reflectionAt === null ? "pas prévue" : hm(reflectionAt) === `${String(data.reflection.hour).padStart(2, "0")}:00` ? hm(reflectionAt) : `${hm(reflectionAt)}, mon premier tour après ${String(data.reflection.hour)} h`;
  const vectorsText = data.vectors === null ? "pas de recherche par le sens" : data.vectors ? `${String(data.vectors)} nouveaux fragments à indexer pour les retrouver par le sens, ${String(rules.embedBatch)} par tour` : "tout est indexé";
  const jobs: [string, string, string, boolean, [string, string][]][] = [
    ["var(--purple)", reflectionKind === "midday" ? REFLECTION.midday : REFLECTION.evening, reflecting ? "EN COURS" : reflectionAt === null ? "--:--" : inTime(reflectionAt - now), reflecting, [["À", reflecting ? `commencée à ${hm(stepSince)}` : reflectionText], ["Avant", `je lis d'abord tout ce qui a plus de ${settle} min`]]],
    // No number of its own: it starts when the evening reflection ends, whenever that is.
    ["var(--bronze)", "RANGEMENT", tidying ? "EN COURS" : "APRÈS LA RÉFLEXION", tidying, [["À", reflecting && reflectionNow === "evening" ? "dès la fin de cette réflexion" : eveningAt === null ? "juste après la réflexion du soir" : `juste après la réflexion du soir de ${hm(eveningAt)}`], ["Rangera", queueText]]],
    ["var(--blue)", "DOSSIERS À JOUR", refreshing ? "EN COURS" : next === null ? "--:--" : inTime(next - now), refreshing, [["À", next === null ? "à chaque tour" : `à chaque tour, ${hm(next)}`], ["Rapports", data.redo.length ? `${pl(data.redo.length, "dossier")} corrigé${s(data.redo.length)} : je relis ${data.redo.length > 1 ? "leur" : "son"} rapport` : "tous à jour"], ["Recherche", vectorsText]]],
  ];

  // Other queues
  const nextText = next === null ? "" : hm(next);
  const fixes = (r: { corrected: number; removed: number }) => [r.corrected ? `${pl(r.corrected, "fragment")} corrigé${s(r.corrected)}` : "", r.removed ? `${pl(r.removed, "fragment")} retiré${s(r.removed)}` : ""].filter(Boolean).join(", ");
  const tiles: { icon: PixelIconName; color: string; label: string; items: TileItem[]; count?: number }[] = [
    {
      icon: "broom",
      color: "var(--bronze)",
      label: "DOSSIERS À RANGER CE SOIR",
      items: data.tidy.items.map((t) => ({ key: t.memberId, who: t, text: `${t.name}, ${pl(t.facts, "fragment")}`, side: eveningAt === null ? "" : hm(eveningAt), why: t.changed ? "a changé depuis le dernier rangement" : t.tidiedAt ? `pas relu depuis le ${day(t.tidiedAt)}` : "jamais relu" })),
    },
    { icon: "page", color: "var(--blue)", label: "RAPPORTS À RELIRE", items: data.redo.map((r) => ({ key: r.memberId, who: r, text: r.name, side: nextText, why: fixes(r) })) },
    ...(data.vectors === null ? [] : [{ icon: "find" as const, color: "var(--blue)", label: "FRAGMENTS À INDEXER", items: [], count: data.vectors }]),
    { icon: "site", color: "var(--purple)", label: "TÂCHES DU SITE", items: data.requests.map((r) => ({ key: r.id, who: r.by, text: r.label, side: r.status === "running" ? "en cours" : `en file depuis ${hm(r.at)}` })) },
    { icon: "voice", color: "var(--green)", label: "ACCUEILS VOCAUX", items: (data.voice?.waiting ?? []).map((w) => ({ key: w.memberId, who: w, text: w.name, side: `arrivé à ${hm(w.since)}`, why: data.voice?.channel })) },
    { icon: "pause", color: "var(--yellow)", label: "MODÈLES EN PAUSE", items: data.cooling.filter((m) => new Date(m.until).getTime() > now).map((m) => ({ key: m.id, who: null, text: m.id, side: `jusqu'à ${hm(m.until)}`, why: m.reason })) },
  ];
  const full = tiles.filter((t) => (t.count ?? t.items.length) > 0);
  const empty = tiles.filter((t) => (t.count ?? t.items.length) === 0);
  const columns = masonry(full, (t) => Math.min(t.items.length, TILE) + (t.items.length > TILE ? 1 : 0), empty);

  const rulesCards: [PixelIconName, string, string][] = [
    ["clock", `${String(tick / MIN)} MIN`, `Un tour toutes les ${String(tick / MIN)} minutes, ses six étapes dans l'ordre.`],
    ["moon", `${String(rules.finishedAfterMs / MIN)} MIN`, `Personne n'écrit pendant ${String(rules.finishedAfterMs / MIN)} min : je lis la conversation.`],
    ["hourglass", `${String(rules.maxWaitMs / (60 * MIN))} H`, `Un message attend depuis ${String(rules.maxWaitMs / (60 * MIN))} h : je lis ce qui a plus de ${settle} min.`],
    ["stack", `${fr(rules.fullTokens / 1000)} K TOKENS`, "Elle remplit un paquet : je la lis sans attendre la fin."],
  ];

  return (
    <main className="page wt">
      <div className="w-head">
        <h1>En attente</h1>
        {data.online ? (
          <span className="w-live">
            EN DIRECT <small>{hms(now)}</small>
          </span>
        ) : (
          <span className="w-live off">HORS LIGNE</span>
        )}
      </div>

      <section className="w-desk" aria-label="Le prochain tour">
        <Sprite cell={6} asleep={!data.online} />
        <p className="w-bubble">{say}</p>
        <div className="w-clock" style={k(yellow ? "var(--yellow)" : "var(--green)")}>
          <span className="w-tape">{tape}</span>
          <b className={`w-lcd${passStart !== null ? " run" : ""}`}>{lcd}</b>
          <small>{caption}</small>
          <span className="w-budget">
            <span>
              budget {usd(data.budget.spentUsd)} sur {usd(data.budget.capUsd)} en 24 h
            </span>
            <span className="w-mini" style={k(data.budget.spentUsd >= data.budget.capUsd ? "var(--yellow)" : "var(--green)")}>
              <i style={{ width: `calc(${String(Math.min(1, data.budget.spentUsd / Math.max(data.budget.capUsd, 1e-9)) * 100)}% - 2px)` }} />
            </span>
          </span>
        </div>
        <Ruler pins={pins} x={x}>
          <div className="w-track">
            {paused && <i className="w-paused" style={{ width: `calc(${x(new Date(paused.until).getTime())} - 2px)` }} />}
            {passes.map((v) => (
              <i key={v} className={`w-pass${v === next && !paused ? " next" : ""}`} style={{ left: x(v) }} />
            ))}
            {passStart !== null && <i className="w-pass busy" style={{ left: x(passStart) }} />}
            <i className="w-now" style={{ left: x(now) }} />
          </div>
          <div className="w-hours">
            {marks.map((v) => (
              <span key={v} style={{ left: x(v) }}>
                {hm(v)}
              </span>
            ))}
          </div>
        </Ruler>
        {next !== null && nextSteps && (
          <div className="w-tour" aria-label="Ce que fait un tour">
            {current && passStart !== null && (
              <div className="w-tour-row">
                <div className="w-tour-l cur">
                  <b>CE TOUR</b>
                  <span>
                    depuis {hm(passStart)}, {dur(now - passStart)}
                  </span>
                </div>
                <Chain row={current} />
              </div>
            )}
            <div className="w-tour-row">
              <div className="w-tour-l">
                <b>PROCHAIN TOUR</b>
                <span>
                  {hm(next)}, dans {dur(next - now)}
                </span>
                {passStart !== null && <span>sauté si celui de {hm(passStart)} tourne encore</span>}
              </div>
              <Chain row={nextSteps} />
            </div>
            {passStart === null && data.lastPass && (
              <p className="w-tour-last">
                Dernier tour à {hm(data.lastPass.at)}, {tookFor(data.lastPass.ms)}. <Link to="/journal">Voir dans le Journal</Link>
              </p>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="h-run">
        <div className="w-sec-h">
          <h2 id="h-run">En cours</h2>
        </div>
        {run}
      </section>

      <section aria-labelledby="h-msg">
        <div className="w-sec-h">
          <h2 id="h-msg">Messages à analyser</h2>
          <small>
            {pl(total, "message")}
            {data.more ? " et plus" : ""}
            {c ? ", sans le rattrapage" : ""}
          </small>
        </div>
        <div className="w-convs">{next !== null && data.conversations.length ? data.conversations.map((conv) => <Conversation key={conv.id} c={conv} view={data} now={now} next={next} />) : <p className="w-calm">Rien à analyser.</p>}</div>
      </section>

      <section aria-labelledby="h-jobs">
        <div className="w-sec-h">
          <h2 id="h-jobs">Mes autres rendez-vous</h2>
        </div>
        <div className="w-next">
          {jobs.map(([color, label, value, on, rows]) => (
            <article key={label} className="w-job" style={k(color)}>
              <span className="w-tape">{label}</span>
              <b className={`w-lcd small${on ? " run" : ""}${/\d/.test(value) ? "" : " word"}`}>{value}</b>
              <dl>
                {rows.map(([a, b]) => (
                  <div key={a} style={{ display: "contents" }}>
                    <dt>{a}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="h-other">
        <div className="w-sec-h">
          <h2 id="h-other">Le reste</h2>
        </div>
        <div className="w-tiles">
          {columns.map((col, i) => (
            <div key={i} className="w-tcol">
              {col.map((t) =>
                Array.isArray(t) ? (
                  <div key="empty" className="w-empties">
                    {t.map((e) => (
                      <EmptyTile key={e.label} icon={e.icon} label={e.label} />
                    ))}
                  </div>
                ) : (
                  <Tile key={t.label} {...t} />
                ),
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="h-rules">
        <div className="w-sec-h">
          <h2 id="h-rules">Quand je lis vos messages</h2>
        </div>
        <div className="w-rules">
          {rulesCards.map(([icon, v, p]) => (
            <article key={v + p} className="w-card">
              <span className="w-v">
                <PixelIcon name={icon} size={28} />
                {v}
              </span>
              <p>{p}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
