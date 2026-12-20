import { modelLabel, PASS_ALERT_SHARE, routeLabel } from "@archive-9/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getJson, type ChainsView, type PassAlert, type TokenPassView } from "../api.ts";
import { clock, formatCount, TIME_ZONE, usd } from "../format.ts";
import { PixelIcon } from "./PixelIcon.tsx";
import { Tape } from "./Console.tsx";

const TASKS: Record<string, [string, string]> = {
  reply: ["Réponse", "var(--red)"],
  analysis: ["Analyse, rangement, résumé", "var(--green)"],
  reflection: ["Réflexion", "var(--purple)"],
  vision: ["Vision", "var(--yellow)"],
  triage: ["Tri", "#8d8d98"],
};
const CHAIN_TASKS = ["reply", "analysis", "reflection", "vision", "triage"];

/** « 1,54 $ », « 5 $ »: dollars of the subscription. */
const passUsd = (n: number) => (Number.isInteger(n) ? `${String(n)} $` : `${n.toFixed(2).replace(".", ",")} $`);
const pct = (share: number) => `${String(Math.floor(share * 100))} %`;
const dayTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" })} ${clock(iso, TIME_ZONE)}`;
};

export const chainLabel = routeLabel;

/** Twenty cells, red from the alert on. */
function PassGauge({ share, small }: { share: number; small?: boolean }) {
  const on = Math.round(Math.min(1, share) * 20);
  const hot = share >= PASS_ALERT_SHARE;
  return (
    <span className={`cap-gauge pass-gauge${small ? " small" : ""}`} aria-label={pct(share)}>
      {Array.from({ length: 20 }, (_, i) => (
        <i key={i} className={i < on ? (hot ? "hot" : "on") : undefined} />
      ))}
    </span>
  );
}

function useSecond(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(id);
    };
  }, []);
  return now;
}

const countdown = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 3600))}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

const PAGE = 10;

/** The Token Pass: the month and the 5-hour window as Vercel counts them, our own count of what the calls took, the last windows, each task's part. */
export function TokenPass({ pass }: { pass: TokenPassView }) {
  const now = useSecond();
  const [shown, setShown] = useState(4);
  const ratio = pass.marketRatio;
  const monthShare = pass.grantedUsd > 0 ? pass.usedUsd / pass.grantedUsd : 0;
  const w = pass.window && (!pass.window.endsAt || Date.parse(pass.window.endsAt) > now) ? pass.window : null;
  const wShare = w?.limitUsd && w.usedUsd !== null ? w.usedUsd / w.limitUsd : 0;
  const wStart = w ? Date.parse(w.startedAt) : 0;
  const wEnd = w?.endsAt ? Date.parse(w.endsAt) : 0;
  const elapsed = w && wEnd > wStart ? Math.min(1, (now - wStart) / (wEnd - wStart)) : 0;
  const windows = pass.windows.slice(0, shown);
  const left = pass.windows.length - windows.length;
  return (
    <section className="console-unit" aria-labelledby="c-pass">
      <div className="section-head unit-head">
        <Tape id="c-pass">Token Pass</Tape>
        <span className="meta">
          {passUsd(pass.grantedUsd)} par mois, compté en coût fixe · relevé Vercel à {clock(pass.takenAt, TIME_ZONE)}
        </span>
        <a className="meta push-right" href="https://vercel.com/dashboard/ai-gateway" target="_blank" rel="noreferrer">
          vercel.com
        </a>
      </div>
      <div className="pass-grid">
        <div className="pass-box">
          <div className="pass-t">
            <b>LA FENÊTRE DE 5 H</b>
            <span>{w ? `ouverte à ${clock(w.startedAt, TIME_ZONE)} par mon premier appel` : "aucune ouverte : la prochaine s'ouvre à mon prochain appel"}</span>
          </div>
          {w && (
            <>
              <div className="pass-big">
                <b className={wShare >= PASS_ALERT_SHARE ? "hot" : undefined}>{pct(wShare)}</b>
                <span>
                  {passUsd(w.usedUsd ?? 0)} sur {passUsd(w.limitUsd ?? 0)} (Vercel)
                  {wEnd > 0 && (
                    <>
                      {" "}
                      · fin dans <span className="cd">{countdown(wEnd - now)}</span>
                    </>
                  )}
                </span>
              </div>
              <PassGauge share={wShare} />
              {wEnd > 0 && (
                <div className="pass-time">
                  <span className="pt-bar">
                    <i style={{ width: `${String(elapsed * 100)}%` }} />
                    <em style={{ left: `${String(elapsed * 100)}%` }} />
                  </span>
                  <span className="pt-l">
                    <span>{clock(w.startedAt, TIME_ZONE)}</span>
                    <span>maintenant {clock(new Date(now).toISOString(), TIME_ZONE)}</span>
                    <span>{clock(new Date(wEnd).toISOString(), TIME_ZONE)}</span>
                  </span>
                </div>
              )}
              <div className="pass-rows">
                <div>
                  <span>Mon calcul</span>
                  <b>{w.limitUsd ? `${usd(w.ourUsd)} sur ${passUsd(w.limitUsd)}` : usd(w.ourUsd)}</b>
                </div>
                <div>
                  <span>Appels dans cette fenêtre</span>
                  <b>
                    {formatCount(w.calls)}
                    {w.cacheShare !== null && ` · cache ${pct(w.cacheShare)}`}
                  </b>
                </div>
                <div>
                  <span>Alerte</span>
                  <b>
                    à {pct(PASS_ALERT_SHARE)} ({passUsd((w.limitUsd ?? 0) * PASS_ALERT_SHARE)})
                  </b>
                </div>
              </div>
            </>
          )}
        </div>
        <div className="pass-box">
          <div className="pass-t">
            <b>LE MOIS</b>
            <span>{pass.monthEndsAt ? `du ${dayTime(pass.monthStartsAt)} au ${dayTime(pass.monthEndsAt)}` : "fin du mois inconnue"}</span>
          </div>
          <div className="pass-big">
            <b className={monthShare >= PASS_ALERT_SHARE ? "hot" : undefined}>{pct(monthShare)}</b>
            <span>
              {passUsd(pass.usedUsd)} sur {passUsd(pass.grantedUsd)} (Vercel)
            </span>
          </div>
          <PassGauge share={monthShare} />
          <div className="pass-rows">
            <div>
              <span>Mon calcul</span>
              <b>
                {usd(pass.ourMonthUsd)} sur {passUsd(pass.grantedUsd)}
              </b>
            </div>
            <div>
              <span>DeepSeek compté par Vercel</span>
              <b>{ratio ? `au 1/${String(Math.round(ratio))} du prix public` : "pas encore d'appel"}</b>
            </div>
            <div>
              <span>Au rythme des 7 derniers jours</span>
              <b>{pass.projectedShare === null ? "pas encore d'appel" : `≈ ${pct(pass.projectedShare)}${pass.monthEndsAt ? ` le ${dayTime(pass.monthEndsAt).slice(0, 5)}` : ""}`}</b>
            </div>
            <div>
              <span>Alerte</span>
              <b>
                à {pct(PASS_ALERT_SHARE)} ({passUsd(pass.grantedUsd * PASS_ALERT_SHARE)} sur {passUsd(pass.grantedUsd)})
              </b>
            </div>
          </div>
        </div>
      </div>

      <h3 className="pass-sub">Les fenêtres des 7 derniers jours</h3>
      {pass.windows.length === 0 ? (
        <p className="empty">Aucune fenêtre sur 7 jours.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Fenêtre</th>
                  <th>Utilisé (Vercel)</th>
                  <th>Mon calcul</th>
                  <th>Appels</th>
                  <th>Fin</th>
                </tr>
              </thead>
              <tbody>
                {windows.map((x) => {
                  const share = x.limitUsd && x.usedUsd !== null ? x.usedUsd / x.limitUsd : 0;
                  return (
                    <tr key={x.startedAt}>
                      <td>
                        {dayTime(x.startedAt)} → {x.endsAt ? clock(x.endsAt, TIME_ZONE) : "?"}
                        {x.open && " (en cours)"}
                      </td>
                      <td>
                        <PassGauge share={share} small /> {pct(share)}
                      </td>
                      <td>{usd(x.ourUsd)}</td>
                      <td>{formatCount(x.calls)}</td>
                      <td className={x.fullAt ? "hotc" : undefined}>
                        {x.fullAt
                          ? `pleine à ${clock(x.fullAt, TIME_ZONE)} → secours jusqu'à ${x.endsAt ? clock(x.endsAt, TIME_ZONE) : "?"}${x.fallbacks ? ` (${formatCount(x.fallbacks)} appels)` : ""}`
                          : x.open
                            ? "en cours"
                            : "normale"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="more-rows">
            <span>
              {windows.length} sur {pass.windows.length}
            </span>
            {left > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShown(shown + PAGE);
                }}
              >
                Afficher {Math.min(left, PAGE)} de plus
              </button>
            )}
          </div>
        </>
      )}

      <h3 className="pass-sub">Par tâche, ce mois-ci</h3>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Tâche</th>
              <th>Par le pass</th>
              <th>Token Pass</th>
              <th>En secours (OpenRouter)</th>
              <th>Crédit OpenRouter</th>
            </tr>
          </thead>
          <tbody>
            {/* Only the tasks the pass serves: a task off it would be a row of dashes. */}
            {pass.byTask.filter((t) => t.passCalls > 0 || t.fallbacks > 0).map((t) => {
              const [label, color] = TASKS[t.task] ?? [t.task, "var(--faint)"];
              return (
                <tr key={t.task}>
                  <td>
                    <span className="task-dot" style={{ background: color }} />
                    {label}
                  </td>
                  <td>{formatCount(t.passCalls)} appels</td>
                  <td>{usd(t.passUsd)}</td>
                  <td>{formatCount(t.fallbacks)} appels</td>
                  <td>{usd(t.costUsd)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const PAUSE: Record<string, string> = { pass_window: "fenêtre pleine", pass_month: "mois épuisé" };

/** Each task's chain, first link first, as the bot published it. */
export function Chains({ view }: { view: ChainsView }) {
  if (view.chains.length === 0) return null;
  const paused = new Map(view.pauses.map((p) => [p.id, p]));
  const chains = CHAIN_TASKS.flatMap((task) => view.chains.filter((c) => c.task === task));
  return (
    <section className="console-unit" aria-labelledby="c-chains">
      <div className="section-head unit-head">
        <Tape id="c-chains">Mes chaînes</Tape>
        {view.publishedAt && <span className="meta">publiées par le bot · {dayTime(view.publishedAt)}</span>}
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Tâche</th>
              <th>1er</th>
              <th>Puis</th>
            </tr>
          </thead>
          <tbody>
            {chains.map((c) => {
              const [first = "", ...rest] = c.models;
              const pause = paused.get(first);
              return (
                <tr key={c.task}>
                  <td>{(TASKS[c.task]?.[0] ?? c.task).split(",")[0]}</td>
                  <td className="wrap">
                    <span className={`lampw${pause ? " warn" : ""}`} aria-hidden="true" />
                    {chainLabel(first)}
                    {pause && <span className="hotc"> · en pause jusqu'à {clock(pause.until, TIME_ZONE)} ({PAUSE[pause.reason] ?? pause.reason})</span>}
                  </td>
                  <td className="wrap">{rest.map(chainLabel).join(" → ") || "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The line at the top of /admin for each thing about the pass that holds right now. Nothing when all is well. */
export function PassAlerts() {
  const { data } = useQuery({ queryKey: ["pass-alerts"], queryFn: () => getJson<{ alerts: PassAlert[]; chains: ChainsView["chains"] }>("/api/pass-alerts"), refetchInterval: 120_000 });
  if (!data || data.alerts.length === 0) return null;
  const fallback = (model: string) => {
    const chain = data.chains.find((c) => c.models[0] === model) ?? data.chains.find((c) => c.models.some((m) => m.startsWith("gateway:")));
    const next = chain?.models[chain.models.indexOf(model) + 1] ?? chain?.models[1];
    return next ? chainLabel(next).replace(" · ", " chez ") : "le maillon suivant";
  };
  const passModel = data.chains.flatMap((c) => c.models).find((m) => m.startsWith("gateway:")) ?? "";
  return (
    <div className="admin-alerts">
      {data.alerts.map((a) => {
        if (a.kind === "version")
          return (
            <div key={`v-${a.version}`} className="alert-line">
              <PixelIcon name="star" />
              <b>Nouvelle version chez Vercel : {modelLabel(a.version)}</b>
              <span>
                vue le {dayTime(a.seenAt).replace(" ", " à ")} · mes chaînes utilisent {/-\d{4}$/.exec(a.pinned)?.[0] ?? a.pinned} · à passer au banc avant de changer
              </span>
              <Link to="/journal?g=system">Le Journal</Link>
            </div>
          );
        if (a.kind === "pause")
          return (
            <div key={`p-${a.model}`} className="alert-line hot">
              <PixelIcon name="warn" />
              <b>Token Pass en pause : {PAUSE[a.reason] ?? a.reason}</b>
              <span>
                {fallback(a.model)} à la place jusqu'{a.reason === "pass_month" ? `au ${dayTime(a.until).replace(" ", " à ")}` : `à ${clock(a.until, TIME_ZONE)}`}
              </span>
              <Link to="/systeme">Coûts et tokens</Link>
            </div>
          );
        const window = a.kind === "window";
        const end = a.endsAt ? (window ? `fin à ${clock(a.endsAt, TIME_ZONE)}` : `il revient le ${dayTime(a.endsAt).replace(" ", " à ")}`) : "";
        return (
          <div key={a.kind} className="alert-line hot">
            <PixelIcon name="warn" />
            <b>
              Token Pass : {pct(a.share)} {window ? "de la fenêtre de 5 h" : "du mois"}
            </b>
            <span>
              {passUsd(a.usedUsd)} sur {passUsd(a.limitUsd)} (Vercel){end && `, ${end}`} · ensuite {fallback(passModel)} jusqu'à la fin {window ? "de la fenêtre" : "du mois"}
            </span>
            <Link to="/systeme">Coûts et tokens</Link>
          </div>
        );
      })}
    </div>
  );
}
