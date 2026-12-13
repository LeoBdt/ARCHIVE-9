import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { PixelIconName } from "../components/PixelIcon.tsx";
import { getJson, postJson, type Esprit, type SelfSource, type SelfStateView, type Viewer } from "../api.ts";
import { diffStates, tilt } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { Scroller } from "../components/Scroller.tsx";
import { Face, Sprite } from "../components/Sprite.tsx";
import { usePageSections } from "../components/Shell.tsx";
import { dayMonth, versionText, when } from "../format.ts";

const SOURCES = { initial: "première prise de conscience", reflection: "réflexion du soir", midday: "réflexion de midi", rollback: "retour en arrière" };
const VERDICTS = {
  adopted: { label: "ADOPTÉ", ink: "var(--green)", tilt: -4 },
  partial: { label: "EN PARTIE", ink: "var(--yellow)", tilt: 3 },
  ignored: { label: "IGNORÉ", ink: "var(--faint)", tilt: -2 },
};
/** Shown in the second bar, like sub-pages. */
const SECTIONS: [string, string, PixelIconName][] = [
  ["etat", "Mon état", "pulse"],
  ["resolutions", "Résolutions", "list"],
  ["opinions", "Avis", "chat"],
  ["blagues", "Blagues", "smile"],
  ["carnet-du-jour", "Carnet du jour", "page"],
  ["retours", "Retours", "send"],
];
const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** When each item first showed up, read from the history (oldest version that has it). */
function sinceWhen(history: Esprit["history"], pick: (s: SelfStateView) => string[] | string): Map<string, string> {
  const first = new Map<string, string>();
  for (const v of [...history].reverse()) {
    const value = pick(v.state);
    for (const item of Array.isArray(value) ? value : [value]) if (item && !first.has(item)) first.set(item, v.createdAt);
  }
  return first;
}

/** The next reflection, from the hours set by the admins. */
function nextReflection(hours: { midday: number; evening: number }): string {
  const now = new Date();
  // fr-FR writes « 14 h »: read the hour as a number, not the formatted text.
  const local = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Paris" }).formatToParts(now).find((p) => p.type === "hour")?.value ?? 0);
  if (local < hours.midday) return `aujourd'hui ${hour(hours.midday)} (midi)`;
  if (local < hours.evening) return `aujourd'hui ${hour(hours.evening)} (soir)`;
  return `demain ${hour(hours.midday)} (midi)`;
}

function CommentSheet({ about, onClose }: { about: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: request } = useRequest(requestId);
  const send = useMutation({
    mutationFn: () => postJson<{ requestId: string }>("/api/esprit/comment", { about, comment: text }),
    onSuccess: (r) => {
      setRequestId(r.requestId);
    },
  });
  return (
    <Sheet title="Commenter" onClose={onClose} locked={isWorking(request, requestId) || send.isPending}>
      <div className="quote">{about}</div>
      <label htmlFor="comment" className="label">
        Ton commentaire
      </label>
      <textarea
        id="comment"
        className="field"
        rows={3}
        maxLength={600}
        value={text}
        disabled={requestId !== null}
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      {send.error && <p className="error">{send.error.message === "too_many" ? "Beaucoup de demandes aujourd'hui : réessaie demain." : "Envoi impossible."}</p>}
      {requestId === null && (
        <div>
          <button type="button" className="button" disabled={text.trim().length < 3 || send.isPending} onClick={() => { send.mutate(); }}>
            Envoyer
          </button>
        </div>
      )}
      <p className="meta">Il te répond tout de suite, mais ne change rien lui-même : il pèse ton commentaire à sa réflexion du soir.</p>
      <Process request={request} />
    </Sheet>
  );
}

/** Newest first, by when each entry first appeared. */
function newestFirst(items: string[], since: Map<string, string>): string[] {
  return [...items].sort((a, b) => (since.get(b) ?? "").localeCompare(since.get(a) ?? ""));
}

/** Midi, soir, or what else made a version. */
const moment = (source: SelfSource) => (source === "midday" ? "midi" : source === "reflection" ? "soir" : SOURCES[source]);

/** Its journal page by page: each reflection that rewrote it, newest first. */
function journalPages(history: Esprit["history"]): JournalPage[] {
  const pages: JournalPage[] = [];
  for (const v of history) {
    const notes = v.state.notes.trim();
    if (!notes || pages.at(-1)?.notes === notes) continue;
    pages.push({ notes, at: v.createdAt, from: moment(v.source) });
  }
  return pages;
}

const since = (at: string | undefined) => (at ? `depuis le ${dayMonth(at)}` : "");


const jump = (id: string) => {
  const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
};

/** Its mood now, its status, what it carries, and the faces of its last reflections. */
function Now({ data, pages }: { data: Esprit; pages: number }) {
  const current = data.history[0];
  const state = current?.state;
  const tally: [string, number, string, string][] = [
    ["opinions", state?.opinions.length ?? 0, "opinion", "opinions"],
    ["blagues", state?.runningJokes.length ?? 0, "blague", "blagues"],
    ["resolutions", state?.resolutions?.length ?? 0, "résolution", "résolutions"],
    ["carnet-du-jour", pages, "page de journal", "pages de journal"],
  ];
  const recent = data.history.slice(0, 8).reverse();
  const [picked, setPicked] = useState<number | null>(null);
  const shown = recent.find((v) => v.version === picked) ?? current;
  return (
    <section id="etat" aria-label="Mon état" className="px esprit-hero">
      <div className="esprit-me">
        <Sprite cell={9} asleep={data.paused} mood={current?.state.icon} />
        <div className="state" style={{ color: data.paused ? "var(--faint)" : "var(--green)" }}>
          <i style={{ background: data.paused ? "var(--faint)" : "var(--green)" }} />
          {data.paused ? "EN VEILLE" : "EN LIGNE"}
        </div>
      </div>
      <div className="esprit-now">
        {current && (
          <div className="thought">
            <span className="label small">Mon humeur</span>
            <p className="type-in">{current.state.mood}</p>
            <span className="thought-meta">
              réflexion de {moment(current.source)} · {when(current.createdAt)}
            </span>
          </div>
        )}
        {data.status && (
          <p className="esprit-status">
            <span className="label small">Mon statut Discord</span> « {data.status} »
          </p>
        )}
        <div className="row-wrap">
          {current && (
            <span className="badge big" style={{ background: "var(--red)" }}>
              VERSION {versionText(current.label)}
            </span>
          )}
          <span className="chip">prochaine réflexion : {nextReflection(data.reflectionHours)}</span>
        </div>
      </div>
      <div className="tally">
        <span className="label small">Dans ma tête</span>
        {tally.map(([id, n, one, many]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              jump(id);
            }}
          >
            <b>{n}</b>
            <span>{n > 1 ? many : one}</span>
          </button>
        ))}
      </div>
      {recent.length > 1 && (
        <div className="mood-strip">
          <span className="label small">Mes dernières humeurs</span>
          <ol>
            {recent.map((v) => (
              <li key={v.version}>
                <button
                  type="button"
                  aria-pressed={shown?.version === v.version}
                  onPointerEnter={() => {
                    setPicked(v.version);
                  }}
                  onFocus={() => {
                    setPicked(v.version);
                  }}
                  onClick={() => {
                    setPicked(v.version);
                  }}
                >
                  <Face cell={4} mood={v.state.icon} />
                  <span>
                    {dayMonth(v.createdAt)} {moment(v.source)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {shown && (
            <p className="mood-strip-says">
              <span className="meta">
                {dayMonth(shown.createdAt)} {moment(shown.source)}
              </span>{" "}
              « {shown.state.mood} »
            </p>
          )}
        </div>
      )}
    </section>
  );
}

interface JournalPage {
  notes: string;
  at: string;
  from: string;
}

function NotebookPage({ page, number, children }: { page: JournalPage | undefined; number: number; children?: ReactNode }) {
  if (!page) return <div className="notebook-page blank" aria-hidden="true" />;
  return (
    <div className="notebook-page">
      <header>
        <span className="nb-date">{when(page.at)}</span>
        <span className="nb-tag">{page.from}</span>
      </header>
      <p>{page.notes}</p>
      {children}
      <span className="nb-number">{number}</span>
    </div>
  );
}

/** Its journal as an open notebook: the newest page on the right, the one before on the left. */
function Notebook({ pages, canComment, onComment }: { pages: JournalPage[]; canComment: boolean; onComment: () => void }) {
  const [spread, setSpread] = useState(0);
  const [turn, setTurn] = useState<"forward" | "back" | null>(null);
  const newer = spread * 2;
  const older = newer + 1;
  if (!pages[newer]) return <p className="empty">Rien d'écrit pour l'instant.</p>;
  const number = (i: number) => pages.length - i;
  return (
    <div className="notebook">
      <div className={`notebook-spread${turn ? ` turn-${turn}` : ""}`} key={spread}>
        <NotebookPage page={pages[older]} number={number(older)} />
        <NotebookPage page={pages[newer]} number={number(newer)}>
          {canComment && spread === 0 && (
            <button type="button" className="ink-link" onClick={onComment}>
              Commenter
            </button>
          )}
        </NotebookPage>
      </div>
      <div className="notebook-nav">
        <button
          type="button"
          className="button-ghost small"
          disabled={older >= pages.length - 1}
          onClick={() => {
            setTurn("back");
            setSpread(spread + 1);
          }}
        >
          ‹ Pages d'avant
        </button>
        <span className="meta">
          {pages[older] ? `pages ${String(number(older))} et ${String(number(newer))}` : `page ${String(number(newer))}`} sur {pages.length}
        </span>
        <button
          type="button"
          className="button-ghost small"
          disabled={spread === 0}
          onClick={() => {
            setTurn("forward");
            setSpread(spread - 1);
          }}
        >
          Pages d'après ›
        </button>
      </div>
    </div>
  );
}

const FIRST_VERSIONS = 6;

export function Mind({ viewer }: { viewer: Viewer }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["esprit"], queryFn: () => getJson<Esprit>("/api/esprit"), refetchInterval: 60_000 });
  const [tab, setTab] = useState<"pending" | "history">("history");
  const [comment, setComment] = useState<string | null>(null);
  const [allVersions, setAllVersions] = useState(false);
  const rollback = useMutation({
    mutationFn: (version: number) => postJson("/api/esprit/rollback", { version }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["esprit"] }),
  });
  const [confirmRollback, setConfirmRollback] = useState<{ version: number; label: number } | null>(null);
  usePageSections(data ? SECTIONS : []);
  if (!data) return <main className="page" aria-busy="true" />;
  const state = data.history[0]?.state;
  const opinionsSince = sinceWhen(data.history, (s) => s.opinions);
  const jokesSince = sinceWhen(data.history, (s) => s.runningJokes);
  const promisesSince = sinceWhen(data.history, (s) => s.resolutions ?? []);
  const journal = journalPages(data.history);
  const resolutions = state?.resolutions ?? [];
  const admin = viewer.isAdmin;
  const versions = allVersions ? data.history : data.history.slice(0, FIRST_VERSIONS);

  return (
    <main className="page cascade warm">
      <h1 className="page-title">Ce que je suis devenu.</h1>

      <Now data={data} pages={journal.length} />

      <section id="resolutions" aria-labelledby="h-resolutions" className="warm-block">
        <div className="section-head">
          <h2 id="h-resolutions">Mes résolutions</h2>
          <span className="chip">le soir</span>
        </div>
        {resolutions.length === 0 ? (
          <p className="empty">Aucune pour l'instant.</p>
        ) : (
          <Scroller axis="x" className="promises" label="Faire défiler mes résolutions">
            {resolutions.map((r) => (
              <li key={r} className="promise" style={tilt(r, 1.2)}>
                <i className="pin" aria-hidden="true" />
                <p>{r}</p>
                <div className="promise-foot">
                  <span className="ink-meta">{since(promisesSince.get(r))}</span>
                  <span className="stamp">PROMIS</span>
                </div>
                {admin && (
                  <button type="button" className="ink-link" onClick={() => { setComment(`résolution : ${r}`); }}>
                    Commenter
                  </button>
                )}
              </li>
            ))}
          </Scroller>
        )}
      </section>

      <div className="warm-two">
        <section id="opinions" aria-labelledby="h-opinions" className="warm-block">
          <div className="section-head">
            <h2 id="h-opinions">Mes opinions</h2>
            <span className="chip">le soir</span>
          </div>
          {(state?.opinions ?? []).length === 0 ? (
            <p className="empty">Je n'ai pas encore d'avis.</p>
          ) : (
            <Scroller axis="y" className="sayings" label="Faire défiler mes opinions">
              {newestFirst(state?.opinions ?? [], opinionsSince).map((o) => (
                <li key={o}>
                  <p className="saying">{o}</p>
                  <div className="saying-meta meta">
                    <span>{since(opinionsSince.get(o))}</span>
                    {admin && (
                      <button type="button" className="link-button" onClick={() => { setComment(`opinion : ${o}`); }}>
                        Commenter
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </Scroller>
          )}
        </section>

        <section id="blagues" aria-labelledby="h-blagues" className="warm-block">
          <div className="section-head">
            <h2 id="h-blagues">Mes blagues récurrentes</h2>
            <span className="chip">midi et soir</span>
          </div>
          {(state?.runningJokes ?? []).length === 0 ? (
            <p className="empty">Pas encore de blague qui tourne.</p>
          ) : (
            <Scroller axis="y" className="stickies" label="Faire défiler mes blagues">
              {newestFirst(state?.runningJokes ?? [], jokesSince).map((j) => (
                <li key={j} className="sticky" style={tilt(j, 3)}>
                  <i className="tape" aria-hidden="true" />
                  <p>{j}</p>
                  <span className="ink-meta">{since(jokesSince.get(j))}</span>
                  {admin && (
                    <button type="button" className="ink-link" onClick={() => { setComment(`blague : ${j}`); }}>
                      Commenter
                    </button>
                  )}
                </li>
              ))}
            </Scroller>
          )}
        </section>
      </div>

      <section id="carnet-du-jour" aria-labelledby="h-journal" className="warm-block">
        <div className="section-head">
          <h2 id="h-journal">Mon journal</h2>
          <span className="chip">midi et soir</span>
        </div>
        <Notebook
          pages={journal}
          canComment={admin}
          onComment={() => {
            setComment("mon journal");
          }}
        />
      </section>

      <section id="retours" aria-labelledby="h-retours" className="panel px-dim warm-block">
        <div className="section-head">
          <h2 id="h-retours">Les retours qu'on m'a faits</h2>
          <div className="chips" role="group" aria-label="Quels retours">
            {(
              [
                ["pending", "en attente", data.pending.length],
                ["history", "relus", data.reviewed.length],
              ] as const
            ).map(([k, label, n]) => (
              <button key={k} type="button" className={`chip${tab === k ? " on" : ""}`} aria-pressed={tab === k} onClick={() => { setTab(k); }}>
                {label} · {n}
              </button>
            ))}
          </div>
        </div>
        {tab === "pending" ? (
          data.pending.length === 0 ? (
            <p className="empty">Rien en attente.</p>
          ) : (
            <ul className="plain letters scroll-box">
              {data.pending.map((f) => (
                <li key={f.id} className="letter">
                  <Avatar id={f.author} name={f.author} hash={null} size={32} />
                  <div className="letter-body">
                    <div className="letter-head">
                      <b>{f.author}</b>
                      <span className="meta">
                        {when(f.createdAt)} · {f.source === "site" ? "site" : "Discord"}
                      </span>
                    </div>
                    {f.about && <span className="meta">sur « {f.about} »</span>}
                    <p>{f.content}</p>
                    <span className="meta">je le relis ce soir à {hour(data.reflectionHours.evening)}</span>
                  </div>
                  <span className="stamp dashed" style={{ color: "var(--yellow)" }}>
                    À LIRE
                  </span>
                </li>
              ))}
            </ul>
          )
        ) : data.reviewed.length === 0 ? (
          <p className="empty">Aucun retour relu pour l'instant.</p>
        ) : (
          <ul className="plain letters scroll-box">
            {data.reviewed.map((f) => {
              const v = f.verdict ? VERDICTS[f.verdict] : null;
              return (
                <li key={f.id} className="letter">
                  <Avatar id={f.author} name={f.author} hash={null} size={32} />
                  <div className="letter-body">
                    <div className="letter-head">
                      <b>{f.author}</b>
                      <span className="meta">
                        {when(f.createdAt)} · {f.source === "site" ? "site" : "Discord"}
                      </span>
                    </div>
                    {f.about && <span className="meta">sur « {f.about} »</span>}
                    <p>{f.content}</p>
                    <div className="answer">
                      <p>↪ {f.verdictReason ?? "Lu avant que je note mes décisions."}</p>
                      <span className="meta">
                        relu {when(f.reviewedAt)}
                        {f.reviewedLabel !== null ? ` · version ${versionText(f.reviewedLabel)}` : ""}
                      </span>
                    </div>
                  </div>
                  <span className="stamp" style={{ color: v?.ink ?? "var(--muted)", transform: `rotate(${String(v?.tilt ?? 0)}deg)` }}>
                    {v?.label ?? "LU"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="histoire" aria-labelledby="h-histoire" className="warm-block">
        <h2 id="h-histoire">Mon histoire</h2>
        <ol className="life">
          {versions.map((v, i) => (
            <li key={v.version} className={i === 0 ? "now" : undefined}>
              <span className="life-face">
                <Face cell={3} mood={v.state.icon} />
              </span>
              <div className="life-body">
                <div className="row-wrap">
                  <span className="pixel-date">{when(v.createdAt)}</span>
                  <span className="soft small">
                    version {versionText(v.label)} · {SOURCES[v.source]}
                  </span>
                  {admin && i > 0 && (
                    <button type="button" className="button-ghost small push-right" onClick={() => { setConfirmRollback({ version: v.version, label: v.label }); }}>
                      Revenir à cette version
                    </button>
                  )}
                </div>
                <p className="life-mood">« {v.state.mood} »</p>
                <div className="row-wrap small">
                  {diffStates(data.history[i + 1]?.state, v.state).map((c, k) => (
                    <span key={k} style={{ color: c.color }}>
                      {c.text}
                    </span>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
        {!allVersions && data.history.length > FIRST_VERSIONS && (
          <div>
            <button type="button" className="button-ghost small" onClick={() => { setAllVersions(true); }}>
              Afficher les {data.history.length - FIRST_VERSIONS} versions plus anciennes
            </button>
          </div>
        )}
      </section>

      {comment && (
        <CommentSheet
          about={comment}
          onClose={() => {
            setComment(null);
          }}
        />
      )}
      {confirmRollback && (
        <Sheet title={`Revenir à la version ${versionText(confirmRollback.label)} ?`} onClose={() => { setConfirmRollback(null); }}>
          <p className="soft">Son état redevient celui-là, sous un nouveau numéro. L'historique garde tout.</p>
          <div className="row-wrap">
            <button
              type="button"
              className="button"
              onClick={() => {
                rollback.mutate(confirmRollback.version);
                setConfirmRollback(null);
              }}
            >
              Revenir
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
