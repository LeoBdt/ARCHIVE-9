import "../journal.css";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { getJson } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { PixelIcon, type PixelIconName } from "../components/PixelIcon.tsx";
import { UnitFace } from "../components/UnitFace.tsx";
import { SourceSheet } from "../components/Source.tsx";
import { ms, TIME_ZONE, tokens } from "../format.ts";
import type { JournalAffair, JournalDay, JournalKind, JournalRow, JournalSection, JournalStep } from "../journal-types.ts";

/** How each cost is known, under it in the calls table. */
/** Who served the row's model call, under its source. */
const VIA: Record<"pass" | "openrouter" | "fallback", string> = { pass: "TOKEN PASS", openrouter: "OPENROUTER", fallback: "OPENROUTER · SECOURS" };

const COST_SOURCE: Record<string, string> = { exact: "exact", reported: "annoncé", estimated: "estimé", free: "gratuit", "token-pass": "Token Pass", unknown: "inconnu" };

const K: Record<JournalKind, { l: string; c: string; g: string; err?: boolean }> = {
  reply: { l: "RÉPONSE", c: "var(--red)", g: "reply" },
  triage: { l: "TRI", c: "#8d8d98", g: "triage" },
  voice: { l: "VOCAL", c: "var(--yellow)", g: "voice" },
  analysis: { l: "ANALYSE", c: "var(--green)", g: "analysis" },
  summary: { l: "RÉSUMÉ", c: "var(--green)", g: "analysis" },
  vision: { l: "FICHIER", c: "var(--green)", g: "analysis" },
  reflection: { l: "RÉFLEXION", c: "var(--purple)", g: "reflection" },
  inquiry: { l: "ENQUÊTE", c: "var(--purple)", g: "reflection" },
  status: { l: "STATUT", c: "var(--purple)", g: "reflection" },
  code: { l: "CODE", c: "var(--bronze)", g: "code" },
  search: { l: "RECHERCHE", c: "var(--blue)", g: "web" },
  page: { l: "PAGE LUE", c: "var(--blue)", g: "web" },
  setting: { l: "RÉGLAGE", c: "var(--text)", g: "setting" },
  access: { l: "ACCÈS", c: "var(--text)", g: "setting" },
  system: { l: "SYSTÈME", c: "#b9b9c3", g: "system" },
  fragment: { l: "FRAGMENT", c: "#5ad1c9", g: "fragment" },
  order: { l: "ORDRE", c: "#e9a26b", g: "team" },
  meeting: { l: "RÉUNION", c: "#e9a26b", g: "team" },
  method: { l: "MÉTHODE", c: "#e9a26b", g: "team" },
  error: { l: "ERREUR", c: "var(--red)", g: "error", err: true },
};
const G: [string, string][] = [
  ["all", "Tout"],
  ["reply", "Réponses"],
  ["triage", "Tri"],
  ["analysis", "Analyse"],
  ["fragment", "Fragments"],
  ["reflection", "Réflexions"],
  ["code", "Code"],
  ["web", "Web"],
  ["voice", "Vocal"],
  ["team", "Équipe"],
  ["setting", "Réglages"],
  ["system", "Système"],
  ["error", "Erreurs"],
];
const GC: Record<string, string> = {
  reply: "var(--red)",
  triage: "#8d8d98",
  analysis: "var(--green)",
  fragment: "#5ad1c9",
  reflection: "var(--purple)",
  code: "var(--bronze)",
  web: "var(--blue)",
  voice: "var(--yellow)",
  team: "#e9a26b",
  setting: "var(--text)",
  system: "#b9b9c3",
  error: "var(--red)",
};
const KIND_ICON: Record<JournalKind, PixelIconName> = {
  reply: "send",
  triage: "funnel",
  voice: "voice",
  analysis: "card",
  summary: "page",
  vision: "image",
  reflection: "bulb",
  inquiry: "db",
  status: "chat",
  code: "code",
  search: "globe",
  page: "page",
  setting: "gear",
  access: "key",
  system: "power",
  fragment: "frag",
  order: "arrow",
  meeting: "people",
  method: "wrench",
  error: "warn",
};
const HEAD_ICON: [RegExp, PixelIconName][] = [
  [/APRÈS|AVANT|RESTE|FRAGMENT/, "frag"],
  [/RELU/, "find"],
  [/RETOURS/, "chat"],
  [/RAISON|TIRE|CARNET|POURQUOI|BREF|BLAGUE|RAISONNEMENT|TÊTE|PENSÉ|ANGLE/, "bulb"],
  [/REQUÊTE|DEMANDE/, "db"],
  [/CODE|DÉBUT|LU DANS|REÇU|RENVOYÉ|RÉSULTAT|RÉPONDU/, "code"],
  [/GARDÉ|ÉCARTÉ|TIROIR/, "card"],
  [/ERREUR|CONTEXTE/, "warn"],
  [/ADRESSE|REFUS/, "globe"],
  [/OUTILS/, "gear"],
  [/SUITE|DÉMARRAGE/, "power"],
  [/CHANGÉ|FAIT/, "list"],
];
const FACT_ICON: Record<string, PixelIconName> = {
  Tiroir: "drawer",
  Fiabilité: "bars",
  Raison: "bulb",
  Durée: "hourglass",
  Coût: "coin",
  Modèle: "chip",
  Étapes: "list",
  Par: "person",
  "Demandé par": "person",
  "Décidé par": "people",
  "Appelée par": "person",
  "Ont parlé": "people",
  Où: "pin",
  "Du début à la fin": "hourglass",
  "Ce que ça touche": "wrench",
  Pour: "person",
  Depuis: "screen",
  Avant: "clock",
  Version: "tag",
  Statut: "list",
};
const SHORT = 7;
const PAGE = 10;

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
const usd = (n: number) => (!n ? "" : `${(n < 0.001 ? n.toFixed(5) : n.toFixed(4)).replace(".", ",")} $`);
const time = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
/** Days are strings (YYYY-MM-DD) in the server's timezone; noon keeps them clear of DST. */
const dateOf = (day: string) => new Date(`${day}T12:00:00`);
const shift = (day: string, n: number) => {
  const d = dateOf(day);
  d.setDate(d.getDate() + n);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const between = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 864e5);
const dayShort = (day: string) => dateOf(day).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
const dayLong = (day: string) => dateOf(day).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function Badge({ kind }: { kind: JournalKind }) {
  const k = K[kind];
  return (
    <span className={`badge${k.err ? " err" : ""}`} style={{ "--k": k.c } as CSSProperties}>
      <PixelIcon name={KIND_ICON[kind]} />
      {k.l}
    </span>
  );
}

function Head({ h }: { h?: string }) {
  if (!h) return null;
  const up = h.toUpperCase();
  return (
    <h3>
      <PixelIcon name={HEAD_ICON.find(([re]) => re.test(up))?.[1] ?? "list"} />
      {up}
    </h3>
  );
}

function Blocks({ sections }: { sections: JournalSection[] }) {
  return (
    <>
      {sections.map((s, i) => {
        switch (s.t) {
          case "p":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <p>{s.text}</p>
              </div>
            );
          case "code":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <pre>{s.text}</pre>
              </div>
            );
          case "list":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <ul>
                  {s.items.map((item, j) => (
                    <li key={j} className={s.bad ? "bad" : undefined}>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            );
          case "lock":
            return (
              <div key={i} className="privacy">
                <PixelIcon name="lock" />
                <span>{s.text}</span>
              </div>
            );
          case "long":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <div className="long">
                  {s.text.split(/\n\s*\n/).map((x, j) => (
                    <p key={j}>{x}</p>
                  ))}
                </div>
              </div>
            );
          case "changes":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <ol className="chg">
                  {s.items.map(([what, from, to, why], j) => (
                    <li key={j}>
                      <span className="cw">{what.toUpperCase()}</span>
                      <span className="ft">
                        {from === "" ? (
                          <b>{to}</b>
                        ) : from === "rien" ? (
                          <>
                            <i className="new">NOUVEAU</i>
                            <b>{to}</b>
                          </>
                        ) : (
                          <>
                            <s>{from}</s>
                            <PixelIcon name="arrow" />
                            <b>{to}</b>
                          </>
                        )}
                      </span>
                      {why && (
                        <p>
                          <PixelIcon name="bulb" />
                          {why}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            );
          case "feedback":
            return (
              <div key={i} className="blk">
                <Head h={s.h} />
                <ol className="chg">
                  {s.items.map(([who, said, verdict, why], j) => (
                    <li key={j}>
                      <span className="cw">{who.toUpperCase()}</span>
                      <span className="ft">
                        <span>{said}</span>
                        <i className={`verdict${verdict.startsWith("ADOPT") ? " ok" : ""}`}>{verdict}</i>
                      </span>
                      {why && (
                        <p>
                          <PixelIcon name="bulb" />
                          {why}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            );
          case "raw":
            return (
              <details key={i} className="raw">
                <summary>
                  <PixelIcon name="chev" className="chev" />
                  <PixelIcon name="code" />
                  {s.h.toUpperCase()}
                </summary>
                <pre>{s.text}</pre>
              </details>
            );
          default:
            return null;
        }
      })}
    </>
  );
}

function Facts({ items }: { items: [string, string][] }) {
  return (
    <div className="facts">
      {items.map(([a, b]) => (
        <div key={a} className="fact">
          <span>
            <PixelIcon name={FACT_ICON[a] ?? "list"} />
            {a.toUpperCase()}
          </span>
          <b>{b}</b>
        </div>
      ))}
    </div>
  );
}

function Hero({ affair }: { affair: JournalAffair }) {
  const h = affair.hero;
  if (affair.private)
    return (
      <div className="privacy">
        <PixelIcon name="lock" />
        <span>{affair.private === "dm" ? "Message privé" : "Salon privé"} : je ne montre que l'issue. La personne et les admins voient le détail depuis leur propre journal.</span>
      </div>
    );
  if (!h) return null;
  if (h.t === "convo")
    return (
      <div className="convo" aria-label="La conversation">
        <div className="msg">
          <span className="av-img">
            <Avatar id={h.whoId} name={h.who} hash={h.avatar} size={40} />
          </span>
          <div>
            <div className="who">
              <b>{h.who}</b>
              <span className="where">{h.where}</span>
              {h.at && <time>{time(h.at)}</time>}
            </div>
            <p>{h.ask}</p>
          </div>
        </div>
        {h.sent && (
          <div className="msg mine">
            <span className="av a9" aria-hidden="true">
              A9
            </span>
            <div>
              <div className="who">
                <b>Moi</b>
                <time>{time(affair.at)}</time>
              </div>
              <p>{h.sent}</p>
            </div>
          </div>
        )}
      </div>
    );
  if (h.t === "diff")
    return (
      <div className="hero">
        <div className="diff">
          <span className="key">{h.key.toUpperCase()}</span>
          <s>{h.before}</s>
          <PixelIcon name="arrow" />
          <b>{h.after}</b>
        </div>
      </div>
    );
  return (
    <div className="hero">
      <h3>
        <PixelIcon name={h.icon} />
        {h.h.toUpperCase()}
      </h3>
      <p>{h.text}</p>
    </div>
  );
}

function Step({ step, n, title }: { step: JournalStep; n: number; title: string }) {
  const mini: [PixelIconName, string][] = [];
  if (step.model) mini.push(["chip", step.model]);
  if (step.durationMs !== null) mini.push(["hourglass", ms(step.durationMs)]);
  return (
    <li>
      <span className="n" aria-hidden="true">
        {n}
      </span>
      <details className="step">
        <summary>
          <Badge kind={step.kind} />
          <b>{title}</b>
          <span className="c">
            <time>{time(step.at)}</time>
            {step.costUsd > 0 && <span>{usd(step.costUsd)}</span>}
            <PixelIcon name="chev" className="chev" />
          </span>
        </summary>
        <div className="body">
          <Blocks sections={step.sections} />
          {mini.length > 0 && (
            <div className="mini">
              {mini.map(([icon, t]) => (
                <span key={icon}>
                  <PixelIcon name={icon} />
                  {t}
                </span>
              ))}
            </div>
          )}
          {step.sections.length === 0 && mini.length === 0 && <p className="mini">Rien de plus.</p>}
        </div>
      </details>
    </li>
  );
}

function Affair({ affair, day, onSource }: { affair: JournalAffair; day: string; onSource: (id: string) => void }) {
  // The model's own step: what it kept comes after it.
  const main = [...affair.steps].reverse().find((s) => s.kind !== "fragment") ?? affair.steps.at(-1);
  const steps = affair.steps;
  const tiles: [string, string][] =
    affair.facts ??
    ([
      main?.durationMs ? ["Durée", ms(main.durationMs)] : null,
      affair.costUsd ? ["Coût", usd(affair.costUsd)] : null,
      main?.model ? ["Modèle", main.model] : null,
      steps.length > 1 ? ["Étapes", String(steps.length)] : null,
    ].filter(Boolean) as [string, string][]);
  const total = affair.calls.reduce((s, c) => s + (c.costUsd ?? 0), 0);
  return (
    <>
      <div className="p-head">
        <Badge kind={affair.kind} />
        <h2>
          {affair.private && <span className="lock">PRIVÉ</span>}
          {affair.what}
        </h2>
        <div className="when">
          <span>
            <PixelIcon name="clock" />
            {dayLong(day)}, {time(affair.at)}
          </span>
          <span>
            <PixelIcon name={affair.private ? "lock" : "pin"} />
            {affair.source}
          </span>
          {affair.origin && (
            <span>
              <PixelIcon name={affair.origin.to ? "people" : "person"} />
              {affair.origin.to ? <Link to={affair.origin.to}>{affair.origin.text}</Link> : affair.origin.text}
            </span>
          )}
        </div>
      </div>
      <Hero affair={affair} />
      {tiles.length > 0 && <Facts items={tiles} />}
      {steps.length > 1 ? (
        <div className="blk">
          <h3 className="sect-t">
            <PixelIcon name="list" />
            ÉTAPES
          </h3>
          <ol className="tl">
            {steps.map((s, i) => (
              <Step key={i} step={s} n={i + 1} title={s.what || affair.what} />
            ))}
          </ol>
        </div>
      ) : (
        main && <Blocks sections={main.sections} />
      )}
      {affair.calls.length > 0 && (
        <details className="calls-d">
          <summary>
            <PixelIcon name="chev" className="chev" />
            <PixelIcon name="coin" />
            APPELS ET COÛT
            <small>
              {affair.calls.length} appel{affair.calls.length > 1 ? "s" : ""} · {usd(total) || "0 $"}
              {affair.passUsd > 0 && ` réels · ${usd(affair.passUsd)} du pass`}
            </small>
          </summary>
          <div className="calls-w">
            <table className="calls">
              <thead>
                <tr>
                  <th>Tâche</th>
                  <th>Modèle</th>
                  <th>Tokens</th>
                  <th>Coût</th>
                </tr>
              </thead>
              <tbody>
                {affair.calls.map((c, i) => (
                  <tr key={i}>
                    <td>
                      {c.task}
                      {!c.ok && " (raté)"}
                    </td>
                    <td>
                      {c.model}
                      <br />
                      {ms(c.durationMs)}
                      {c.fallback && ` · ${c.fallback}`}
                    </td>
                    <td>
                      {tokens(c.inputTokens)} / {tokens(c.outputTokens)}
                      {(c.cachedInputTokens > 0 || c.reasoningTokens > 0) && (
                        <>
                          <br />
                          {c.inputTokens > 0 && `cache ${tokens(c.cachedInputTokens)} (${String(Math.round((c.cachedInputTokens / c.inputTokens) * 100))} %)`}
                          {c.reasoningTokens > 0 && ` · raisonnement ${tokens(c.reasoningTokens)}`}
                        </>
                      )}
                    </td>
                    <td>
                      {c.costUsd === null ? "?" : usd(c.costUsd) || "0 $"}
                      {c.costSource === "token-pass" && ` · ${c.passUsd === null ? "?" : usd(c.passUsd) || "0 $"} du pass`}
                      <br />
                      {COST_SOURCE[c.costSource ?? "unknown"]}
                      {c.costSource === "token-pass" && c.passUsd !== null && (c.passExact ? ", exact" : ", annoncé")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {!affair.private && (affair.messageId ?? affair.discord ?? affair.page) && (
        <div className="btns">
          {affair.page && (
            <Link className="btn red" to={affair.page.to}>
              {affair.page.text}
            </Link>
          )}
          {affair.messageId && (
            <button type="button" className="btn red" onClick={() => { onSource(affair.messageId ?? ""); }}>
              Voir le message
            </button>
          )}
          {affair.discord && (
            <a className="btn" href={affair.discord} target="_blank" rel="noreferrer noopener">
              Voir sur Discord
            </a>
          )}
        </div>
      )}
    </>
  );
}

function Pulled({ day, row, onClose, onSource }: { day: string; row: JournalRow; onClose: () => void; onSource: (id: string) => void }) {
  const close = useRef<HTMLButtonElement>(null);
  const { data, error } = useQuery({
    queryKey: ["journal-affair", day, row.key],
    queryFn: () => getJson<JournalAffair>(`/api/journal/affair?day=${day}&key=${encodeURIComponent(row.key)}`),
  });
  useEffect(() => {
    document.documentElement.classList.add("locked");
    close.current?.focus();
    return () => {
      document.documentElement.classList.remove("locked");
    };
  }, []);
  return (
    <div
      className="veil"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pulled" role="dialog" aria-modal="true" aria-label={`Affaire de ${time(row.at)}`}>
        <button ref={close} type="button" className="btn close" onClick={onClose}>
          Fermer
        </button>
        {data ? (
          <Affair affair={data} day={day} onSource={onSource} />
        ) : (
          <div className="p-head">
            <Badge kind={row.kind} />
            <h2>{row.what}</h2>
            <p className="mini">{error ? "Je n'arrive pas à relire cette affaire." : "Je relis…"}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Calendar({ day, today, first, month, setMonth, pick }: { day: string; today: string; first: string; month: string; setMonth: (m: string) => void; pick: (d: string) => void }) {
  const counts = useQuery({ queryKey: ["journal-cal", month], queryFn: () => getJson<Record<string, number>>(`/api/journal/calendar?month=${month}`) });
  const [y, m] = month.split("-").map(Number) as [number, number];
  const len = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const name = new Date(y, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }).toUpperCase();
  const move = (n: number) => {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const cells: ReactNode[] = ["L", "M", "M", "J", "V", "S", "D"].map((x, i) => (
    <span key={`h${String(i)}`} aria-hidden="true">
      {x}
    </span>
  ));
  for (let i = 0; i < lead; i++) cells.push(<span key={`l${String(i)}`} />);
  for (let n = 1; n <= len; n++) {
    const d = `${month}-${String(n).padStart(2, "0")}`;
    const count = counts.data?.[d] ?? 0;
    if (d >= first && d <= today) {
      cells.push(
        <button key={d} type="button" className={`dd${d === today ? " today" : ""}`} aria-pressed={day === d} aria-label={`${dayLong(d)}, ${String(count)} affaire${count > 1 ? "s" : ""}`} onClick={() => { pick(d); }}>
          {n}
          <small>{counts.data ? count : ""}</small>
        </button>,
      );
    } else
      cells.push(
        <span key={d} className="dd" title={d > today ? "Pas encore" : "Avant mon arrivée"}>
          {n}
        </span>,
      );
  }
  return (
    <div className="cal" role="dialog" aria-label="Choisir un jour">
      <div className="cal-h">
        <button type="button" aria-label="Mois précédent" disabled={`${month}-31` < first} onClick={() => { move(-1); }}>
          <PixelIcon name="left" />
        </button>
        <b>{name}</b>
        <button type="button" aria-label="Mois suivant" disabled={month >= today.slice(0, 7)} onClick={() => { move(1); }}>
          <PixelIcon name="right" />
        </button>
      </div>
      <div className="cal-g">{cells}</div>
    </div>
  );
}

/** Everything ARCHIVE-9 did, a day at a time: replies, sorting, fragments, reflections, settings, errors. */
export function Journal() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("jour");
  const group = G.some(([g]) => g === params.get("g")) ? (params.get("g") ?? "all") : "all";
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [pulled, setPulled] = useState<JournalRow | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [month, setMonth] = useState("");
  const find = useRef<HTMLInputElement>(null);
  const calBox = useRef<HTMLSpanElement>(null);
  // The day before stays on screen while the next one loads: only the list dims, nothing else moves.
  const { data, isPlaceholderData } = useQuery({
    queryKey: ["journal", asked ?? "today"],
    queryFn: () => getJson<JournalDay>(`/api/journal${asked ? `?day=${asked}` : ""}`),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
  // A link from « L'équipe » opens one affair.
  const linked = params.get("affaire");
  const open = pulled ?? (linked && !isPlaceholderData ? (data?.rows.find((r) => r.key === linked) ?? null) : null);
  const today = data?.today ?? "";
  const day = asked ?? (today || (data?.day ?? ""));

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
    setShown(PAGE);
  };
  const pickDay = (d: string) => {
    set({ jour: d === today ? null : d, affaire: null });
    setCalOpen(false);
    setPulled(null);
  };

  const close = () => {
    setPulled(null);
    if (linked) set({ affaire: null });
  };
  // The key listener below lives as long as the page.
  const closing = useRef(close);
  useEffect(() => {
    closing.current = close;
  });

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (open) closing.current();
        else setCalOpen(false);
      }
      if (ev.key === "/" && !(ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement)) {
        ev.preventDefault();
        ev.stopPropagation();
        find.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  useEffect(() => {
    if (!calOpen) return;
    const close = (e: MouseEvent) => {
      if (!calBox.current?.contains(e.target as Node)) setCalOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("mousedown", close);
    };
  }, [calOpen]);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const inGroup = (r: JournalRow, g: string) => g === "all" || r.kind === g || K[r.kind].g === g || r.steps.some((s) => K[s.kind].g === g);
  const needle = fold(q.trim());
  const list = rows.filter((r) => inGroup(r, group) && (!needle || fold([r.what, r.source, r.origin?.text ?? "", ...r.steps.map((s) => s.what)].join(" ")).includes(needle)));
  const page = list.slice(0, shown);
  const left = list.length - page.length;
  const older = day !== "" && today !== "" && between(day, today) >= SHORT;

  return (
    <main className="page jn">
      <div className="head">
        <h1>Journal</h1>
      </div>
      <div className="bar">
        <div className="days" role="group" aria-label="Jour">
          {today &&
            Array.from({ length: SHORT }, (_, n) => shift(today, -n))
              .filter((d) => !data || d >= data.first)
              .map((d, n) => (
                <button key={d} type="button" aria-pressed={day === d} onClick={() => { pickDay(d); }}>
                  {n === 0 ? "Aujourd'hui" : n === 1 ? "Hier" : dayShort(d)}
                </button>
              ))}
          {data && between(data.first, today) >= SHORT && (
            <span className="older-w" ref={calBox}>
              <button
                type="button"
                className="older"
                aria-expanded={calOpen}
                aria-pressed={older}
                onClick={() => {
                  setMonth(day.slice(0, 7));
                  setCalOpen(!calOpen);
                }}
              >
                <PixelIcon name="cal" />
                {older ? `${dayShort(day)} ${dateOf(day).toLocaleDateString("fr-FR", { month: "short" })}` : "Plus tôt"}
              </button>
              {calOpen && <Calendar day={day} today={today} first={data.first} month={month} setMonth={setMonth} pick={pickDay} />}
            </span>
          )}
        </div>
        <label className="find">
          <PixelIcon name="find" />
          <input
            ref={find}
            type="search"
            placeholder="Chercher dans le journal"
            aria-label="Chercher dans le journal"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
          />
          <kbd aria-hidden="true">/</kbd>
        </label>
      </div>
      <div className="chips" role="group" aria-label="Filtrer par type">
        {G.map(([g, l]) => (
          <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => { set({ g: g === "all" ? null : g }); }}>
            {g !== "all" && <i style={{ background: GC[g] }} />}
            {l} <small>{rows.filter((r) => inGroup(r, g)).length}</small>
          </button>
        ))}
      </div>
      <section className={`rows${isPlaceholderData ? " loading" : ""}`} aria-label={day ? `Journal du ${dayLong(day)}` : "Journal"} aria-busy={!data || isPlaceholderData}>
        <div className="rows-head" aria-hidden="true">
          <span>HEURE</span>
          <span>TYPE</span>
          <span>CE QUI S'EST PASSÉ</span>
          <span>ÉTAPES</span>
          <span>COÛT</span>
        </div>
        <ol>
          {page.map((r) => (
            <li key={r.key}>
              <button type="button" className={`row${r.private ? " priv" : ""}`} onClick={() => { setPulled(r); }}>
                <time>{time(r.at)}</time>
                <span className="k">
                  {r.unit ? <UnitFace id={r.unit} named /> : <i className="nobody" />}
                  <Badge kind={r.kind} />
                </span>
                <span className="w">
                  <b>
                    {r.private && <span className="lock">PRIVÉ</span>}
                    {r.what}
                  </b>
                  <small>
                    <PixelIcon name={r.private ? "lock" : "pin"} />
                    {r.source}
                    {r.origin && ` · ${r.origin.text}`}
                    {r.via && (
                      <>
                        {" · "}
                        <span className={`via ${r.via}`}>{VIA[r.via]}</span>
                      </>
                    )}
                  </small>
                </span>
                <span className="st">
                  {r.steps.length > 1 &&
                    r.steps.map((s, i) => (
                      <span key={i} style={{ color: K[s.kind].c }}>
                        <PixelIcon name={KIND_ICON[s.kind]} label={K[s.kind].l} />
                      </span>
                    ))}
                </span>
                <span className="c">
                  {usd(r.costUsd) || (r.passUsd > 0 ? "0 $" : "")}
                  {r.passUsd > 0 && <small className="passc">+ {usd(r.passUsd)} du pass</small>}
                </span>
              </button>
            </li>
          ))}
          {data && !isPlaceholderData && list.length === 0 && <li className="empty">{rows.length ? "Rien avec ce filtre." : "Rien ce jour-là."}</li>}
        </ol>
        {list.length > 0 && (
          <div className="more-rows">
            <span>
              {page.length} sur {list.length}
            </span>
            {left > 0 && (
              <button type="button" className="btn" onClick={() => { setShown(shown + PAGE); }}>
                Afficher {Math.min(left, PAGE)} de plus
              </button>
            )}
          </div>
        )}
      </section>
      {open && day && (
        <Pulled
          day={day}
          row={open}
          onClose={close}
          onSource={(id) => {
            close();
            setSource(id);
          }}
        />
      )}
      {source && <SourceSheet messageId={source} title="Le message" onClose={() => { setSource(null); }} />}
    </main>
  );
}
