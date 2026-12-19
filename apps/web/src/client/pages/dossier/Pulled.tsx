import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { FIELD_VALUE_MAX } from "@archive-9/core";
import { postJson, type Dossier } from "../../api.ts";
import { Avatar } from "../../components/Avatar.tsx";
import { isWorking, Process, useRequest } from "../../components/Process.tsx";
import { clock, formatCount, TIME_ZONE } from "../../format.ts";
import { busiestHours, linkFacts, valueReliability, type FieldView, type Item } from "./model.ts";
import { FragRow, Marks, Stamp } from "./Sections.tsx";
import { Deltas, eventDay } from "./Nous.tsx";
import { MessageBlock } from "./Source.tsx";
import { cc, dm, dmy } from "./util.tsx";

export interface Open {
  kind: "field" | "fact" | "calc" | "peer" | "event";
  key: string;
}

interface Props {
  open: Open;
  data: Dossier;
  items: Item[];
  fields: FieldView[];
  at: string | null;
  fresh: (iso: string) => boolean;
  locked: boolean;
  onOpen: (o: Open) => void;
  onClose: () => void;
  onLock: (locked: boolean) => void;
  onSaved: (toast: string) => void;
  onGoto: (item: Item) => void;
}

/** A card pulled out of the dossier over the veil: never a side panel. */
export function Pulled(props: Props) {
  const { open, data, onClose, locked } = props;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(".h-pclose")?.focus();
  }, [open.kind, open.key]);
  let label = "Détail";
  let color: string | undefined;
  let body: ReactNode = null;
  if (open.kind === "field") {
    const f = props.fields.find((x) => x.line.key === open.key);
    if (f) {
      label = f.line.label;
      body = <FieldCard {...props} field={f} />;
    }
  } else if (open.kind === "fact") {
    const item = props.items.find((i) => i.key === open.key);
    if (item) {
      label = item.code;
      color = item.drawer.color;
      body = <FactCard {...props} item={item} />;
    }
  } else if (open.kind === "event") {
    const e = data.events.find((x) => x.createdAt === open.key);
    if (e) {
      label = `Entre nous, ${dm(e.createdAt)}`;
      body = <EventCard event={e} />;
    }
  } else if (open.kind === "calc") {
    body = <CalcCard data={data} at={props.at} which={open.key} />;
  } else {
    const p = data.stats?.peers.find((x) => x.id === open.key);
    if (p) {
      label = p.name;
      body = <PeerCard {...props} peer={p} />;
    }
  }
  return (
    <article className="h-pulled" role="dialog" aria-modal="true" aria-label={label} ref={ref} style={color ? cc(color) : undefined}>
      <button type="button" className="h-pclose" aria-label="Ranger la fiche" disabled={locked} onClick={onClose}>
        ×
      </button>
      {body ?? <p className="h-srcnote">Ce n'est plus dans le dossier.</p>}
    </article>
  );
}

/* ---------- a line of the card ---------- */

function FieldCard({ field, data, items, at, onOpen, onLock, onSaved }: Props & { field: FieldView }) {
  const [mode, setMode] = useState<"fix" | "add" | "hide" | null>(null);
  const v = field.value;
  const canEdit = data.canEdit && at === null;
  const who = data.name;
  const m = v ? valueReliability(v, items) : null;
  const frags = (refs: { ref: string; now: string | null }[], old?: boolean) => (
    <div className="h-frs">
      {refs.map(({ ref, now }) => {
        const it = now ? items.find((i) => i.f.ref === now) : undefined;
        return it ? <FragRow key={ref} item={it} old={old} onOpen={onOpen} /> : <p key={ref} className="h-srcnote">#{ref} n'est plus dans le dossier.</p>;
      })}
    </div>
  );
  let main: ReactNode;
  if (field.locked) {
    main = (
      <>
        <p className="h-pval">
          <span className="h-hid">MASQUÉ PAR {who.toUpperCase()}</span>
        </p>
        <p className="h-srcnote">Masqué sur le site à sa demande.</p>
      </>
    );
  } else if (!v) {
    main = (
      <>
        <p className="h-pval">
          <span className="h-unk">INCONNU</span>
        </p>
        <p className="h-srcnote">Aucun fragment ne le dit. Je le remplirai dès que {who} en parlera.</p>
      </>
    );
  } else {
    main = (
      <>
        <p className="h-pval">
          {v.value}
          {v.note && <span style={{ fontSize: 15, color: "var(--ink-soft)" }}> ({v.note})</span>}
        </p>
        <div className="h-pmeta">
          <span>noté le {dmy(v.saidAt ?? v.validFrom)}</span>
          {m !== null && <Marks m={m} />}
          {(v.unsure || (m !== null && m <= 2)) && (
            <span className="h-stamp h-dashed" style={{ color: "#7a5400" }}>
              PEU SÛR
            </span>
          )}
        </div>
        {field.hidden && <p className="h-srcnote">Masqué sur le site : les autres voient « masqué ». Je le sais toujours.</p>}
        {v.by ? (
          <>
            <span className="h-ph3">CORRIGÉ SUR LE SITE</span>
            <p className="h-srcnote">
              Par {v.by} le {dmy(v.validFrom)}
              {v.reason ? ` : « ${v.reason} »` : "."}
            </p>
          </>
        ) : (
          <>
            <span className="h-ph3">D'APRÈS</span>
            {frags(v.refs)}
          </>
        )}
      </>
    );
  }
  return (
    <>
      <span className="h-ptab">{field.line.label.toUpperCase()}</span>
      {main}
      {field.added && (
        <>
          <span className="h-ph3">LIGNE AJOUTÉE PAR MOI</span>
          <p className="h-srcnote">
            Le {dmy(field.added.addedAt)} : {field.added.reason}
          </p>
        </>
      )}
      {field.prev && v && (
        <>
          <span className="h-ph3">AVANT, JUSQU'AU {dmy(v.validFrom).toUpperCase()}</span>
          <p className="h-srcnote">
            <s>{field.prev.value}</s>
          </p>
          {field.prev.refs.length > 0 && frags(field.prev.refs, true)}
        </>
      )}
      {canEdit && !field.locked && (mode ? (
        <FieldEdit memberId={data.id} field={field} mode={mode} isMine={data.isMine} onLock={onLock} onCancel={() => { setMode(null); }} onSaved={onSaved} />
      ) : (
        <div className="h-pfoot">
          <span className="h-sp" />
          {!v ? (
            <button type="button" className="h-ink-button" onClick={() => { setMode("add"); }}>
              Le renseigner
            </button>
          ) : (
            <button type="button" className="h-ink-button" onClick={() => { setMode("fix"); }}>
              Corriger
            </button>
          )}
          {field.hidden ? (
            <ShowButton memberId={data.id} field={field} onSaved={onSaved} />
          ) : (
            v && (
              <button type="button" className="h-ink-button h-ghost" onClick={() => { setMode("hide"); }}>
                Masquer ce champ
              </button>
            )
          )}
        </div>
      ))}
    </>
  );
}

const fieldUrl = (memberId: string, key: string) => `/api/dossiers/${memberId}/fields/${encodeURIComponent(key)}`;

function ShowButton({ memberId, field, onSaved }: { memberId: string; field: FieldView; onSaved: (t: string) => void }) {
  const show = useMutation({
    mutationFn: () => postJson(fieldUrl(memberId, field.line.key), { action: "show" }),
    onSuccess: () => {
      onSaved("Le champ est de nouveau visible.");
    },
  });
  return (
    <button type="button" className="h-ink-button h-ghost" disabled={show.isPending} onClick={() => { show.mutate(); }}>
      Ne plus masquer
    </button>
  );
}

/** Correcting, filling or hiding a field: saved at once, no model; then the steps, like the rest of the site. */
function FieldEdit({ memberId, field, mode, isMine, onLock, onCancel, onSaved }: { memberId: string; field: FieldView; mode: "fix" | "add" | "hide"; isMine: boolean; onLock: (l: boolean) => void; onCancel: () => void; onSaved: (t: string) => void }) {
  const [text, setText] = useState(mode === "fix" ? (field.value?.value ?? "") : "");
  const [why, setWhy] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const save = useMutation({
    mutationFn: () => postJson(fieldUrl(memberId, field.line.key), mode === "hide" ? { action: "hide", reason: why } : { action: "set", value: text, reason: why }),
    onSuccess: () => {
      const steps = mode === "hide" ? ["Masqué sur le site", "Je le sais toujours, les autres ne le voient plus", "C'est à jour"] : ["Enregistré", "Je le lis tel quel avant de répondre", "C'est à jour"];
      steps.forEach((s, i) => {
        setTimeout(() => {
          setDone((d) => [...d, s]);
          if (i === steps.length - 1) setTimeout(() => { onSaved(isMine ? "Ton dossier est à jour." : "Le dossier est à jour."); }, 600);
        }, i * 500);
      });
    },
  });
  useEffect(() => {
    onLock(save.isPending || (save.isSuccess && done.length < 3));
  }, [save.isPending, save.isSuccess, done.length, onLock]);
  const clean = text.trim();
  const tooLong = clean.length > FIELD_VALUE_MAX;
  const sent = save.isPending || save.isSuccess;
  return (
    <form
      className="h-pform"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sent) save.mutate();
      }}
    >
      {mode !== "hide" && (
        <>
          <label htmlFor="ptext">{mode === "add" ? "Ce qui est juste" : "La bonne version"}</label>
          <textarea id="ptext" value={text} disabled={sent} autoFocus onChange={(e) => { setText(e.target.value); }} />
          {tooLong && <p className="h-srcnote">{FIELD_VALUE_MAX} caractères au plus : une valeur courte, comme dans une case.</p>}
        </>
      )}
      <label htmlFor="pwhy">Pourquoi (facultatif)</label>
      <textarea id="pwhy" style={{ minHeight: 44 }} value={why} disabled={sent} autoFocus={mode === "hide"} onChange={(e) => { setWhy(e.target.value); }} />
      {save.error && <p className="h-srcnote">{save.error.message}</p>}
      <div className="h-pfoot">
        <span className="h-sp" />
        <button type="button" className="h-ink-button h-ghost" disabled={sent} onClick={onCancel}>
          Annuler
        </button>
        <button type="submit" className="h-ink-button" disabled={sent || (mode !== "hide" && (!clean || tooLong || clean === field.value?.value))}>
          {mode === "hide" ? "Masquer" : "Enregistrer"}
        </button>
      </div>
      <ol className="h-proc">
        {done.map((s) => (
          <li key={s}>
            <time>{clock(new Date().toISOString(), TIME_ZONE)}</time>
            <i>✓</i>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </form>
  );
}

/* ---------- a fragment ---------- */

function FactCard({ item, data, fields, at, onLock, onGoto }: Props & { item: Item }) {
  const [editing, setEditing] = useState(false);
  const f = item.f;
  const used = fields.filter((x) => x.value?.refs.some((r) => (r.now ?? r.ref) === f.ref)).map((x) => x.line.label);
  let src: ReactNode;
  if (f.sourceMessageId) src = <MessageBlock messageId={f.sourceMessageId} link={f.source} />;
  else if (item.past) src = <p className="h-srcnote">Un état plus ancien de ce fragment, gardé pour le dossier à une date.</p>;
  else if (f.sources > 1) src = <p className="h-srcnote">{item.n === "D" ? `Déduit de ${String(f.sources)} messages, aucun ne le dit tout seul.` : `Vu dans ${String(f.sources)} messages.`}</p>;
  else if (f.sources === 1) src = <p className="h-srcnote">Le message d'origine n'est plus dans mes archives.</p>;
  else if (item.by) src = <p className="h-srcnote">Rapporté par {item.by}, le message n'a pas été gardé.</p>;
  else if (f.corrected) src = <p className="h-srcnote">Écrit par {f.corrected.by ?? data.name} sur le site.</p>;
  else src = <p className="h-srcnote">Sans source : noté avant que je garde les messages d'origine.</p>;
  return (
    <>
      <span className="h-ptab">{item.drawer.label}</span>
      <div className="h-pmeta">
        <b style={{ fontFamily: "var(--px)", fontWeight: 400 }}>{item.code}</b>
        <span>
          noté le {dmy(f.createdAt)} à {clock(f.createdAt, TIME_ZONE)}
        </span>
        <Marks m={item.m} />
        <Stamp item={item} />
      </div>
      {editing ? <Correction item={item} memberId={data.id} onLock={onLock} onDone={() => { setEditing(false); }} /> : <p className="h-pval">{f.content}</p>}
      {f.corrected && (
        <p className="h-srcnote">
          Corrigé le {dm(f.corrected.at)}
          {f.corrected.by ? ` par ${f.corrected.by}` : ""}
          {f.corrected.reason ? ` : « ${f.corrected.reason} »` : ""}. Avant : <s>{f.corrected.before}</s>
        </p>
      )}
      {used.length > 0 && <p className="h-srcnote">Utilisé dans : {used.join(", ")}</p>}
      <span className="h-ph3">SOURCE</span>
      {src}
      <div className="h-pfoot">
        {!item.past && (
          <button type="button" className="h-linkb" onClick={() => { onGoto(item); }}>
            Voir dans les tiroirs
          </button>
        )}
        <span className="h-sp" />
        {data.canEdit && !editing && !item.past && at === null && (
          <button type="button" className="h-ink-button" onClick={() => { setEditing(true); }}>
            Corriger
          </button>
        )}
      </div>
    </>
  );
}

/** Correcting or removing a fragment: saved, then ARCHIVE-9 follows up, step by step. */
function Correction({ item, memberId, onLock, onDone }: { item: Item; memberId: string; onLock: (locked: boolean) => void; onDone: () => void }) {
  const client = useQueryClient();
  const [text, setText] = useState(item.f.content);
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: request } = useRequest(requestId);
  const working = isWorking(request, requestId);
  const save = useMutation({
    mutationFn: (action: "correct" | "remove") => postJson<{ requestId: string }>(`/api/facts/${item.f.id}`, action === "remove" ? { action, reason } : { action, content: text.trim(), reason }),
    onSuccess: (result) => {
      setRequestId(result.requestId);
    },
  });
  const finished = request?.status === "done" || request?.status === "failed";
  useEffect(() => {
    onLock(working || save.isPending);
  }, [working, save.isPending, onLock]);
  useEffect(() => {
    if (finished) void client.invalidateQueries({ queryKey: ["dossier", memberId] });
  }, [finished, client, memberId]);
  const sent = requestId !== null;
  return (
    <div className="h-pform">
      <label htmlFor="e-text">La bonne version</label>
      <textarea id="e-text" rows={3} value={text} disabled={sent} autoFocus onChange={(e) => { setText(e.target.value); }} />
      <label htmlFor="e-why">Pourquoi (obligatoire pour retirer)</label>
      <textarea id="e-why" style={{ minHeight: 44 }} value={reason} disabled={sent} placeholder="ex. : je suis en master, pas en licence" onChange={(e) => { setReason(e.target.value); }} />
      {save.error && <p className="h-srcnote">{save.error.message === "too_many" ? "Beaucoup de corrections aujourd'hui : réessaie demain." : save.error.message}</p>}
      {!sent ? (
        <div className="h-pfoot">
          <button type="button" className="h-ink-button h-ghost" disabled={save.isPending || reason.trim().length < 3} onClick={() => { save.mutate("remove"); }}>
            Retirer ce fragment
          </button>
          <span className="h-sp" />
          <button type="button" className="h-ink-button h-ghost" disabled={save.isPending} onClick={onDone}>
            Annuler
          </button>
          <button type="button" className="h-ink-button" disabled={save.isPending || !text.trim() || text.trim() === item.f.content} onClick={() => { save.mutate("correct"); }}>
            Enregistrer
          </button>
        </div>
      ) : (
        finished && (
          <div className="h-pfoot">
            <span className="h-sp" />
            <button type="button" className="h-ink-button h-ghost" onClick={onDone}>
              Revenir à la fiche
            </button>
          </div>
        )
      )}
      <Process request={request} />
    </div>
  );
}

/* ---------- a figure of the band ---------- */

function CalcCard({ data, at, which }: { data: Dossier; at: string | null; which: string }) {
  const s = data.stats;
  const guild = s?.weeks.reduce((n, w) => n + w.n, 0) ?? 0;
  let head: ReactNode;
  if (which === "actif") {
    const peak = s ? busiestHours(s.heat) : null;
    const hours = Array.from({ length: 24 }, (_, h) => s?.heat.reduce((n, row) => n + (row[h] ?? 0), 0) ?? 0);
    const mx = Math.max(1, ...hours);
    head = (
      <>
        <span className="h-ptab">ACTIF SURTOUT</span>
        <p className="h-pval">{peak ? `${String(peak[0])} h – ${String(peak[1])} h` : "Aucun message en 90 jours"}</p>
        {peak && (
          <>
            <p className="h-srcnote">La plage la plus courte qui contient la moitié de ses messages.</p>
            <div className="h-hbars">
              {hours.map((v, i) => (
                <i key={i} style={{ height: `${((v / mx) * 100).toFixed(0)}%` }} />
              ))}
            </div>
            <div className="h-hx2">
              <span>0 h</span>
              <span>12 h</span>
              <span>23 h</span>
            </div>
          </>
        )}
      </>
    );
  } else if (which === "msgs") {
    const total = Math.max(1, s?.channels.reduce((n, c) => n + c.n, 0) ?? 0);
    head = (
      <>
        <span className="h-ptab">MESSAGES ARCHIVÉS</span>
        <p className="h-pval">{formatCount(at && s ? s.weeks.filter((w) => w.week <= at).reduce((n, w) => n + w.n, 0) : data.messages)}</p>
        <div className="h-plist">
          {(s?.channels ?? []).map((c) => (
            <div key={c.name ?? "-"}>
              <span>{c.name ? `#${c.name}` : "salons privés"}</span>
              <em>{Math.round((c.n / total) * 100)} %</em>
            </div>
          ))}
        </div>
      </>
    );
  } else if (which === "depuis") {
    head = (
      <>
        <span className="h-ptab">SUR LE SERVEUR DEPUIS</span>
        <p className="h-pval">{dmy(data.firstSeenAt)}</p>
        <p className="h-srcnote">Le jour où je l'ai vu pour la première fois, pas celui de son arrivée sur Discord.</p>
      </>
    );
  } else {
    head = (
      <>
        <span className="h-ptab">DERNIER MESSAGE</span>
        <p className="h-pval">{s?.lastAt ? `${dmy(s.lastAt)} à ${clock(s.lastAt, TIME_ZONE)}` : "Aucun sur le serveur"}</p>
        {s?.lastAt && <p className="h-srcnote">{s.lastChannel ? `Dans #${s.lastChannel}.` : "Dans un salon privé."}</p>}
      </>
    );
  }
  return (
    <>
      {head}
      <span className="h-ph3">SOURCE</span>
      <p className="h-srcnote">
        Calculé sur mes archives à l'ouverture de la page : {formatCount(guild)} messages de {data.name} sur le serveur{which === "actif" ? ", 90 derniers jours" : ""}. Sans le modèle.
      </p>
    </>
  );
}

/* ---------- someone around ---------- */

/** One change between ARCHIVE-9 and them: its words, what moved, the message behind it. */
function EventCard({ event: e }: { event: Dossier["events"][number] }) {
  const d = eventDay(e, Date.now());
  const when = new Date(e.createdAt);
  return (
    <>
      <span className="h-ptab" style={cc("var(--sticky)")}>
        ENTRE NOUS
      </span>
      <div className="h-pmeta">
        <span>
          {when.toLocaleDateString("fr-FR", { weekday: "short", timeZone: TIME_ZONE })} {dmy(e.createdAt)}, {clock(e.createdAt, TIME_ZONE)}
        </span>
        <span>{d === 0 ? "aujourd'hui" : d === 1 ? "hier" : `il y a ${String(d)} j`}</span>
      </div>
      <p className="h-pval">{e.reason}</p>
      <div className="h-dls">
        <Deltas e={e} />
      </div>
      <span className="h-ph3">SOURCE</span>
      {e.sourceMessageId ? <MessageBlock messageId={e.sourceMessageId} /> : <p className="h-srcnote">Je n'ai pas noté le message qui l'a fait bouger.</p>}
    </>
  );
}

function PeerCard({ peer, items, onOpen }: Props & { peer: { id: string; name: string; avatar: string | null; n: number } }) {
  const known = linkFacts(items, peer.name);
  return (
    <>
      <span className="h-ptab">ENTOURAGE</span>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Avatar id={peer.id} name={peer.name} hash={peer.avatar} size={48} />
        <p className="h-pval">{peer.name}</p>
      </div>
      <div className="h-pmeta">
        <span>{peer.n} échanges en 90 jours</span>
        <span>réponses + mentions</span>
      </div>
      {known.length ? (
        <>
          <span className="h-ph3">CE QUE J'EN SAIS</span>
          <div className="h-frs">
            {known.slice(0, 6).map((it) => (
              <FragRow key={it.key} item={it} onOpen={onOpen} />
            ))}
          </div>
        </>
      ) : (
        <p className="h-srcnote">Aucun fragment sur eux deux, seulement le compte des messages.</p>
      )}
      <div className="h-pfoot">
        <span className="h-sp" />
        <Link className="h-ink-button h-ghost" to={`/dossiers/${peer.id}`} style={{ textDecoration: "none" }}>
          Ouvrir le dossier de {peer.name}
        </Link>
      </div>
    </>
  );
}
