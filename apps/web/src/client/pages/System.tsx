import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getJson, type SystemView, type Viewer } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { BudgetCaps } from "../components/Budgets.tsx";
import { LimitsMap } from "../components/Limits.tsx";
import { Tape } from "../components/Console.tsx";
import { LineChart, StackedBars } from "../components/Charts.tsx";
import { Chains, TokenPass } from "../components/TokenPass.tsx";
import { Versions } from "./Versions.tsx";
import { formatCount, ms, tokens, usd } from "../format.ts";
import { PROVIDER_LABELS } from "@archive-9/core";

const TASKS: [string, string, string][] = [
  ["reply", "réponse", "var(--text)"],
  ["analysis", "analyse", "var(--green)"],
  ["reflection", "réflexion", "var(--purple)"],
  ["triage", "tri", "var(--blue)"],
  ["web", "web", "var(--yellow)"],
  // Vision, voice and vectors: small, but in the total, so in the bars too.
  ["other", "autre", "var(--faint)"],
];
const SHOWN = new Set(TASKS.map(([k]) => k));
const taskKey = (task: string) => (SHOWN.has(task) ? task : "other");
const TASK_NAMES = Object.fromEntries(TASKS.map(([k, l]) => [k, l]));
type Range = 1 | 7 | 30;

function lastDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(new Date(Date.now() - i * 24 * 60 * 60_000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }));
  return days;
}

function Costs({ data, isAdmin }: { data: SystemView; isAdmin: boolean }) {
  const [range, setRange] = useState<Range>(30);
  const days = lastDays(range === 1 ? 2 : range);
  const rows = data.daily.filter((d) => days.includes(d.day));
  const sum = (pick: (r: SystemView["daily"][number]) => number) => rows.reduce((a, r) => a + pick(r), 0);
  const month = data.daily.reduce((a, r) => a + r.costUsd, 0);
  const daysWithData = new Set(data.daily.map((d) => d.day)).size || 1;
  // The pass's part on top, striped, in dollars of the subscription: not real money, left out of the day's total.
  const perDay = days.map((day) => {
    const d = rows.filter((r) => r.day === day);
    return { day, values: [...TASKS.map(([k]) => d.filter((r) => taskKey(r.task) === k).reduce((a, r) => a + r.costUsd, 0)), d.reduce((a, r) => a + r.passDebitUsd, 0)] };
  });
  const pass = data.pass;
  // The subscription, a fixed cost of the month, spread over the range shown.
  const subscription = pass ? (pass.grantedUsd * Math.min(range, 30)) / 30 : 0;
  const input = sum((r) => r.inputTokens);
  const cached = sum((r) => r.cachedInputTokens);
  const tokenDays = days.map((day) => {
    const d = rows.filter((r) => r.day === day);
    return { day, input: Math.round(d.reduce((a, r) => a + r.inputTokens, 0) / 1000), output: Math.round(d.reduce((a, r) => a + r.outputTokens + r.reasoningTokens, 0) / 1000) };
  });
  const topTokens = Math.max(10, ...tokenDays.map((d) => Math.max(d.input, d.output)));
  const people = data.byPerson;
  const topPerson = Math.max(0.0001, ...people.map((p) => p.costUsd));

  const errRate = data.last24.calls ? data.last24.errors / data.last24.calls : 0;
  const lamp = errRate < 0.02 ? "" : errRate < 0.05 ? " warn" : " off";

  return (
    <div className="console">
      <section className="console-unit" aria-labelledby="c-today">
        <div className="section-head unit-head">
          <Tape id="c-today" red>
            Mes comptes
          </Tape>
          <div className="chips push-right" role="group" aria-label="Période">
            {([1, 7, 30] as const).map((r) => (
              <button key={r} type="button" className={`chip${range === r ? " on" : ""}`} aria-pressed={range === r} onClick={() => { setRange(r); }}>
                {r === 1 ? "24 h" : `${String(r)} j`}
              </button>
            ))}
          </div>
        </div>
        <div className="instruments five">
          <div className="instrument">
            <span className="label small">24 h</span>
            <b className="lcd">{usd(data.last24.costUsd)}</b>
            <span className="meta">{data.last24.calls} appels · crédit OpenRouter</span>
          </div>
          <div className="instrument">
            <span className="label small">{range === 1 ? "2 derniers jours" : `${String(range)} jours`}</span>
            <b className="lcd">{usd(sum((r) => r.costUsd) + subscription)}</b>
            <span className="meta">
              {pass && `${usd(sum((r) => r.costUsd))} de crédit OpenRouter + ${usd(subscription)} d'abonnement · `}≈ {usd((month / daysWithData) * 30 + (pass?.grantedUsd ?? 0))} sur un mois
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Tokens</span>
            <b className="lcd blue">{tokens(sum((r) => r.inputTokens + r.outputTokens))}</b>
            <span className="meta">
              entrée {tokens(input)}
              {cached > 0 && ` (cache ${tokens(cached)}, ${String(Math.round((cached / input) * 100))} %)`} · sortie {tokens(sum((r) => r.outputTokens))}
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Erreurs 24 h</span>
            <b className="lcd">
              <span className={`lamp small${lamp}`} aria-hidden="true" /> {`${(errRate * 100).toFixed(1).replace(".", ",")} %`}
            </b>
            <span className="meta">
              {data.last24.errors} sur {data.last24.calls} · <Link to="/journal?g=error">le détail</Link>
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Temps de réponse</span>
            <b className="lcd green">{ms(data.speed.median)}</b>
            <span className="meta">médiane · 95 % sous {ms(data.speed.p95)}</span>
          </div>
        </div>
      </section>

      {pass && <TokenPass pass={pass} />}

      <BudgetCaps budgets={data.budgets} isAdmin={isAdmin} />

      <OpenRouter view={data.openrouter} />

      <section className="console-unit" aria-labelledby="c-daily">
        <div className="section-head unit-head">
          <Tape id="c-daily">Dépense par jour</Tape>
          <span className="legend push-right">
            {TASKS.map(([k, l, c]) => (
              <span key={k}>
                <i style={{ background: c }} />
                {l}
              </span>
            ))}
            {pass && (
              <span>
                <i className="hatch" />
                Token Pass (en $ d'abonnement)
              </span>
            )}
          </span>
        </div>
        <div className="screen-box">
          <StackedBars days={perDay} parts={[...TASKS.map(([, label, color]) => ({ label, color })), { label: "Token Pass", color: "var(--green)", hatch: true }]} format={usd} label="Dépense par jour et par tâche" />
        </div>
      </section>

      <section className="console-unit w3" aria-labelledby="c-tokens">
        <div className="section-head unit-head">
          <Tape id="c-tokens">Tokens par jour</Tape>
          <span className="legend push-right">
            <span>
              <i style={{ background: "var(--blue)" }} />
              entrée (k)
            </span>
            <span>
              <i style={{ background: "var(--red)" }} />
              sortie (k)
            </span>
          </span>
        </div>
        <div className="screen-box">
          <LineChart
            points={tokenDays}
            series={[
              { key: "input", label: "entrée", color: "var(--blue)", format: (n) => `${String(n)} k` },
              { key: "output", label: "sortie", color: "var(--red)", format: (n) => `${String(n)} k` },
            ]}
            min={0}
            max={topTokens}
            ticks={[0, Math.round(topTokens / 2), topTokens]}
            height={150}
            label="Tokens par jour"
          />
        </div>
      </section>

      <section className="console-unit w3" aria-labelledby="c-people">
        <div className="section-head unit-head">
          <Tape id="c-people">Qui me coûte le plus</Tape>
          <span className="meta push-right">mes réponses, 14 jours</span>
        </div>
        {people.length === 0 ? (
          <p className="empty">Personne encore.</p>
        ) : (
          <ul className="plain cost-list">
            {people.map((p, i) => (
              <li key={p.id} className="cost-row">
                <span className="cost-rank">{i + 1}</span>
                <Link to={`/dossiers/${p.id}`} className="who-link">
                  <Avatar id={p.id} name={p.name} hash={p.avatar} size={24} />
                  <span>{p.name}</span>
                </Link>
                <span className="cost-bar">
                  <i style={{ width: `${String((p.costUsd / topPerson) * 100)}%` }} />
                </span>
                <span className="num">{usd(p.costUsd)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Chains view={data.chains} />

      <section className="console-unit" aria-labelledby="c-models">
        <Tape id="c-models">Par modèle · 30 jours</Tape>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Tâche</th>
                <th>Modèle</th>
                <th>Fournisseur</th>
                <th>Appels</th>
                <th>Entrée (cache)</th>
                <th>Sortie</th>
                <th>Crédit OpenRouter</th>
                <th>Token Pass</th>
                <th>Médiane</th>
                <th>Erreurs</th>
                <th>Secours</th>
              </tr>
            </thead>
            <tbody>
              {data.byModel.map((m) => (
                <tr key={`${m.task}-${m.provider}-${m.model}`}>
                  <td>
                    <span className="task-dot" style={{ background: TASKS.find(([k]) => k === m.task)?.[2] ?? "var(--faint)" }} />
                    {TASK_NAMES[m.task] ?? m.task}
                  </td>
                  <td className="wrap">
                    {m.model}
                    {m.served && m.served.length > 0 && <span className="meta"> · a servi : {m.served.slice(0, 4).join(", ")}</span>}
                  </td>
                  <td className="wrap">{providerOf(m)}</td>
                  <td>{m.calls}</td>
                  <td>
                    {tokens(m.inputTokens)}
                    {m.inputTokens > 0 && ` (${String(Math.round((m.cachedInputTokens / m.inputTokens) * 100))} %)`}
                  </td>
                  <td>{tokens(m.outputTokens)}</td>
                  <td>{m.costUsd > 0 ? usd(m.costUsd) : m.provider === "gateway" ? "0 $" : "gratuit"}</td>
                  <td>{m.passUsd === null ? "-" : usd(m.passUsd)}</td>
                  <td>{ms(m.medianMs)}</td>
                  <td>{m.calls ? `${((m.errors / m.calls) * 100).toFixed(1).replace(".", ",")} %` : "-"}</td>
                  <td>{m.fallbacks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <LimitsMap limits={data.limits} />
    </div>
  );
}

/** « Token Pass », « OpenRouter · DeepInfra, Novita ». */
function providerOf(m: SystemView["byModel"][number]): string {
  const name = PROVIDER_LABELS[m.provider] ?? m.provider;
  const hosts = (m.upstreams ?? []).filter((u) => u !== "token-pass").slice(0, 3);
  return hosts.length ? `${name} · ${hosts.join(", ")}` : name;
}

const SOURCES: [string, string][] = [
  ["exact", "exacts"],
  ["reported", "annoncés"],
  ["estimated", "estimés"],
  ["free", "gratuits"],
  ["token-pass", "par le Token Pass"],
  ["unknown", "inconnus"],
];

const signed = (n: number) => (n === 0 ? "0 $" : `${n > 0 ? "+" : "−"}${usd(Math.abs(n))}`);
const dayLabel = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** What OpenRouter says the key spent, against what I counted, per UTC day. */
function OpenRouter({ view }: { view: SystemView["openrouter"] }) {
  const sources = new Map(view.sources.map((s) => [s.source ?? "unknown", s]));
  const days = [...view.days].reverse();
  return (
    <section className="console-unit" aria-labelledby="c-openrouter">
      <div className="section-head unit-head">
        <Tape id="c-openrouter">OpenRouter et mes comptes</Tape>
        {view.balanceUsd !== null && <span className="meta push-right">solde OpenRouter {usd(view.balanceUsd)}</span>}
      </div>
      <p className="meta">
        30 jours :{" "}
        {SOURCES.filter(([k]) => sources.get(k)?.calls)
          .map(([k, label]) => `${formatCount(sources.get(k)?.calls ?? 0)} ${label}`)
          .join(", ")}
        . Un coût est exact une fois vérifié auprès d'OpenRouter, quelques minutes après l'appel.
      </p>
      {days.length === 0 ? (
        <p className="empty">Pas encore de relevé d'OpenRouter : le premier arrive dans l'heure.</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Jour (UTC)</th>
                <th>OpenRouter</th>
                <th>Comptés</th>
                <th>Écart</th>
                <th>Sans coût</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <td>
                    {dayLabel(d.day)}
                    {d.open && " (en cours)"}
                  </td>
                  <td>{usd(d.openrouterUsd) || "0 $"}</td>
                  <td>{usd(d.countedUsd) || "0 $"}</td>
                  <td>{signed(d.openrouterUsd - d.countedUsd)}</td>
                  <td>{d.unknown}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export type SystemTab = "costs" | "versions";

export function System({ tab, viewer }: { tab: SystemTab; viewer?: Viewer | null }) {
  const { data } = useQuery({ queryKey: ["systeme"], queryFn: () => getJson<SystemView>("/api/systeme"), refetchInterval: 120_000, enabled: tab === "costs" });
  if (tab === "versions") return <Versions />;
  return (
    <main className="page cascade">
      <h1 className="page-title">Coûts et tokens</h1>
      {!data ? <div aria-busy="true" /> : <Costs data={data} isAdmin={viewer?.isAdmin ?? false} />}
    </main>
  );
}
