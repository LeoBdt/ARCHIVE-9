import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getJson, type Release, type SystemView } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Tape } from "../components/Console.tsx";
import { LineChart, StackedBars } from "../components/Charts.tsx";
import { SiteIcon, Sprite } from "../components/Sprite.tsx";
import { JournalView } from "./Journal.tsx";
import { ms, tokens, usd, when } from "../format.ts";

const REPO = "https://github.com/LeoBdt/ARCHIVE-9/commit/";
const TASKS: [string, string, string][] = [
  ["reply", "réponse", "var(--text)"],
  ["analysis", "analyse", "var(--green)"],
  ["reflection", "réflexion", "var(--purple)"],
  ["triage", "tri", "var(--blue)"],
];
const TASK_NAMES = Object.fromEntries(TASKS.map(([k, l]) => [k, l]));
type Range = 1 | 7 | 30;

function lastDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(new Date(Date.now() - i * 24 * 60 * 60_000).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }));
  return days;
}

function Costs({ data }: { data: SystemView }) {
  const [range, setRange] = useState<Range>(30);
  const days = lastDays(range === 1 ? 2 : range);
  const rows = data.daily.filter((d) => days.includes(d.day));
  const sum = (pick: (r: SystemView["daily"][number]) => number) => rows.reduce((a, r) => a + pick(r), 0);
  const month = data.daily.reduce((a, r) => a + r.costUsd, 0);
  const daysWithData = new Set(data.daily.map((d) => d.day)).size || 1;
  const budgetShare = Math.min(1, data.last24.replyCostUsd / Math.max(0.0001, data.replyBudgetUsd));
  const perDay = days.map((day) => ({ day, values: TASKS.map(([k]) => rows.find((r) => r.day === day && r.task === k)?.costUsd ?? 0) }));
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
        <div className="instruments">
          <div className="instrument">
            <span className="label small">24 h</span>
            <b className="lcd">{usd(data.last24.costUsd)}</b>
            <span className="meta">{data.last24.calls} appels</span>
          </div>
          <div className="instrument">
            <span className="label small">{range === 1 ? "2 derniers jours" : `${String(range)} jours`}</span>
            <b className="lcd">{usd(sum((r) => r.costUsd))}</b>
            <span className="meta">≈ {usd((month / daysWithData) * 30)} sur un mois</span>
          </div>
          <div className="instrument">
            <span className="label small">Tokens</span>
            <b className="lcd blue">{tokens(sum((r) => r.inputTokens + r.outputTokens))}</b>
            <span className="meta">
              entrée {tokens(sum((r) => r.inputTokens))} · sortie {tokens(sum((r) => r.outputTokens))}
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Budget des réponses · 24 h</span>
            <b className="lcd">
              {usd(data.last24.replyCostUsd)} <small>/ {usd(data.replyBudgetUsd)}</small>
            </b>
            <span className="gauge-bar small" aria-label={`${String(Math.round(budgetShare * 100))} % du budget`}>
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} className={i < Math.round(budgetShare * 10) ? (budgetShare > 0.8 ? "on hot" : "on") : undefined} />
              ))}
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Erreurs 24 h</span>
            <b className="lcd">
              <span className={`lamp small${lamp}`} aria-hidden="true" /> {`${(errRate * 100).toFixed(1).replace(".", ",")} %`}
            </b>
            <span className="meta">
              {data.last24.errors} sur {data.last24.calls} · <Link to="/systeme/erreurs">le détail</Link>
            </span>
          </div>
          <div className="instrument">
            <span className="label small">Temps de réponse</span>
            <b className="lcd green">{ms(data.speed.median)}</b>
            <span className="meta">médiane · 95 % sous {ms(data.speed.p95)}</span>
          </div>
        </div>
      </section>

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
          </span>
        </div>
        <div className="screen-box">
          <StackedBars days={perDay} parts={TASKS.map(([, label, color]) => ({ label, color }))} format={usd} label="Dépense par jour et par tâche" />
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

      <section className="console-unit" aria-labelledby="c-models">
        <Tape id="c-models">Par modèle · 30 jours</Tape>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Tâche</th>
                <th>Modèle</th>
                <th>Appels</th>
                <th>Entrée</th>
                <th>Sortie</th>
                <th>Coût</th>
                <th>Médiane</th>
                <th>Erreurs</th>
                <th>Secours</th>
              </tr>
            </thead>
            <tbody>
              {data.byModel.map((m) => (
                <tr key={`${m.task}-${m.model}`}>
                  <td>
                    <span className="task-dot" style={{ background: TASKS.find(([k]) => k === m.task)?.[2] ?? "var(--faint)" }} />
                    {TASK_NAMES[m.task] ?? m.task}
                  </td>
                  <td className="wrap">
                    {m.model}
                    {m.served && m.served.length > 0 && <span className="meta"> · a servi : {m.served.slice(0, 4).join(", ")}</span>}
                  </td>
                  <td>{m.calls}</td>
                  <td>{tokens(m.inputTokens)}</td>
                  <td>{tokens(m.outputTokens)}</td>
                  <td>{m.costUsd > 0 ? usd(m.costUsd) : "gratuit"}</td>
                  <td>{ms(m.medianMs)}</td>
                  <td>{m.calls ? `${((m.errors / m.calls) * 100).toFixed(1).replace(".", ",")} %` : "-"}</td>
                  <td>{m.fallbacks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ReleaseCard({ title, id, current, previous, icon, label }: { title: string; id: string; current: Release | undefined; previous: Release | undefined; icon: React.ReactNode; label: string }) {
  return (
    <section className="console-unit w3 release" aria-labelledby={id}>
      <div className="release-head">
        <span className="release-icon">{icon}</span>
        <div className="stack-8">
          <Tape id={id}>{title}</Tape>
          <b className="lcd">{current ? label : "?"}</b>
          {current && (
            <span className="meta">
              <a href={`${REPO}${current.sha}`} target="_blank" rel="noreferrer noopener">
                {current.sha.slice(0, 7)}
              </a>{" "}
              · {when(current.createdAt)}
            </span>
          )}
        </div>
      </div>
      {!current ? (
        <p className="empty">Le journal des versions commence à la prochaine mise à jour.</p>
      ) : (
        <div className="release-notes">
          <span className="receipt-head">NOTES DE VERSION · {label}</span>
          {current.comment && <p className="release-comment">« {current.comment} »</p>}
          <ul className="plain">
            {current.items.map((item, i) => (
              <li key={i}>
                <span>{item.text}</span>
                <a href={`${REPO}${item.sha}`} target="_blank" rel="noreferrer noopener">
                  {item.sha}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {previous && (
        <details className="fold">
          <summary>
            Avant : {previous.label} · {when(previous.createdAt)}
          </summary>
          <div>
            <ul className="changes small">
              {previous.items.slice(0, 6).map((item, i) => (
                <li key={i}>{item.text}</li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </section>
  );
}

export type SystemTab = "costs" | "triage" | "errors" | "versions";

export function System({ tab }: { tab: SystemTab }) {
  const { data } = useQuery({ queryKey: ["systeme"], queryFn: () => getJson<SystemView>("/api/systeme"), refetchInterval: 120_000, enabled: tab === "costs" || tab === "versions" });
  return (
    <main className="page cascade">
      <h1 className="page-title">Système</h1>
      {tab === "triage" || tab === "errors" ? (
        <JournalView tab={tab} />
      ) : !data ? (
        <div aria-busy="true" />
      ) : tab === "costs" ? (
        <Costs data={data} />
      ) : (
        <div className="console">
          <ReleaseCard title="Le noyau" id="v-core" label={data.releases.core[0]?.label ?? data.version?.label.split(" ")[0] ?? "?"} current={data.releases.core[0]} previous={data.releases.core[1]} icon={<Sprite cell={5} still={false} />} />
          <ReleaseCard title="Le site" id="v-site" label={data.releases.site[0]?.label ?? "?"} current={data.releases.site[0]} previous={data.releases.site[1]} icon={<SiteIcon cell={5} />} />
        </div>
      )}
    </main>
  );
}
