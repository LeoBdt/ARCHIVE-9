import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { getJson, HttpError, postJson, type Category, type Dossier as DossierData, type Fact } from "../api.ts";
import { categoryOf, reliability, signed, stamp, tilt } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Cabinet, CardList, Marks } from "../components/Cabinet.tsx";
import { LineChart } from "../components/Charts.tsx";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { Scroller } from "../components/Scroller.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { SourceSheet } from "../components/Source.tsx";
import { ago, dayMonth, formatCount, when } from "../format.ts";

export const code = (n: number) => `F${String(n).padStart(3, "0")}`;

/** The card pulled out of its drawer: the change is saved, then ARCHIVE-9 follows up, step by step. */
function EditSheet({ fact, label, memberId, onClose }: { fact: Fact; label: string; memberId: string; onClose: () => void }) {
  const client = useQueryClient();
  const [text, setText] = useState(fact.content);
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: request } = useRequest(requestId);
  const working = isWorking(request, requestId);
  const save = useMutation({
    mutationFn: (action: "correct" | "remove") =>
      postJson<{ requestId: string }>(`/api/facts/${fact.id}`, action === "remove" ? { action, reason } : { action, content: text, reason }),
    onSuccess: async (result) => {
      setRequestId(result.requestId);
      await client.invalidateQueries({ queryKey: ["dossier", memberId] });
    },
  });
  if (request?.status === "done" && !working) void client.invalidateQueries({ queryKey: ["dossier", memberId] });

  return (
    <Sheet title={`Corriger ${label}`} onClose={onClose} locked={working || save.isPending}>
      <div className="edit-card-inline">
        <span className="tab">{label}</span>
        <p className="ink">Ce que j'ai retenu : « {fact.content} »</p>
        <label htmlFor="edit-text" className="ink-label">
          La bonne version
        </label>
        <textarea
          id="edit-text"
          rows={3}
          value={text}
          disabled={requestId !== null}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        <label htmlFor="edit-why" className="ink-label">
          Pourquoi (obligatoire pour retirer)
        </label>
        <input
          id="edit-why"
          value={reason}
          disabled={requestId !== null}
          placeholder="ex. : je suis en master, pas en licence"
          onChange={(e) => {
            setReason(e.target.value);
          }}
        />
        {save.error && <p className="ink" style={{ color: "#8a2a33" }}>{save.error.message === "too_many" ? "Beaucoup de corrections aujourd'hui : réessaie demain." : save.error.message}</p>}
        {requestId === null && (
          <div className="row-wrap">
            <button type="button" className="ink-button" disabled={save.isPending || text.trim() === fact.content} onClick={() => { save.mutate("correct"); }}>
              Enregistrer
            </button>
            <button type="button" className="ink-button ghost" disabled={save.isPending || reason.trim().length < 3} onClick={() => { save.mutate("remove"); }}>
              Retirer ce fragment
            </button>
          </div>
        )}
      </div>
      <Process request={request} />
    </Sheet>
  );
}

function FactCard({ fact, label, onEdit, onSource, asked = false }: { fact: Fact; label: string; onEdit?: () => void; onSource?: () => void; asked?: boolean }) {
  const s = stamp(fact.nature, fact.reportedByName);
  const lit = reliability(fact.confidence);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (asked) ref.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [asked]);
  return (
    <article ref={ref} id={`fragment-${fact.id}`} className={`index-card${asked ? " asked" : ""}`}>
      <span className="tab">{label}</span>
      <div className="card-top">
        <span className={s.dashed ? "stamp dashed" : "stamp"} style={{ color: s.ink, transform: `rotate(${String(s.tilt)}deg)` }}>
          {s.text}
        </span>
        <Marks lit={lit} label={`fiabilité ${String(lit)} sur 5`} />
      </div>
      <p>{fact.content}</p>
      <div className="card-dates">
        <span className="card-ref">#{fact.ref}</span>
        <br />
        noté {when(fact.createdAt)}
        {fact.corrected && (
          <>
            <br />
            corrigé {when(fact.corrected.at)}
            {fact.corrected.by ? ` par ${fact.corrected.by}` : ""}
          </>
        )}
      </div>
      <div className="card-actions">
        {onSource ? (
          <button type="button" className="card-action" onClick={onSource}>
            source
          </button>
        ) : fact.source ? (
          <a href={fact.source} target="_blank" rel="noreferrer noopener">
            source ↗
          </a>
        ) : (
          <span className="ink-label">{fact.corrected ? "écrit par la personne" : "sans source"}</span>
        )}
        {onEdit && (
          <button type="button" className="card-action" onClick={onEdit}>
            modifier
          </button>
        )}
      </div>
    </article>
  );
}

/** Where we stand, on a card in the folder. */
function RelationCard({ data }: { data: DossierData }) {
  const r = data.relationship;
  if (!r) return null;
  return (
    <div className="graph-paper relation-sheet">
      <span className="receipt-head">NOTRE RELATION</span>
      <div className="ink-duo">
        <div>
          <span className="ink-label">Affinité</span>
          <b className="ink-aff">{signed(r.affinity)}</b>
          <small>comment {data.isBot ? "il" : "on"} me traite</small>
        </div>
        <div>
          <span className="ink-label">Confiance</span>
          <b className="ink-trust">{r.trust}</b>
          <small>ce que je crois de ce qui est dit</small>
        </div>
      </div>
      {r.feeling &&
        (r.feeling.length <= 22 ? (
          <span className="stamp feeling-stamp" style={tilt(r.feeling, 4)}>
            {r.feeling.toUpperCase()}
          </span>
        ) : (
          <p className="feeling-note">
            <span className="ink-label">Mon ressenti</span> « {r.feeling} »
          </p>
        ))}
    </div>
  );
}

/** How it moved: thirty days of curves, and the slips of what made it move. */
function Relation({ data, onSource }: { data: DossierData; onSource: (id: string) => void }) {
  const r = data.relationship;
  if (!r) return <p className="empty">Je ne lui ai jamais vraiment parlé.</p>;
  return (
    <>
      <div className="graph-paper relation-sheet">
        <div className="ink-chart">
          <span className="ink-label">30 derniers jours</span>
          <LineChart
            points={data.history}
            series={[
              { key: "affinity", label: "affinité", color: "#b3202f", format: signed },
              { key: "trust", label: "confiance", color: "#1d4f7a" },
            ]}
            min={Math.floor(Math.min(-5, ...data.history.map((h) => h.affinity))) - 1}
            max={Math.ceil(Math.max(30, ...data.history.flatMap((h) => [h.affinity, h.trust]))) + 2}
            ticks={[0, 25]}
            label={`Affinité et confiance sur 30 jours : affinité ${signed(r.affinity)}, confiance ${String(r.trust)} aujourd'hui`}
          />
        </div>
      </div>
      <h3 className="label">Les derniers événements</h3>
      {data.events.length === 0 ? (
        <p className="empty">Rien de notable ces 30 derniers jours.</p>
      ) : (
        <Scroller axis="y" className="slips" label="Faire défiler ce qui a bougé">
          {data.events.map((e, i) => (
            <li key={i} className="slip" style={tilt(e.reason, 0.8)}>
              <div className="slip-stub">
                <time dateTime={e.createdAt}>{when(e.createdAt)}</time>
              </div>
              <div className="slip-body">
                <div className="row-wrap">
                  {e.affinityDelta !== 0 && <span className="ink-stamp aff">affinité {signed(e.affinityDelta)}</span>}
                  {e.trustDelta !== 0 && <span className="ink-stamp trust">confiance {signed(e.trustDelta)}</span>}
                </div>
                <p>{e.reason}</p>
                {e.sourceMessageId && (
                  <button type="button" className="ink-link" onClick={() => { onSource(e.sourceMessageId ?? ""); }}>
                    Voir le message
                  </button>
                )}
              </div>
            </li>
          ))}
        </Scroller>
      )}
    </>
  );
}

export function Dossier() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const asked = params.get("fragment");
  const { data, error } = useQuery({ queryKey: ["dossier", id], queryFn: () => getJson<DossierData>(`/api/dossiers/${id}`) });
  const [editing, setEditing] = useState<{ fact: Fact; label: string } | null>(null);
  const [source, setSource] = useState<{ id: string; title: string } | null>(null);

  if (error instanceof HttpError && error.status === 404) {
    return (
      <main className="page">
        <p className="empty">Aucun dossier ici. Soit je ne connais pas cette personne, soit elle a quitté mes archives.</p>
        <Link to="/dossiers">← Les dossiers</Link>
      </main>
    );
  }
  if (!data) return <main className="page" aria-busy="true" />;

  const codes = new Map(data.facts.map((f) => [f.id, code(f.number)]));
  const askedFact = data.facts.find((f) => f.id === asked);
  const known = new Map<string, Category>(data.categories.map((c) => [c.key, c]));
  const drawers = data.categories
    .map((c) => ({ c, facts: data.facts.filter((f) => f.category === c.key) }))
    .filter((d) => d.facts.length > 0)
    .map(({ c, facts }) => ({
      key: c.key,
      label: c.label.toUpperCase(),
      sublabel: c.personal && c.createdAt
        ? `tiroir perso, ouvert le ${dayMonth(c.createdAt)}`
        : c.createdBy === "archive-9" && c.createdAt
          ? `tiroir créé par moi le ${dayMonth(c.createdAt)}`
          : undefined,
      color: c.color,
      count: facts.length,
      content: (
        <CardList
          label={c.label}
          items={facts}
          upTo={askedFact ? facts.indexOf(askedFact) : 0}
          render={(f) => (
            <div style={{ ["--cc" as string]: categoryOf(f.category, known).color }}>
              <FactCard
                fact={f}
                asked={f.id === asked}
                label={codes.get(f.id) ?? ""}
                onSource={f.sourceMessageId ? () => { setSource({ id: f.sourceMessageId ?? "", title: `Source de ${codes.get(f.id) ?? ""}` }); } : undefined}
                onEdit={data.canEdit ? () => { setEditing({ fact: f, label: codes.get(f.id) ?? "" }); } : undefined}
              />
            </div>
          )}
        />
      ),
    }));

  return (
    <main className="page cascade warm">
      <Link to="/dossiers" className="back-link">
        ← Les dossiers
      </Link>
      <section className="folder-open" aria-label={`Le dossier de ${data.name}`}>
        <span className="folder-open-tab">DOSSIER N°{data.id}</span>
        <div className="folder-flap">
          <div className="id-card">
            <i className="paperclip" aria-hidden="true" />
            <span className="id-photo">
              <Avatar id={data.id} name={data.name} hash={data.avatar} size={104} />
            </span>
            <div className="id-lines">
              <h1>{data.name}</h1>
              {data.aliases.length > 0 && <span className="ink-meta">alias : {data.aliases.join(", ")}</span>}
              <dl className="id-facts">
                <dt>ouvert le</dt>
                <dd>{dayMonth(data.firstSeenAt)}</dd>
                {data.changedAt && (
                  <>
                    <dt>modifié</dt>
                    <dd>{ago(data.changedAt)}</dd>
                  </>
                )}
                <dt>fragments</dt>
                <dd>{formatCount(data.facts.length)}</dd>
                <dt>messages</dt>
                <dd>{formatCount(data.messages)}</dd>
              </dl>
            </div>
            {(data.isBot || data.isMine) && (
              <span className="stamp id-stamp" style={{ color: data.isMine ? "#b3202f" : "#4f5662" }}>
                {data.isMine ? "C'EST TOI" : "BOT"}
              </span>
            )}
          </div>
          {data.tagline && (
            <div className="sticky id-tagline" style={tilt(data.tagline, 2.5)}>
              <i className="tape" aria-hidden="true" />
              <p>« {data.tagline} »</p>
              {data.summaryAt && <span className="ink-meta">écrite {when(data.summaryAt)}</span>}
            </div>
          )}
        </div>
        <div className="folder-flap">
          <div className="report">
            <span className="receipt-head">RAPPORT · {data.name.toUpperCase()}</span>
            <p>{data.summary ?? "Pas encore assez de fragments pour en écrire un."}</p>
            {data.summaryAt && <span className="ink-meta">réécrit {when(data.summaryAt)}</span>}
          </div>
          <RelationCard data={data} />
          {data.isMine && (
            <div className="report notice">
              <span className="receipt-head">SI C'EST TON DOSSIER</span>
              <p>Tu peux corriger ou retirer chaque fragment : ouvre un tiroir, puis « modifier » sur la fiche. Pour tout effacer, tape /oublie-moi sur Discord.</p>
            </div>
          )}
        </div>
      </section>

      <div className="dossier-body">
        <section id="fragments" aria-labelledby="h-fragments" className="warm-block">
          <div className="section-head">
            <h2 id="h-fragments">Ses fragments</h2>
            <span className="meta">
              {formatCount(data.facts.length)} fiches · {drawers.length} tiroirs
            </span>
          </div>
          {drawers.length === 0 ? <p className="empty">Rien d'archivé pour l'instant.</p> : <Cabinet drawers={drawers} initial={askedFact?.category ?? null} />}
        </section>
        <aside aria-labelledby="h-relation" className="warm-block">
          <h2 id="h-relation">Ce qui a bougé entre nous</h2>
          <Relation
            data={data}
            onSource={(messageId) => {
              setSource({ id: messageId, title: "Ce qui l'a fait bouger" });
            }}
          />
        </aside>
      </div>

      {editing && (
        <EditSheet
          fact={editing.fact}
          label={editing.label}
          memberId={data.id}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      {source && (
        <SourceSheet
          messageId={source.id}
          title={source.title}
          onClose={() => {
            setSource(null);
          }}
        />
      )}
    </main>
  );
}
