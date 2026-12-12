import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getJson, type ActionEntry, type ErrorGroup, type LearnedEntry, type ReplyEntry, type TriageDetails, type TriageView } from "../api.ts";
import { reliability, signed, stamp } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Marks } from "../components/Cabinet.tsx";
import { Tape } from "../components/Console.tsx";
import { Meter } from "../components/Meter.tsx";
import { Face } from "../components/Sprite.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { SourceSheet } from "../components/Source.tsx";
import { clock, dayMonth, ms, TIME_ZONE, tokens, usd, when } from "../format.ts";
import { code } from "./Dossier.tsx";

const OUTCOMES = {
  replied: { label: "RÉPONDU", color: "var(--green)", tilt: -2 },
  reacted: { label: "RÉACTION", color: "var(--blue)", tilt: 2 },
  silent: { label: "SILENCE", color: "var(--muted)", tilt: 2 },
  offline: { label: "HORS LIGNE", color: "var(--red-soft)", tilt: -3 },
};

const STATUS = {
  done: { label: "FAIT", color: "var(--green)" },
  refused: { label: "REFUSÉ", color: "var(--yellow)" },
  failed: { label: "ÉCHOUÉ", color: "var(--red-soft)" },
  undone: { label: "ANNULÉ", color: "var(--muted)" },
};

const TOOLS: Record<string, string> = {
  createChannel: "créer un salon",
  renameChannel: "renommer un salon",
  renameMember: "changer un pseudo",
  setRole: "donner ou retirer un rôle",
  pinMessage: "épingler un message",
  createThread: "ouvrir un fil",
  createPoll: "lancer un sondage",
};

/** How each step of a reply reads in the journal. */
const STEP_NAMES: Record<string, string> = {
  sendReply: "Réponse envoyée",
  sendMessage: "Message envoyé",
  addReaction: "Réaction",
  staySilent: "Silence",
  readChannel: "Relu un salon",
  findMember: "Cherché un membre",
  myFacts: "Relu son dossier",
  forgetMyFacts: "Retiré des fragments",
  correctMyFact: "Corrigé un fragment",
  noteFeedback: "Noté un retour",
  setMyPreference: "Noté une préférence",
  createSkill: "Créé une skill",
  deleteSkill: "Supprimé une skill",
  listSkills: "Listé les skills",
};

const IGNORED: Record<string, string> = {
  outside_agents: "hors AGENTS, pas de mention",
  foreign_bot: "un bot qui n'est pas une IA",
  not_listened: "salon non écouté",
  paused: "pendant une pause",
  opted_out: "membre hors archives",
  trivial: "rien à répondre (emoji seul…)",
  observer_mode: "spontanéité à 0",
  bot_loop: "trop de réponses d'affilée à des bots",
};

const TASKS: Record<string, string> = { triage: "tri", reply: "réponse", analysis: "analyse", reflection: "réflexion" };

function detail(params: Record<string, unknown>): string {
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return [text(params.name), text(params.role), text(params.nickname), text(params.question)].filter(Boolean).join(" · ");
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="block">
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

function Tech({ items }: { items: [string, string][] }) {
  return (
    <div className="kv">
      {items.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

function Reply({ r }: { r: ReplyEntry }) {
  const o = OUTCOMES[r.outcome];
  const u = r.usage;
  const d = r.details;
  const triggered = r.reason ?? d?.triage?.reason ?? null;
  const reaction = d?.steps?.find((s) => s.tool === "addReaction")?.summary;
  // The context repeats the message and the people already shown: keep only what adds something.
  const context = (d?.context ?? []).filter((c) => !c.startsWith("Skills appliquées") && !/: (affinité|aucune relation)/.test(c) && !(r.content && c.includes(r.content)));
  const people = d?.people ?? [];
  const voice = r.voice;
  return (
    <li className="panel px-dim exchange appear">
      <header className="exchange-head">
        <span className="stamp" style={{ color: o.color, transform: `rotate(${String(o.tilt)}deg)` }}>
          {voice && r.outcome === "replied" ? "ACCUEILLI" : o.label}
        </span>
        <span className="meta strong">
          {voice ? `vocal ${r.channelName?.replace(/^🔊 /, "") ?? "?"}` : r.isDm ? "message privé" : `#${r.channelName ?? "?"}`} · {when(r.createdAt)}
        </span>
        {r.link && (
          <a className="push-right small" href={r.link} target="_blank" rel="noreferrer noopener">
            {voice ? "Ouvrir le salon ↗" : "Voir sur Discord ↗"}
          </a>
        )}
      </header>
      <div className="exchange-talk">
        {voice && (
          <div className="said them">
            <Avatar id={r.authorId} name={r.authorName} hash={r.authorAvatar} size={32} />
            <div className="said-box small-box">
              <span className="said-who">
                {r.authorName} <time>{clock(r.createdAt, TIME_ZONE)}</time>
              </span>
              <p className="soft">arrive en vocal</p>
            </div>
          </div>
        )}
        {r.content && (
          <div className="said them">
            <Avatar id={r.authorId} name={r.authorName} hash={r.authorAvatar} size={32} />
            <div className="said-box">
              <span className="said-who">
                {r.authorName} <time>{clock(r.createdAt, TIME_ZONE)}</time>
              </span>
              <p>{r.content}</p>
            </div>
          </div>
        )}
        {d?.sent ? (
          <div className="said self">
            <div className="said-box">
              <span className="said-who">{voice ? "ARCHIVE-9, à voix haute" : "ARCHIVE-9"}</span>
              <p>{d.sent}</p>
            </div>
            <Face cell={3} />
          </div>
        ) : reaction ? (
          <div className="said self">
            <div className="said-box small-box">
              <span className="said-who">ARCHIVE-9 a réagi</span>
              <p className="emoji">{reaction}</p>
            </div>
            <Face cell={3} mood="amused" />
          </div>
        ) : (
          <p className="said-silence">Je n'ai rien dit.</p>
        )}
      </div>
      {triggered && (
        <p className="exchange-why">
          <span className="label small">Pourquoi</span> {triggered}
        </p>
      )}
      {(people.length > 0 || (d?.skills?.length ?? 0) > 0 || d?.memory) && (
        <div className="exchange-mind">
          <span className="label small">En tête</span>
          {people.map((p) => (
            <Link key={p.id} to={`/dossiers/${p.id}`} className="mind-chip">
              <Avatar id={p.id} name={p.name} hash={p.avatar} size={20} />
              {p.name}
              {p.affinity !== null ? (
                <>
                  <span className="aff">aff. {signed(p.affinity)}</span>
                  <span className="trust">conf. {p.trust ?? 50}</span>
                </>
              ) : (
                <span className="meta">inconnu</span>
              )}
            </Link>
          ))}
          {d?.skills?.map((s) => (
            <Link key={s} to={`/skills?q=${encodeURIComponent(s)}`} className="mind-chip skill">
              {s}
            </Link>
          ))}
          {d?.memory && <span className="mind-chip plain-chip">{d.memory.messages === 0 ? "rien d'autre ces 6 h" : `${String(d.memory.messages)} messages ailleurs · ${d.memory.places.join(", ")}`}</span>}
        </div>
      )}
      <details className="fold">
        <summary>Détails</summary>
        <div className="exchange-details">
          <Block label="Mon raisonnement">
            <p className="reasoning">{d?.reasoning ?? "Mon modèle ne m'a pas donné son raisonnement cette fois."}</p>
          </Block>
          {d?.steps && d.steps.length > 0 && (
            <Block label="Ce que j'ai fait">
              <ol className="steps">
                {d.steps.map((s, i) => (
                  <li key={i}>
                    <span className="step-n">{i + 1}</span>
                    <span>
                      <b>{STEP_NAMES[s.tool] ?? s.tool}</b> {s.tool === "addReaction" ? <span className="emoji">{s.summary}</span> : s.tool.startsWith("send") ? "" : <span className="meta">· {s.summary}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </Block>
          )}
          {context.length > 0 && (
            <Block label="Le contexte">
              <pre className="transcript">{context.join("\n")}</pre>
            </Block>
          )}
          {d?.memory && (
            <Block label="Mon humeur à ce moment">
              <p>{d.memory.mood}</p>
            </Block>
          )}
          {u && (
            <Block label="Technique">
              <Tech
                items={[
                  ["modèle", u.model ?? "?"],
                  ["fournisseur", u.provider ?? "?"],
                  ["tokens", `${tokens(u.inputTokens)} → ${tokens(u.outputTokens)}`],
                  ["raisonnement", `${tokens(u.reasoningTokens)} tokens`],
                  ["coût", u.costUsd > 0 ? usd(u.costUsd) : "gratuit"],
                  ["durée", ms(u.durationMs)],
                  ["appels", String(u.calls)],
                  ["noyau", u.version ?? "?"],
                  ["secours", u.fallbackReason ? `oui · ${u.fallbackReason}` : "non"],
                ]}
              />
            </Block>
          )}
        </div>
      </details>
    </li>
  );
}

/** Where a fragment came from, in one line: the words, who, where, when. */
function sourceLine(e: Extract<LearnedEntry, { kind: "fact" | "correction" }>): string {
  const s = e.source;
  if (!s) return `Déduit à l'analyse ${when(e.at)}.`;
  const where = s.channelName ? `#${s.channelName}` : "message privé";
  const words = s.content ? `« ${s.content} » ` : "";
  return `${words}— ${s.author ?? "quelqu'un"}, ${where}${s.at ? `, ${when(s.at)}` : ""}`;
}

function Learned({ e, onSource }: { e: LearnedEntry; onSource: (id: string) => void }) {
  if (e.kind === "drawer") {
    return (
      <li>
        <Link to={`/archives?q=${encodeURIComponent(`tiroir:${e.category.key}`)}`} className="drawer-front" style={{ ["--cc" as string]: e.category.color }}>
          <span className="drawer-plate">{e.category.label}</span>
          <span className="ink-meta">nouveau tiroir · {e.count} fragments rangés</span>
          <p>{e.reason ?? "Plusieurs fragments partageaient ce thème."}</p>
          <span className="drawer-handle" aria-hidden="true" />
        </Link>
      </li>
    );
  }
  if (e.kind === "removal") {
    return (
      <li className="index-card learned-card" style={{ ["--cc" as string]: "#8a2a33" }}>
        <span className="tab">RETIRÉ</span>
        <div className="card-top">
          <Link to={`/dossiers/${e.memberId}`} className="card-who">
            <Avatar id={e.memberId} name={e.name} hash={e.avatar} size={22} />
            {e.name}
          </Link>
          <span className="stamp" style={{ color: "#b3202f", transform: "rotate(-6deg)" }}>
            RETIRÉ
          </span>
        </div>
        <p className="struck">{e.content}</p>
        <span className="ink-meta">
          {e.reason} Par {e.by ?? e.name} sur {e.via === "site" ? "le site" : "Discord"}.
        </span>
      </li>
    );
  }
  const s = stamp(e.nature, e.reporter);
  const lit = reliability(e.confidence);
  return (
    <li className="index-card learned-card" style={{ ["--cc" as string]: e.category.color }}>
      <Link to={`/dossiers/${e.memberId}?fragment=${e.factId}`} className="card-stretch" aria-label={`Ouvrir ${code(e.number)} dans le dossier de ${e.name}`} />
      <span className="tab">
        {e.category.label} · {code(e.number)}
      </span>
      <div className="card-top">
        <Link to={`/dossiers/${e.memberId}`} className="card-who">
          <Avatar id={e.memberId} name={e.name} hash={e.avatar} size={22} />
          {e.name}
        </Link>
        {e.kind === "correction" ? (
          <span className="stamp" style={{ color: "#8a6100", transform: "rotate(-4deg)" }}>
            CORRIGÉ
          </span>
        ) : (
          <span className={s.dashed ? "stamp dashed" : "stamp"} style={{ color: s.ink, transform: `rotate(${String(s.tilt)}deg)` }}>
            {s.text}
          </span>
        )}
      </div>
      <p>{e.content}</p>
      {e.correction && (
        <span className="ink-meta">
          <span className="struck">{e.correction.before}</span> · {e.correction.reason} ({e.correction.by ?? e.name}, {e.correction.source === "site" ? "site" : "Discord"})
        </span>
      )}
      {!e.correction && <span className="ink-meta source-line">{sourceLine(e)}</span>}
      <div className="card-actions">
        <Marks lit={lit} label={`fiabilité ${String(lit)} sur 5`} />
        {!e.current && <span className="ink-label">remplacé depuis</span>}
        {e.source?.messageId && (
          <button type="button" className="card-action" onClick={() => { onSource(e.source?.messageId ?? ""); }}>
            source
          </button>
        )}
      </div>
    </li>
  );
}

/** Aujourd'hui, Hier, or the date: a heading per day. */
function dayOf(iso: string): string {
  const key = (t: number) => new Date(t).toLocaleDateString("fr-CA", { timeZone: TIME_ZONE });
  const k = key(new Date(iso).getTime());
  if (k === key(Date.now())) return "Aujourd'hui";
  if (k === key(Date.now() - 86_400_000)) return "Hier";
  return `Le ${dayMonth(iso)}`;
}

function byDay<T extends { at: string }>(items: T[]): [string, T[]][] {
  const days = new Map<string, T[]>();
  for (const item of items) {
    const label = dayOf(item.at);
    days.set(label, [...(days.get(label) ?? []), item]);
  }
  return [...days];
}

const ACTION_INKS = { done: "#1f7a4d", refused: "#8a6100", failed: "#b3202f", undone: "#4f5662" };

function TriageSheet({ row, onClose }: { row: TriageView["rows"][number]; onClose: () => void }) {
  const t: TriageDetails | undefined = row.details?.triage;
  return (
    <Sheet title={`Décision du tri · ${when(row.createdAt)}`} onClose={onClose} wide>
      {!t ? (
        <Block label="Ce qui s'est passé">
          <p>
            Message de {row.authorName} {row.isDm ? "en privé" : `dans #${row.channelName ?? "?"}`}. Le code l'a écarté avant tout modèle : {IGNORED[row.reason ?? ""] ?? row.reason}.
          </p>
        </Block>
      ) : t.failed ? (
        <>
          <Block label="Ce que le tri devait lire">
            <pre className="transcript">{t.transcript}</pre>
          </Block>
          <Block label="Ce qui a planté">
            <p>Aucun modèle n'a pu juger ces messages : je n'ai rien dit, faute de tri.</p>
            <pre className="transcript">{t.failed.split(" · ").join("\n")}</pre>
          </Block>
        </>
      ) : (
        <>
          <Block label="Ce que le tri a lu">
            <pre className="transcript">{t.transcript}</pre>
          </Block>
          <Block label="Sa réponse">
            <Tech
              items={[
                ["adressé à moi", t.addressed ? "oui" : "non"],
                ["intérêt", `${String(t.interest)}/10`],
                ["raison", t.reason],
                ["décision", row.outcome === "silent" ? "je me tais" : row.outcome === "ignored" ? "ignoré" : "je réponds"],
              ]}
            />
          </Block>
          <Block label="Son raisonnement">
            <p className="reasoning">{t.reasoning ?? "Ce modèle n'a pas donné son raisonnement."}</p>
          </Block>
          <Block label="Technique">
            <Tech
              items={[
                ["modèle", t.model ?? "?"],
                ["secours", t.fallbackReason ? `oui · ${t.fallbackReason}` : "non"],
                ["tokens", t.inputTokens !== null ? `${tokens(t.inputTokens)} → ${tokens(t.outputTokens ?? 0)}` : "?"],
                ["durée", ms(t.durationMs)],
              ]}
            />
          </Block>
        </>
      )}
    </Sheet>
  );
}

function ErrorSheet({ group, onClose }: { group: ErrorGroup; onClose: () => void }) {
  return (
    <Sheet title={`${TASKS[group.task] ?? group.task} · ${String(group.attempts.length)} échec${group.attempts.length > 1 ? "s" : ""}`} onClose={onClose} wide>
      <Block label="Tentatives">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Heure</th>
                <th>Modèle</th>
                <th>Fournisseur</th>
                <th>Durée</th>
                <th>Tokens</th>
                <th>Résultat</th>
              </tr>
            </thead>
            <tbody>
              {group.attempts.map((a, i) => (
                <tr key={i}>
                  <td>{when(a.createdAt)}</td>
                  <td>{a.servedModel ?? a.model}</td>
                  <td>{a.provider}</td>
                  <td>{ms(a.durationMs)}</td>
                  <td>
                    {tokens(a.inputTokens)} → {tokens(a.outputTokens)}
                  </td>
                  <td style={{ color: "var(--red-soft)" }}>{a.status === "rate_limited" ? "limite atteinte" : "erreur"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Block>
      <Block label="Message d'erreur">
        <pre className="transcript">{group.attempts.map((a) => a.error ?? "(sans message)").filter((v, i, all) => all.indexOf(v) === i).join("\n")}</pre>
      </Block>
      <Block label="Ce qui a suivi">
        <p>
          {group.next
            ? `${when(group.next.createdAt)} : ${TASKS[group.next.task] ?? group.next.task} réussie avec ${group.next.servedModel ?? group.next.model}${group.next.detail ? ` (${group.next.detail})` : ""}.`
            : "Pas encore de réussite depuis."}
        </p>
      </Block>
    </Sheet>
  );
}

export type JournalTab = "replies" | "learned" | "actions" | "triage" | "errors";

/** One part of the journal. Système shows the triage and the errors with the same code. */
export function JournalView({ tab }: { tab: JournalTab }) {
  const [source, setSource] = useState<string | null>(null);
  const [triage, setTriage] = useState<TriageView["rows"][number] | null>(null);
  const [error, setError] = useState<ErrorGroup | null>(null);
  const [errorTask, setErrorTask] = useState<string>("all");
  const query = <T,>(name: JournalTab) => ({ queryKey: ["journal", name], queryFn: () => getJson<T>(`/api/journal/${name}`), enabled: tab === name, refetchInterval: 60_000 });
  const replies = useQuery(query<ReplyEntry[]>("replies"));
  const learned = useQuery(query<LearnedEntry[]>("learned"));
  const actions = useQuery(query<ActionEntry[]>("actions"));
  const triageData = useQuery(query<TriageView>("triage"));
  const errors = useQuery(query<ErrorGroup[]>("errors"));
  const errorList = (errors.data ?? []).filter((g) => errorTask === "all" || g.task === errorTask);

  return (
    <>

      {tab === "replies" &&
        (replies.data?.length === 0 ? (
          <p className="empty">Aucune réponse enregistrée pour l'instant.</p>
        ) : (
          <ol className="plain stack-16">{replies.data?.map((r) => <Reply key={r.id} r={r} />)}</ol>
        ))}

      {tab === "learned" &&
        (learned.data?.length === 0 ? (
          <p className="empty">Rien appris ces derniers temps.</p>
        ) : (
          <div className="stack-32">
            {byDay(learned.data ?? []).map(([day, items]) => (
              <section key={day} className="warm-block" aria-label={day}>
                <h2 className="day-head">{day}</h2>
                <ul className="plain learned-grid">
                  {items.map((e, i) => (
                    <Learned key={i} e={e} onSource={setSource} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ))}

      {tab === "actions" &&
        (actions.data?.length === 0 ? (
          <p className="empty">Je n'ai encore touché à rien.</p>
        ) : (
          <div className="ledger">
            <table className="data">
              <thead>
                <tr>
                  <th>Quand</th>
                  <th>Résultat</th>
                  <th>Action</th>
                  <th>Demandé par</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {actions.data?.map((a) => {
                  const status = STATUS[a.status];
                  return (
                    <tr key={a.id}>
                      <td>{when(a.createdAt)}</td>
                      <td>
                        <span className="ink-stamp" style={{ color: ACTION_INKS[a.status] }}>
                          {status.label}
                        </span>
                      </td>
                      <td className="wrap">
                        <b>{TOOLS[a.tool] ?? a.tool}</b>
                        {detail(a.params) ? ` · ${detail(a.params)}` : ""}
                      </td>
                      <td>{a.requestedBy ?? "moi-même"}</td>
                      <td className="wrap">{a.refusalReason ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "triage" && triageData.data && (
        <div className="console">
          <section className="console-unit" aria-labelledby="t-day">
            <Tape id="t-day" red>
              Mes décisions · 24 h
            </Tape>
            <div className="instruments four">
              {(
                [
                  ["Décisions", triageData.data.counts.total, ""],
                  ["Répondu", triageData.data.counts.replied, "green"],
                  ["Resté silencieux", triageData.data.counts.silent, "blue"],
                  ["Ignoré sans tri", triageData.data.counts.ignored, "dim"],
                ] as const
              ).map(([l, v, tone]) => (
                <div key={l} className="instrument">
                  <span className="label small">{l}</span>
                  <b className={`lcd ${tone}`}>{v}</b>
                </div>
              ))}
            </div>
            {triageData.data.ignored.length > 0 && (
              <Meter
                total={triageData.data.counts.ignored}
                unit={String}
                parts={triageData.data.ignored.map((g, i) => ({ label: `ignoré : ${IGNORED[g.reason ?? ""] ?? g.reason ?? "?"}`, value: g.n, color: ["var(--edge)", "var(--purple)", "var(--yellow)", "var(--blue)"][i % 4] ?? "var(--edge)" }))}
              />
            )}
          </section>
          <section className="console-unit" aria-labelledby="t-rows">
            <div className="section-head unit-head">
              <Tape id="t-rows">Le détail</Tape>
              <span className="meta push-right">clique une ligne pour voir ce que le tri a lu</span>
            </div>
            <div className="table-wrap scroll-box tall">
              <table className="data clickable">
                <thead>
                  <tr>
                    <th>Heure</th>
                    <th>Salon</th>
                    <th>De</th>
                    <th>Décision</th>
                    <th>Intérêt</th>
                    <th>Modèle</th>
                    <th>Raison</th>
                  </tr>
                </thead>
                <tbody>
                  {triageData.data.rows.map((r) => {
                    const t = r.details?.triage;
                    return (
                      <tr
                        key={r.id}
                        tabIndex={0}
                        onClick={() => {
                          setTriage(r);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") setTriage(r);
                        }}
                      >
                        <td>{when(r.createdAt)}</td>
                        <td>{r.isDm ? "MP" : `#${r.channelName ?? "?"}`}</td>
                        <td>{r.authorName}</td>
                        <td>
                          {t?.failed ? (
                            <span className="decision failed">tri en panne</span>
                          ) : (
                            <span className={`decision ${r.outcome}`}>{r.outcome === "ignored" ? "ignoré" : r.outcome === "silent" ? "se tait" : "répond"}</span>
                          )}
                        </td>
                        <td>
                          {t && !t.failed ? (
                            <span className="interest" aria-label={`${String(t.interest)} sur 10`}>
                              {Array.from({ length: 10 }, (_, i) => (
                                <i key={i} className={i < t.interest ? "on" : undefined} />
                              ))}
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td style={t?.fallbackReason ? { color: "var(--yellow)" } : undefined}>{t ? `${t.fallbackReason ? "secours · " : ""}${t.model ?? "?"}` : "aucun"}</td>
                        <td className="wrap">{t?.reason ?? IGNORED[r.reason ?? ""] ?? r.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="meta">Quand le modèle principal flanche, ou que le budget du jour du tri est atteint, le tri passe par son modèle de secours, affiché en jaune. Les mentions @ ne passent jamais par le tri.</p>
          </section>
        </div>
      )}

      {tab === "errors" && (
        <div className="console">
          <section className="console-unit" aria-labelledby="x-head">
            <div className="section-head unit-head">
              <Tape id="x-head" red>
                Ce qui a planté · 48 h
              </Tape>
              <span className="incident-tally">
                <span className="lamp small off" aria-hidden="true" /> {errorList.filter((g) => !g.next).length} en cours
                <span className="lamp small" aria-hidden="true" /> {errorList.filter((g) => g.next).length} résolues
              </span>
              <div className="chips push-right" role="group" aria-label="Quelle tâche">
                {["all", "analysis", "reply", "triage", "reflection"].map((k) => (
                  <button key={k} type="button" className={`chip${errorTask === k ? " on" : ""}`} aria-pressed={errorTask === k} onClick={() => { setErrorTask(k); }}>
                    {k === "all" ? "tout" : TASKS[k]}
                  </button>
                ))}
              </div>
            </div>
            {errorList.length === 0 && <p className="empty">Aucune erreur. Pour une fois.</p>}
          </section>
          {errorList.map((g, i) => (
            <section key={i} className={`console-unit w3 incident${g.next ? "" : " open"}`} aria-label={`Incident ${TASKS[g.task] ?? g.task}`}>
              <div className="incident-head">
                <span className={`lamp small${g.next ? "" : " off"}`} aria-hidden="true" />
                <b>{g.next ? "RÉSOLUE" : "EN COURS"}</b>
                <span className="chip">{TASKS[g.task] ?? g.task}</span>
                <span className="chip">×{g.attempts.length}</span>
                <span className="meta push-right">{g.from === g.to ? when(g.from) : `${when(g.from)} → ${clock(g.to, TIME_ZONE)}`}</span>
              </div>
              <span className="meta">{g.model}</span>
              <Block label="Cause">
                <p>{g.attempts[0]?.status === "rate_limited" ? "Limite de requêtes du fournisseur atteinte." : (g.attempts[0]?.error ?? "Sans message")}</p>
              </Block>
              <Block label="Ce qui a suivi">
                <p>{g.next ? `Réussie ${when(g.next.createdAt)} avec ${g.next.servedModel ?? g.next.model}.` : "Pas encore de réussite depuis."}</p>
              </Block>
              <div className="push-bottom">
                <button type="button" className="button-ghost small" onClick={() => { setError(g); }}>
                  Voir le détail
                </button>
              </div>
            </section>
          ))}
        </div>
      )}

      {source && (
        <SourceSheet
          messageId={source}
          title="La source"
          onClose={() => {
            setSource(null);
          }}
        />
      )}
      {triage && (
        <TriageSheet
          row={triage}
          onClose={() => {
            setTriage(null);
          }}
        />
      )}
      {error && (
        <ErrorSheet
          group={error}
          onClose={() => {
            setError(null);
          }}
        />
      )}
    </>
  );
}

export function Journal({ tab }: { tab: "replies" | "learned" | "actions" }) {
  return (
    <main className="page">
      <h1 className="page-title">Tout ce que j'ai fait</h1>
      <JournalView tab={tab} />
    </main>
  );
}
