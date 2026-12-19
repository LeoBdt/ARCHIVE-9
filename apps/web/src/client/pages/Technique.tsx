import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { getJson, postJson, type FactOperationView, type NoteView, type TechniqueView } from "../api.ts";
import { tilt } from "../archive.ts";
import { Tape } from "../components/Console.tsx";
import { Counter } from "../components/Counter.tsx";
import { Meter } from "../components/Meter.tsx";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { formatCount, versionText, when } from "../format.ts";

const OPS: Record<FactOperationView["op"], string> = { move: "DÉPLACÉ", rewrite: "REFORMULÉ", merge: "FUSIONNÉ", delete: "SUPPRIMÉ", drawer: "TIROIR PERSO", field_add: "LIGNE AJOUTÉE", field_set: "CARTE", field_remove: "LIGNE RETIRÉE", field_hide: "MASQUÉ" };
const STATUS: Record<FactOperationView["status"], [string, string]> = {
  done: ["fait", "var(--green)"],
  planned: ["en attente", "var(--yellow)"],
  applied: ["appliqué", "var(--green)"],
  dismissed: ["écarté", "var(--faint)"],
  failed: ["plus possible", "var(--red-soft)"],
};
const NOTE_STATUS: Record<NoteView["status"], [string, string]> = {
  open: ["ouverte", "var(--yellow)"],
  done: ["fait", "var(--green)"],
  declined: ["refusé", "var(--faint)"],
  later: ["plus tard", "var(--blue)"],
};

const ORDER_INKS: Record<FactOperationView["status"], string> = { done: "#1f7a4d", applied: "#1f7a4d", planned: "#8a6100", dismissed: "#4f5662", failed: "#b3202f" };

const megabytes = (bytes: number) => `${(bytes / 1_048_576).toFixed(1)} Mo`;

function Notebook({ notes, isOwner }: { notes: NoteView[]; isOwner: boolean }) {
  const client = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const answer = useMutation({
    mutationFn: ({ id, status }: { id: string; status: NoteView["status"] }) => postJson(`/api/technique/notes/${id}`, { status, answer: drafts[id] ?? "" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["technique"] }),
  });
  const groups: [NoteView["kind"], string][] = [
    ["gap", "Ce qui me manque"],
    ["wish", "Ce que j'aimerais changer chez moi"],
  ];
  const BOX: Record<NoteView["status"], string> = { open: "", done: "✓", declined: "✗", later: "…" };
  return (
    <div className="warm-two">
      {groups.map(([kind, title]) => {
        const list = notes.filter((n) => n.kind === kind);
        return (
          <section key={kind} className="warm-block" aria-label={title}>
            <div className="section-head">
              <h2>{title}</h2>
              <span className="meta strong">{list.filter((n) => n.status === "open").length} ouvertes</span>
            </div>
            {list.length === 0 ? (
              <p className="empty">Rien d'écrit pour l'instant.</p>
            ) : (
              <ul className="plain todo-page">
                {list.map((n) => (
                  <li key={n.id} className={`todo ${n.status}`}>
                    <span className="todo-box" title={NOTE_STATUS[n.status][0]}>
                      {BOX[n.status]}
                    </span>
                    <div className="todo-body">
                      <p className={n.status === "declined" ? "struck" : undefined}>{n.content}</p>
                      {n.reason && <span className="ink-meta">{n.reason}</span>}
                      <span className="ink-meta">
                        {NOTE_STATUS[n.status][0]} · {when(n.createdAt)} · {n.source === "conversation" ? "en conversation" : n.label !== null ? `réflexion ${versionText(n.label)}` : "réflexion"}
                      </span>
                      {n.answer && <p className="todo-answer">↪ {n.answer}</p>}
                      {isOwner && (
                        <div className="todo-reply">
                          <input
                            className="ink-field"
                            aria-label="Ta réponse"
                            placeholder="Un mot pour lui (optionnel)"
                            value={drafts[n.id] ?? ""}
                            onChange={(e) => {
                              setDrafts({ ...drafts, [n.id]: e.target.value });
                            }}
                          />
                          {(["done", "later", "declined"] as const).map((status) => (
                            <button
                              key={status}
                              type="button"
                              className={`ink-stamp-button ${status}`}
                              disabled={answer.isPending}
                              onClick={() => {
                                answer.mutate({ id: n.id, status });
                              }}
                            >
                              {{ done: "FAIT", later: "PLUS TARD", declined: "REFUSÉ" }[status]}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Tidy({ operations, dryRun }: { operations: FactOperationView[]; dryRun: boolean }) {
  const client = useQueryClient();
  const [filter, setFilter] = useState<"planned" | "all">(operations.some((o) => o.status === "planned") ? "planned" : "all");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { data: request } = useRequest(requestId);
  const decide = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "apply" | "dismiss" }) => postJson(`/api/technique/operations/${id}`, { action }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["technique"] }),
  });
  const cleanup = useMutation({
    mutationFn: () => postJson<{ requestId: string }>("/api/technique/cleanup", {}),
    onSuccess: (r) => {
      setRequestId(r.requestId);
    },
  });
  const shown = filter === "planned" ? operations.filter((o) => o.status === "planned") : operations;
  const working = isWorking(request, requestId);
  return (
    <section className="warm-block" aria-label="Rangement des fragments">
      <div className="section-head">
        <h2>Ce que mon rangement a fait</h2>
        <button type="button" className="button-ghost small" onClick={() => { setAsking(true); }}>
          Lancer un grand ménage
        </button>
      </div>
      <p className="soft small">
        <span className={`lamp small${dryRun ? "" : " off"}`} aria-hidden="true" /> {dryRun ? "Mode d'essai : les fusions et suppressions attendent ton accord." : "Mode d'essai coupé : ARCHIVE-9 fusionne et supprime seul."}
      </p>
      <div className="row-wrap">
        <button type="button" className={`chip${filter === "planned" ? " on" : ""}`} onClick={() => { setFilter("planned"); }}>
          en attente · {operations.filter((o) => o.status === "planned").length}
        </button>
        <button type="button" className={`chip${filter === "all" ? " on" : ""}`} onClick={() => { setFilter("all"); }}>
          tout · {operations.length}
        </button>
      </div>
      {shown.length === 0 && <p className="empty">Rien ici.</p>}
      <ul className="plain orders">
        {shown.map((o) => (
          <li key={o.id} className={`order ${o.status}`} style={tilt(o.id, 0.6)}>
            <div className="order-head">
              <span className="order-op">{OPS[o.op]}</span>
              <span className="ink-meta">
                {when(o.createdAt)} · {o.run === "cleanup" ? "grand ménage" : o.run === "analysis" ? "analyse" : o.run === "site" ? "après une correction" : "le soir"}
              </span>
            </div>
            <div className="row-wrap">
              <Link to={`/dossiers/${o.memberId}`} className="card-who">
                {o.memberName}
              </Link>
              {o.ref && <span className="card-ref">#{o.ref}</span>}
            </div>
            {o.op === "move" && (
              <p>
                {o.details.from} → {o.details.to}
              </p>
            )}
            {o.op === "drawer" && <p>Nouveau tiroir « {o.details.drawer?.label} » avec {o.details.merged?.length ?? 0} fragments</p>}
            {(o.op === "rewrite" || o.op === "merge") && o.details.before && o.details.after !== o.details.before && <p className="struck faded">{o.details.before}</p>}
            {o.op === "delete" && <p className="struck faded">{o.details.before}</p>}
            {o.details.field && o.op === "field_set" && o.details.field.before && <p className="struck faded">{o.details.field.label} : {o.details.field.before}</p>}
            {o.details.field && (o.op === "field_add" || o.op === "field_set") && <p>{o.details.field.label} : {o.details.field.after ?? "inconnu"}</p>}
            {o.details.field && o.op === "field_remove" && <p className="struck faded">{o.details.field.label}</p>}
            {o.details.field && o.op === "field_hide" && <p>{o.details.field.label} {o.details.field.hidden ? "masqué" : "de nouveau visible"} sur le site</p>}
            {(o.op === "rewrite" || o.op === "merge") && <p>{o.details.after}</p>}
            {o.op === "merge" &&
              o.details.merged?.map((m) => (
                <p key={m.id} className="ink-meta">
                  absorbe #{m.ref} : {m.content}
                </p>
              ))}
            <p className="ink-meta">{o.reason}</p>
            {o.status === "planned" ? (
              <div className="row-wrap">
                <button type="button" className="ink-button" disabled={decide.isPending} onClick={() => { decide.mutate({ id: o.id, action: "apply" }); }}>
                  Appliquer
                </button>
                <button type="button" className="ink-button ghost" disabled={decide.isPending} onClick={() => { decide.mutate({ id: o.id, action: "dismiss" }); }}>
                  Écarter
                </button>
              </div>
            ) : (
              <span className="stamp order-stamp" style={{ color: ORDER_INKS[o.status] }}>
                {STATUS[o.status][0].toUpperCase()}
                {o.decidedBy ? ` · ${o.decidedBy.toUpperCase()}` : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
      {asking && (
        <Sheet
          title="Grand ménage"
          locked={working}
          onClose={() => {
            setAsking(false);
            setRequestId(null);
            void client.invalidateQueries({ queryKey: ["technique"] });
          }}
        >
          {!requestId ? (
            <>
              <p className="soft">Je relis tous les dossiers un par un, pour 0,50 $ au plus.{dryRun ? " En mode d'essai, je ne fais que proposer les fusions et les suppressions." : ""}</p>
              <div className="row-wrap">
                <button type="button" className="button" disabled={cleanup.isPending} onClick={() => { cleanup.mutate(); }}>
                  Lancer
                </button>
                <button type="button" className="button-ghost" onClick={() => { setAsking(false); }}>
                  Annuler
                </button>
              </div>
            </>
          ) : (
            <Process request={request} />
          )}
        </Sheet>
      )}
    </section>
  );
}

function Drawers({ drawers }: { drawers: TechniqueView["drawers"] }) {
  return (
    <section className="warm-block" aria-label="Les tiroirs que j'ai ouverts">
      <div className="section-head">
        <h2>Les tiroirs que j'ai ouverts</h2>
        <span className="meta strong">{drawers.length}</span>
      </div>
      {drawers.length === 0 ? (
        <p className="empty">Aucun pour l'instant.</p>
      ) : (
        <ul className="plain drawer-wall">
          {drawers.map((d) => (
            <li key={d.key}>
              <Link to={`/archives?q=${encodeURIComponent(`tiroir:${d.key}`)}`} className="drawer-front">
                <span className="drawer-plate">{d.label}</span>
                <span className="ink-meta">
                  {d.count} fragments · {d.owner ? `perso, ${d.owner}` : "commun"} · {when(d.created_at)}
                </span>
                {d.reason && <p>{d.reason}</p>}
                <span className="drawer-handle" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const DISK_COLORS = ["var(--red)", "var(--blue)", "var(--yellow)", "var(--green)", "var(--purple)", "var(--faint)"];

function Storage({ storage }: { storage: TechniqueView["storage"] }) {
  const c = storage.counts;
  const num = (key: string) => Number(c[key] ?? 0);
  const messages = num("messages");
  const images = num("images");
  const seen = num("images_described");
  const files = num("files");
  const drawers = num("drawers");
  const personal = num("personal_drawers");
  const tables = [...storage.tables].sort((a, b) => b.bytes - a.bytes);
  const disk = num("database_bytes");
  const listed = tables.reduce((a, t) => a + t.bytes, 0);
  return (
    <div className="console">
      <section className="console-unit" aria-labelledby="s-memory">
        <div className="section-head unit-head">
          <Tape id="s-memory">Ma mémoire</Tape>
          {c.oldest_message && <span className="meta strong push-right">plus vieux message : {when(String(c.oldest_message))}</span>}
        </div>
        <div className="counter-row">
          <Counter value={messages} label="messages" digits={6} />
          <Counter value={num("facts")} label="fragments actuels" digits={6} />
          <Counter value={num("fact_rows")} label="versions gardées" digits={6} />
          <Counter value={num("members")} label="membres" digits={6} />
        </div>
      </section>

      <section className="console-unit w2" aria-labelledby="s-messages">
        <Tape id="s-messages">Les messages</Tape>
        <Meter
          total={messages}
          unit={formatCount}
          parts={[
            { label: "sources de fragments", value: num("source_messages"), color: "var(--red)" },
            { label: "messages privés", value: num("dm_messages"), color: "var(--blue)" },
            { label: "le reste", value: Math.max(0, messages - num("source_messages") - num("dm_messages")), color: "var(--edge)" },
          ]}
        />
      </section>

      <section className="console-unit w2" aria-labelledby="s-eyes">
        <Tape id="s-eyes">Ses yeux</Tape>
        <div className="eye-gauge">
          <b>{images > 0 ? Math.round((seen / images) * 100) : 0} %</b>
          <span className="soft small">
            des images regardées : {formatCount(seen)} sur {formatCount(images)}
          </span>
        </div>
        <div className="gauge-bar" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) => (
            <i key={i} className={i < Math.round((seen / Math.max(1, images)) * 20) ? "on" : undefined} />
          ))}
        </div>
        {files > 0 && (
          <span className="soft small">
            fichiers lus : {formatCount(num("files_read"))} sur {formatCount(files)}
          </span>
        )}
      </section>

      <section className="console-unit w2" aria-labelledby="s-drawers">
        <Tape id="s-drawers">Les tiroirs</Tape>
        <div className="mini-drawers" aria-label={`${String(drawers)} tiroirs dont ${String(personal)} personnels`}>
          {Array.from({ length: drawers }, (_, i) => (
            <i key={i} className={i >= drawers - personal ? "perso" : undefined} />
          ))}
        </div>
        <span className="soft small">
          {drawers} tiroirs, dont {personal} perso (en jaune)
        </span>
      </section>

      <section className="console-unit" aria-labelledby="s-disk">
        <div className="section-head unit-head">
          <Tape id="s-disk">Le disque</Tape>
          <b className="disk-size push-right">{megabytes(disk)}</b>
        </div>
        <Meter
          total={Math.max(disk, listed)}
          unit={megabytes}
          parts={[
            ...tables.map((t, i) => ({ label: `${t.name} · ${formatCount(Math.round(t.rows))} lignes`, value: t.bytes, color: DISK_COLORS[i % DISK_COLORS.length] ?? "var(--faint)" })),
            ...(disk > listed ? [{ label: "tout le reste", value: disk - listed, color: "var(--edge)" }] : []),
          ]}
        />
      </section>
    </div>
  );
}

export type TechniqueSectionKey = "notes" | "tidy" | "drawers" | "storage";

/** One of the admin pages about its insides: notebook, the tidy, its drawers, its storage. */
export function TechniqueSection({ section }: { section: TechniqueSectionKey }) {
  const { data } = useQuery({ queryKey: ["technique"], queryFn: () => getJson<TechniqueView>("/api/technique"), refetchInterval: 30_000 });
  if (!data) return <div aria-busy="true" />;
  if (section === "notes") return <Notebook notes={data.notes} isOwner={data.isOwner} />;
  if (section === "tidy") return <Tidy operations={data.operations} dryRun={data.tidyDryRun} />;
  if (section === "drawers") return <Drawers drawers={data.drawers} />;
  return <Storage storage={data.storage} />;
}
