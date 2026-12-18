import "../waiting.css";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { getJson } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Failed } from "../components/PageError.tsx";
import { PixelIcon, type PixelIconName } from "../components/PixelIcon.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { TIME_ZONE, usd, versionText } from "../format.ts";
import type { WaitingCatchUp, WaitingConversation, WaitingPacket, WaitingPerson, WaitingView } from "../waiting-types.ts";

const MIN = 60_000;
/** Messages shown per conversation before « Afficher N plus anciens ». */
const SHOW = 5;
/** Items shown per tile before « Afficher N de plus ». */
const TILE = 4;
const hm = (t: string | number) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const hms = (t: number) => new Date(t).toLocaleTimeString("fr-FR", { timeZone: TIME_ZONE });
const dayKey = (t: string | number) => new Date(t).toLocaleDateString("fr-CA", { timeZone: TIME_ZONE });
const day = (t: string) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: TIME_ZONE });
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${String(h)} h ${String(m).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const mins = (ms: number) => {
  const m = Math.max(0, Math.round(ms / MIN));
  return m >= 60 ? `${String(Math.floor(m / 60))} h ${String(m % 60).padStart(2, "0")}` : `${String(m)} min`;
};
const pl = (n: number, w: string) => `${String(n)} ${w}${n > 1 ? "s" : ""}`;
/** A countdown that can't pass for a time of day: « DANS 21:49:58 », « DANS 03:07 ». */
const inTime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `DANS ${String(h)}:${mm}:${ss}` : `DANS ${mm}:${ss}`;
};
const k = (color: string) => ({ "--k": color }) as CSSProperties;
const STEP: Record<string, string> = { purge: "le ménage", vecteurs: "l'index de recherche", résumés: "les rapports", réflexion: "ma réflexion", rangement: "le rangement des dossiers" };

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

function Conversation({ c, view, now, next }: { c: WaitingConversation; view: WaitingView; now: number; next: number }) {
  const [all, setAll] = useState(false);
  const { rules, busy } = view;
  const p = c.plan;
  const when = whenOf(c, next, rules.tickMs, now);
  const first = new Date(c.firstAt).getTime();
  const longAt = first + rules.maxWaitMs;
  const settle = String(rules.settleMs / MIN);
  const chip: [string, string] =
    p.kind === "done" ? ["FINIE", "var(--green)"] : p.kind === "busy" ? ["BEAUCOUP DE MESSAGES", "var(--bronze)"] : p.kind === "long" && longAt <= now ? ["PLUS D'UNE HEURE", "var(--bronze)"] : ["EN COURS", "var(--yellow)"];
  let why: ReactNode;
  if (p.kind === "done") why = `Finie : personne n'a écrit depuis ${String(rules.finishedAfterMs / MIN)} minutes. Je la lis en entier.`;
  else if (p.kind === "open")
    why = (
      <>
        Si personne n'écrit d'ici là, finie à <strong>{hm(p.quietAt ?? when)}</strong>. Un nouveau message repousse ce moment.
      </>
    );
  else if (p.kind === "long" && longAt > now) why = `Commencée à ${hm(first)} : au plus tard à ${hm(longAt)}, je lis ce qui a plus de ${settle} minutes.`;
  else if (p.kind === "long")
    why = (
      <>
        Commencée il y a {mins(now - first)}, elle ne s'arrête pas : je lis les <strong>{p.read}</strong> messages de plus de {settle} minutes{c.count - p.read > 1 ? `, les ${String(c.count - p.read)} derniers attendent` : c.count - p.read === 1 ? ", le dernier attend" : ""}.
      </>
    );
  else if (p.kind === "busy")
    why = (
      <>
        {busy?.name ?? "Quelqu'un"} a {busy?.count ?? rules.memberThreshold} messages en attente : je lis les <strong>{p.read}</strong> de plus de {settle} minutes sans attendre la fin.
      </>
    );
  else
    why = (
      <>
        Ma réflexion de {hm(when)} lit d'abord tout ce qui a plus de {settle} minutes : j'y lis les <strong>{p.read}</strong> premiers.
      </>
    );
  const silent = Math.min(rules.finishedAfterMs / MIN, Math.max(0, Math.floor((now - new Date(c.lastAt).getTime()) / MIN)));
  const label = p.reading
    ? ["DANS CE TOUR, EN LECTURE", true]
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
        <div className="w-why">
          <span>{why}</span>
          {p.kind === "open" && (
            <span className="w-silence">
              silence {silent} / {rules.finishedAfterMs / MIN} min
              <span className="w-seg" aria-hidden="true">
                {Array.from({ length: rules.finishedAfterMs / MIN }, (_, i) => (
                  <i key={i} className={i < silent ? "f" : undefined} />
                ))}
              </span>
            </span>
          )}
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
          #{c.channel} : {c.total} messages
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

/** What ARCHIVE-9 has lined up, live: the next pass, what runs now, the messages waiting and when each is read, the rest. */
export function Waiting() {
  const { data, isError, dataUpdatedAt } = useQuery({ queryKey: ["waiting"], queryFn: () => getJson<WaitingView>("/api/waiting"), refetchInterval: 15_000 });
  const now = useClock(data?.now, dataUpdatedAt);
  if (!data) return isError ? <Failed what="En attente" /> : <main className="page wt" aria-busy="true" />;
  const { rules, catchup: c } = data;
  const tick = rules.tickMs;
  const next = data.next ? passAt(new Date(data.next).getTime(), tick, now) : null;
  const paused = data.pause && new Date(data.pause.until).getTime() > now ? data.pause : null;
  const running = data.step === "analyse";
  const catching = c?.phase === "analyse" ? c : null;
  const total = data.conversations.reduce((s, x) => s + x.count, 0);
  const plans = next === null ? [] : data.conversations.map((x) => ({ c: x, when: whenOf(x, next, tick, now) }));
  const readyMsgs = plans.filter((x) => x.when === next).reduce((s, x) => s + x.c.plan.read, 0);
  const readingMsgs = plans.filter((x) => x.c.plan.reading).reduce((s, x) => s + x.c.plan.read, 0);
  const endsAt = catching?.endsAt ? new Date(catching.endsAt).getTime() : null;
  const stepSince = data.stepSince ? new Date(data.stepSince).getTime() : now;
  const evening = data.reflection.at ? new Date(data.reflection.at).getTime() : null;

  // The bubble: what I do, in a sentence or two, from the same data.
  let say: ReactNode;
  if (next === null || !data.online) say = "Je suis hors ligne : rien ne bouge avant mon retour, vos messages attendent.";
  else if (paused)
    say =
      paused.reason === "budget" ? (
        <>
          J'ai dépensé mon budget d'analyse des dernières 24 h (<b>{usd(data.budget.spentUsd)}</b> sur {usd(data.budget.capUsd)}). Je reprends à <b>{hm(paused.until)}</b> ; vos {pl(total, "message")} m'attendent, rien n'est perdu.
        </>
      ) : (
        <>
          Mon dernier paquet a raté. Les messages restent en attente, nouvel essai à <b>{hm(paused.until)}</b>.
        </>
      );
  else if (running)
    say = (
      <>
        Je lis en ce moment, depuis <b>{mins(now - stepSince)}</b>. Ce qui devient prêt pendant que je lis, je le lis dans la foulée ; sinon, prochain tour à <b>{hm(next)}</b>.
      </>
    );
  else if (catching)
    say = (
      <>
        Je rattrape <b>#{catching.channel}</b> : {catching.analysed} messages lus sur {catching.total}. Je lis les plus anciens d'abord : vos messages prêts passent juste après{endsAt ? <>, vers <b>{hm(endsAt)}</b></> : null}.
      </>
    );
  else if (c?.phase === "archivage")
    say = (
      <>
        J'archive <b>#{c.channel}</b> pour le rattraper : {c.stored} messages rangés sur {c.found}.
      </>
    );
  else if (readyMsgs)
    say = (
      <>
        Au tour de <b>{hm(next)}</b>, je lis <b>{pl(readyMsgs, "message")}</b>. {total - readyMsgs > 0 ? `Les ${String(total - readyMsgs)} autres attendent que leur conversation se calme.` : ""}
      </>
    );
  else if (total)
    say = (
      <>
        Rien de prêt pour le tour de <b>{hm(next)}</b> : j'attends que les conversations se calment.
      </>
    );
  else
    say = (
      <>
        Rien à lire pour l'instant. Prochain tour à <b>{hm(next)}</b>.
      </>
    );

  const yellow = paused !== null || running || catching !== null;
  const tape = paused ? "EN PAUSE" : running ? "JE LIS" : endsAt ? "FIN DU RATTRAPAGE" : "PROCHAIN TOUR";
  const lcd = next === null ? "--:--" : paused ? dur(new Date(paused.until).getTime() - now) : running ? dur(now - stepSince) : endsAt ? dur(endsAt - now) : dur(next - now);
  const caption = next === null ? "hors ligne" : endsAt ? `vers ${hm(endsAt)}, estimé au rythme actuel` : paused ? `reprise à ${hm(paused.until)}` : running ? `depuis ${hm(stepSince)}, puis tour de ${hm(next)}` : `à ${hm(next)}, un tour toutes les ${String(tick / MIN)} min`;

  // The hour ahead, from 5 minutes ago.
  const span = 60 * MIN;
  const from = now - 5 * MIN;
  const x = (v: number) => `${String(((v - from) / span) * 100)}%`;
  const passes: number[] = [];
  if (next !== null) for (let v = next - 2 * tick; v <= from + span; v += tick) if (v >= from) passes.push(v);
  const marks: number[] = [];
  for (let v = Math.ceil(from / (10 * MIN)) * 10 * MIN; v <= from + span; v += 10 * MIN) marks.push(v);
  const byPass = new Map<number, string[]>();
  for (const p of plans) if (p.when <= from + span) byPass.set(p.when, [...(byPass.get(p.when) ?? []), p.c.hidden ? "MP" : p.c.where]);

  // Running now
  let run: ReactNode = <p className="w-calm">Rien en ce moment.</p>;
  if (c) run = <CatchUp c={c} now={now} />;
  else if (running) {
    const packet = data.analysis?.packet ?? null;
    run = (
      <div className="w-catch" style={k("var(--yellow)")}>
        <div className="w-catch-h">
          <span className="w-badge">ANALYSE</span>
          <b>
            {readingMsgs ? `Je lis ${pl(readingMsgs, "message")}` : "Je lis les messages prêts"}
            {packet ? `, en ${pl(packet.of, "paquet")}` : ""}
          </b>
          <small>
            depuis {hm(stepSince)}
            {data.analysis?.read ? `, ${String(data.analysis.read)} lus` : ""}
            {packet ? `, ${packet.of > 1 ? `paquet ${String(packet.index)} sur ${String(packet.of)}` : "ce paquet"} ${packetTime(packet, now)}` : ""}
          </small>
        </div>
      </div>
    );
  } else if (data.step)
    run = (
      <div className="w-catch" style={k("var(--blue)")}>
        <div className="w-catch-h">
          <span className="w-badge">TÂCHE</span>
          <b>Je fais {STEP[data.step] ?? data.step}</b>
          <small>depuis {hm(stepSince)}</small>
        </div>
      </div>
    );

  // Other appointments
  const eveningAt = evening === null ? "pas prévue" : hm(evening) === `${String(data.reflection.hour).padStart(2, "0")}:00` ? hm(evening) : `${hm(evening)}, mon premier tour après ${String(data.reflection.hour)} h`;
  const md = data.reflection.midday;
  const middayText = md ? `faite ${dayKey(md.at) === dayKey(now) ? "" : `le ${day(md.at)} `}à ${hm(md.at)}, ma version ${md.previous !== null ? `${versionText(md.previous)} → ` : ""}${versionText(md.label)}` : "pas encore";
  const lastTidy = data.tidy.last;
  const yesterday = dayKey(now - 24 * 60 * MIN);
  const s = (n: number) => (n > 1 ? "s" : "");
  const queueText = `${pl(data.tidy.items.length, "dossier")}${data.tidy.items.length ? ` (${[data.tidy.changed ? `${String(data.tidy.changed)} modifié${s(data.tidy.changed)}` : "", data.tidy.older ? `${String(data.tidy.older)} plus ancien${s(data.tidy.older)}` : ""].filter(Boolean).join(" + ")})` : ""}`;
  let tidyText = "pas encore";
  let tidyDone = "";
  if (lastTidy) {
    const when = `${dayKey(lastTidy.at) === dayKey(now) ? "aujourd'hui" : dayKey(lastTidy.at) === yesterday ? "hier" : `le ${day(lastTidy.at)}`} à ${hm(lastTidy.at)}`;
    const left = lastTidy.of === null ? 0 : lastTidy.of - lastTidy.dossiers;
    tidyText =
      lastTidy.of !== null && left > 0
        ? `${when}, ${String(lastTidy.dossiers)} sur ${String(lastTidy.of)} rangés${lastTidy.budgetReached ? " (budget atteint)" : ""} : ${left > 1 ? `les ${String(left)} autres` : "le dernier"} au prochain rangement`
        : `${when}, ${pl(lastTidy.dossiers, "dossier")} rangé${s(lastTidy.dossiers)}`;
    tidyDone =
      [
        lastTidy.removed ? `${pl(lastTidy.removed, "fragment")} en moins` : "",
        lastTidy.moved ? `${String(lastTidy.moved)} changé${s(lastTidy.moved)} de tiroir` : "",
        lastTidy.rewritten ? `${String(lastTidy.rewritten)} réécrit${s(lastTidy.rewritten)}` : "",
        lastTidy.drawers ? `${pl(lastTidy.drawers, "tiroir")} créé${s(lastTidy.drawers)}` : "",
        lastTidy.waiting ? `${String(lastTidy.waiting)} en attente d'un admin` : "",
      ]
        .filter(Boolean)
        .join(", ") || "rien à changer";
  }
  const reflecting = data.step === "réflexion";
  const tidying = data.step === "rangement";
  const refreshing = data.step === "résumés" || data.step === "vecteurs";
  const vectorsText = data.vectors === null ? "pas de recherche par le sens" : data.vectors ? `${String(data.vectors)} nouveaux fragments à indexer pour les retrouver par le sens, ${String(rules.embedBatch)} par tour` : "tout est indexé";
  const jobs: [string, string, string, boolean, [string, string][]][] = [
    ["var(--purple)", "RÉFLEXION DU SOIR", reflecting ? "EN COURS" : evening === null ? "--:--" : inTime(evening - now), reflecting, [["À", eveningAt], ["Avant", "je lis d'abord les conversations finies"], ["Midi", middayText]]],
    // No number of its own: it starts when the reflection ends, whenever that is.
    ["var(--bronze)", "RANGEMENT", tidying ? "EN COURS" : "APRÈS LA RÉFLEXION", tidying, [["À", evening === null ? "juste après la réflexion du soir" : `juste après la réflexion de ${hm(evening)}`], ["Rangera", queueText], ["Dernier", tidyText], ...(lastTidy ? [["Bilan", tidyDone] as [string, string]] : [])]],
    ["var(--blue)", "DOSSIERS À JOUR", refreshing ? "EN COURS" : next === null ? "--:--" : inTime(next - now), refreshing, [["À", next === null ? "à chaque tour" : `à chaque tour, ${hm(next)}`], ["Rapports", data.redo.length ? `${pl(data.redo.length, "dossier")} corrigé${data.redo.length > 1 ? "s" : ""} : je réécris leur rapport` : "tous à jour"], ["Recherche", vectorsText]]],
  ];

  // Other queues
  const nextText = next === null ? "" : hm(next);
  const fixes = (r: { corrected: number; removed: number }) => [r.corrected ? `${pl(r.corrected, "fragment")} corrigé${r.corrected > 1 ? "s" : ""}` : "", r.removed ? `${pl(r.removed, "fragment")} retiré${r.removed > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  const tiles: { icon: PixelIconName; color: string; label: string; items: TileItem[]; count?: number }[] = [
    {
      icon: "broom",
      color: "var(--bronze)",
      label: "DOSSIERS À RANGER CE SOIR",
      items: data.tidy.items.map((t) => ({ key: t.memberId, who: t, text: `${t.name}, ${pl(t.facts, "fragment")}`, side: evening === null ? "" : hm(evening), why: t.changed ? "a changé depuis le dernier rangement" : t.tidiedAt ? `pas relu depuis le ${day(t.tidiedAt)}` : "jamais relu" })),
    },
    { icon: "page", color: "var(--blue)", label: "RAPPORTS À RÉÉCRIRE", items: data.redo.map((r) => ({ key: r.memberId, who: r, text: r.name, side: nextText, why: fixes(r) })) },
    ...(data.vectors === null ? [] : [{ icon: "find" as const, color: "var(--blue)", label: "FRAGMENTS À INDEXER", items: [], count: data.vectors }]),
    { icon: "site", color: "var(--purple)", label: "TÂCHES DU SITE", items: data.requests.map((r) => ({ key: r.id, who: r.by, text: r.label, side: r.status === "running" ? "en cours" : `en file depuis ${hm(r.at)}` })) },
    { icon: "voice", color: "var(--green)", label: "ACCUEILS VOCAUX", items: (data.voice?.waiting ?? []).map((w) => ({ key: w.memberId, who: w, text: w.name, side: `arrivé à ${hm(w.since)}`, why: data.voice?.channel })) },
    { icon: "pause", color: "var(--yellow)", label: "MODÈLES EN PAUSE", items: data.cooling.filter((m) => new Date(m.until).getTime() > now).map((m) => ({ key: m.id, who: null, text: m.id, side: `jusqu'à ${hm(m.until)}`, why: m.reason })) },
  ];
  const full = tiles.filter((t) => (t.count ?? t.items.length) > 0);
  const empty = tiles.filter((t) => (t.count ?? t.items.length) === 0);

  const rulesCards: [PixelIconName, string, string][] = [
    ["clock", `${String(tick / MIN)} MIN`, `Je passe toutes les ${String(tick / MIN)} minutes.`],
    ["moon", `${String(rules.finishedAfterMs / MIN)} MIN`, `Personne n'écrit pendant ${String(rules.finishedAfterMs / MIN)} min : je lis la conversation.`],
    ["hourglass", `${String(rules.maxWaitMs / (60 * MIN))} H`, "Elle dure plus d'une heure : je lis le début sans attendre."],
    ["people", `${String(rules.memberThreshold)} MSG`, `${String(rules.memberThreshold)} messages d'une même personne : je lis sans attendre.`],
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
          <b className={`w-lcd${running ? " run" : ""}`}>{lcd}</b>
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
        <div className="w-ruler" aria-label="L'heure qui vient, un trait par tour">
          <div className="w-pins">
            {[...byPass].map(([v, names]) => (
              <span key={v} className="w-pin" style={{ left: x(v), ...k(v === next ? "var(--green)" : "var(--yellow)") }}>
                {names.length > 1 ? `${String(names.length)} conversations` : names[0]}
              </span>
            ))}
          </div>
          <div className="w-track">
            {paused && <i className="w-paused" style={{ width: `calc(${x(new Date(paused.until).getTime())} - 2px)` }} />}
            {passes.map((v) => (
              <i key={v} className={`w-pass${v === next && !paused ? (running ? " busy" : " next") : ""}`} style={{ left: x(v) }} />
            ))}
            <i className="w-now" style={{ left: x(now) }} />
          </div>
          <div className="w-hours">
            {marks.map((v) => (
              <span key={v} style={{ left: x(v) }}>
                {hm(v)}
              </span>
            ))}
          </div>
        </div>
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
              <b className={`w-lcd small${on ? " run" : ""}${value.length > 10 && !/\d/.test(value) ? " word" : ""}`}>{value}</b>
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
          {full.map((t) => (
            <Tile key={t.label} {...t} />
          ))}
          {empty.length > 0 && (
            <div className="w-empties">
              {empty.map((t) => (
                <EmptyTile key={t.label} icon={t.icon} label={t.label} />
              ))}
            </div>
          )}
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
