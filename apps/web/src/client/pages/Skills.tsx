import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { getJson, postJson, type SkillRevision, type SkillView, type Viewer } from "../api.ts";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { Select } from "../components/Select.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { fold } from "../nav.ts";
import { dayMonth, formatCount, when } from "../format.ts";
import { tilt } from "../archive.ts";

type Filter = "all" | "mine" | "triggered" | "permanent" | "temporary";

const KINDS = { triggered: "MOTS", permanent: "TOUJOURS", temporary: "TEMPORAIRE" };

type Sort = "used" | "recent" | "changed" | "newest" | "name";
const SORTS: [Sort, string][] = [
  ["used", "plus servies"],
  ["recent", "servies récemment"],
  ["changed", "modifiées récemment"],
  ["newest", "nouvelles skills"],
  ["name", "A → Z"],
];
const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
const BY: Record<Sort, (a: SkillView, b: SkillView) => number> = {
  used: (a, b) => b.uses - a.uses,
  recent: (a, b) => time(b.lastUsedAt) - time(a.lastUsedAt),
  changed: (a, b) => time(b.updatedAt) - time(a.updatedAt),
  newest: (a, b) => time(b.createdAt) - time(a.createdAt),
  name: (a, b) => a.name.localeCompare(b.name, "fr"),
};

/** Uses as tally marks, five to a bundle, up to fifty; the exact count is written next to it. */
function Tally({ n }: { n: number }) {
  const shown = Math.min(n, 50);
  const bundles = Math.floor(shown / 5);
  const rest = shown % 5;
  return (
    <span className="tally-marks" aria-hidden="true">
      {Array.from({ length: bundles }, (_, i) => (
        <svg key={i} viewBox="0 0 24 16" width="24" height="16">
          {[3, 8, 13, 18].map((x) => (
            <rect key={x} x={x} y="1" width="2" height="14" fill="currentColor" />
          ))}
          <path d="M1 12 L23 4" stroke="#b3202f" strokeWidth="2" />
        </svg>
      ))}
      {rest > 0 && (
        <svg viewBox="0 0 24 16" width={rest * 5 + 2} height="16">
          {Array.from({ length: rest }, (_, i) => (
            <rect key={i} x={3 + i * 5} y="1" width="2" height="14" fill="currentColor" />
          ))}
        </svg>
      )}
      {n > 50 && <span>…</span>}
    </span>
  );
}

/** One field: ARCHIVE-9 picks the type, the scope and the name, and shows how it checks. */
function TeachSheet({ skill, onClose }: { skill?: SkillView; onClose: () => void }) {
  const client = useQueryClient();
  const [text, setText] = useState(skill ? skill.rule : "");
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: request } = useRequest(requestId);
  const send = useMutation({
    mutationFn: () => postJson<{ requestId: string }>(skill ? `/api/skills/${skill.id}` : "/api/skills", { text }),
    onSuccess: (r) => {
      setRequestId(r.requestId);
    },
  });
  if (request && !isWorking(request, requestId)) void client.invalidateQueries({ queryKey: ["skills"] });
  return (
    <Sheet title={skill ? `Modifier ${skill.name}` : "M'apprendre quelque chose"} onClose={onClose} locked={isWorking(request, requestId) || send.isPending}>
      <label htmlFor="teach" className="label">
        {skill ? "Ce que je dois faire maintenant" : "Ce que tu veux m'apprendre"}
      </label>
      <textarea
        id="teach"
        className="field"
        rows={4}
        maxLength={600}
        value={text}
        disabled={requestId !== null}
        placeholder="ex. : quand quelqu'un parle de la météo, réagis avec l'emoji qui va"
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      {send.error && <p className="error">{send.error.message === "too_many" ? "Beaucoup de demandes aujourd'hui : réessaie demain." : "Envoi impossible."}</p>}
      {requestId === null && (
        <div>
          <button type="button" className="button" disabled={text.trim().length < 5 || send.isPending || text.trim() === skill?.rule} onClick={() => { send.mutate(); }}>
            {skill ? "Enregistrer" : "Lui apprendre"}
          </button>
        </div>
      )}
      <Process request={request} />
    </Sheet>
  );
}

function HistorySheet({ skill, onClose }: { skill: SkillView; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["skill-history", skill.id], queryFn: () => getJson<SkillRevision[]>(`/api/skills/${skill.id}/history`) });
  return (
    <Sheet title={`Historique de ${skill.name}`} onClose={onClose}>
      <ol className="timeline">
        <li>
          <span className="pixel-date">maintenant</span>
          <span className="soft">{skill.rule}</span>
        </li>
        {(data ?? []).map((r, i) => (
          <li key={i}>
            <span className="pixel-date">jusqu'au {dayMonth(r.createdAt)}</span>
            <span className="soft">{r.rule}</span>
            <span className="meta">remplacée {when(r.createdAt)}{r.editedBy ? ` par ${r.editedBy}` : ""}</span>
          </li>
        ))}
        <li>
          <span className="pixel-date">créée {when(skill.createdAt)}</span>
          <span className="meta">par {skill.author ?? "un ancien membre"}</span>
        </li>
      </ol>
    </Sheet>
  );
}

export function Skills({ viewer }: { viewer: Viewer }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["skills"], queryFn: () => getJson<SkillView[]>("/api/skills"), refetchInterval: 60_000 });
  const [filter, setFilter] = useState<Filter>("all");
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState<Sort>("used");
  const [teach, setTeach] = useState<{ skill?: SkillView } | null>(null);
  const [history, setHistory] = useState<SkillView | null>(null);
  const [removing, setRemoving] = useState<SkillView | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => postJson(`/api/skills/${id}/delete`, {}),
    onSuccess: () => client.invalidateQueries({ queryKey: ["skills"] }),
  });
  if (!data) return <main className="page" aria-busy="true" />;
  const kindOf = (k: SkillView): keyof typeof KINDS => (k.expiresAt ? "temporary" : k.kind);
  const needle = fold(q.trim());
  const list = data
    .filter((k) => filter === "all" || (filter === "mine" ? k.authorId === viewer.id : kindOf(k) === filter))
    .filter((k) => !needle || [k.name, k.rule, k.author ?? "", ...k.triggers].some((t) => fold(t).includes(needle)))
    .sort(BY[sort]);
  const filters: [Filter, string][] = [
    ["all", `toutes · ${String(data.length)}`],
    ["mine", `les miennes · ${String(data.filter((k) => k.authorId === viewer.id).length)}`],
    ["triggered", "mots"],
    ["permanent", "toujours"],
    ["temporary", "temporaires"],
  ];

  return (
    <main className="page">
      <div className="section-head">
        <h1 className="page-title">Ce qu'on m'a appris</h1>
        <button type="button" className="button" onClick={() => { setTeach({}); }}>
          M'apprendre quelque chose
        </button>
      </div>
      <div className="toolbar">
        <label htmlFor="skills-q" className="sr-only">
          Chercher dans les skills
        </label>
        <input
          id="skills-q"
          type="search"
          className="search px-dim"
          placeholder="Nom, règle, mot, auteur…"
          value={q}
          autoComplete="off"
          onChange={(e) => {
            setQ(e.target.value);
            setParams(e.target.value ? { q: e.target.value } : {}, { replace: true });
          }}
        />
        <Select label="Trier" value={sort} options={SORTS} onChange={setSort} />
        <div className="chips" role="group" aria-label="Filtrer">
          {filters.map(([k, label]) => (
            <button key={k} type="button" className={`chip${filter === k ? " on" : ""}`} aria-pressed={filter === k} onClick={() => { setFilter(k); }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <p className="empty">{q.trim() ? `Aucune skill ne correspond à « ${q.trim()} ».` : "Rien ici pour l'instant."}</p>
      ) : (
        <ul className="plain library">
          {list.map((k) => {
            const kind = kindOf(k);
            const scope = k.channelName ? `#${k.channelName}` : k.memberName ? `avec ${k.memberName}` : null;
            return (
              <li key={k.id} className={`library-card ${kind}`} style={tilt(k.name, 1)}>
                <span className="card-kind">{KINDS[kind]}</span>
                <h2 className="library-title">{k.name}</h2>
                <p>{k.rule}</p>
                {k.triggers.length > 0 && (
                  <div className="triggers" aria-label="Mots qui la déclenchent">
                    {k.triggers.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                )}
                {(scope ?? k.expiresAt) && (
                  <div className="row-wrap">
                    {scope && <span className="stamp library-scope">{scope}</span>}
                    {k.expiresAt && <span className="stamp dashed library-until">jusqu'à {when(k.expiresAt)}</span>}
                  </div>
                )}
                <div className="library-uses">
                  <Tally n={k.uses} />
                  <span className="ink-meta">
                    servie {formatCount(k.uses)} fois{k.lastUsedAt ? `, la dernière ${when(k.lastUsedAt)}` : ""}
                  </span>
                </div>
                <div className="library-foot">
                  <span className="ink-meta">
                    par <b>{k.author ?? "un ancien membre"}</b> le {dayMonth(k.createdAt)}
                    {k.revisions > 0 ? `, modifiée ${when(k.updatedAt)}` : ""}
                  </span>
                  <span className="row-wrap">
                    {k.canEdit && (
                      <>
                        <button type="button" className="ink-link" onClick={() => { setTeach({ skill: k }); }}>
                          Modifier
                        </button>
                        <button type="button" className="ink-link" onClick={() => { setRemoving(k); }}>
                          Supprimer
                        </button>
                      </>
                    )}
                    <button type="button" className="ink-link" onClick={() => { setHistory(k); }}>
                      Historique
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {teach && (
        <TeachSheet
          skill={teach.skill}
          onClose={() => {
            setTeach(null);
          }}
        />
      )}
      {history && (
        <HistorySheet
          skill={history}
          onClose={() => {
            setHistory(null);
          }}
        />
      )}
      {removing && (
        <Sheet title={`Supprimer ${removing.name} ?`} onClose={() => { setRemoving(null); }}>
          <p className="soft">Je ne l'appliquerai plus. Son historique reste.</p>
          <div>
            <button
              type="button"
              className="button"
              onClick={() => {
                remove.mutate(removing.id);
                setRemoving(null);
              }}
            >
              Supprimer
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
