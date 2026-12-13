import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useParams, useSearchParams } from "react-router";
import { getJson, HttpError, postJson, type Dossier as DossierData, type Fact, type FactNature, type MessageContext, type RelationEvent } from "../api.ts";
import { reliability, tilt } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { clock, formatCount, TIME_ZONE } from "../format.ts";
import "../dossier.css";

export const code = (n: number) => `F${String(n).padStart(3, "0")}`;

const DAY = 86_400_000;
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dayKey = (d: Date) => d.toLocaleDateString("fr-CA", { timeZone: TIME_ZONE });
const parts = (iso: string | Date) => {
  const [y = "", m = "1", d = "1"] = dayKey(new Date(iso)).split("-");
  return { y, m: Number(m), d: Number(d) };
};
const dm = (iso: string | Date) => {
  const p = parts(iso);
  return `${String(p.d)} ${MONTHS[p.m - 1] ?? ""}`;
};
const dmy = (iso: string | Date) => `${dm(iso)} ${parts(iso).y}`;
/** Calendar days since, in the site's time zone. */
const daysSince = (iso: string | Date, now = new Date()) => Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(new Date(iso)))) / DAY);
const agoDays = (days: number, iso: string | Date) => (days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : days < 7 ? `il y a ${String(days)} j` : dm(iso));
const fr1 = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const signed = (n: number) => (Math.abs(n) < 0.05 ? "0" : (n > 0 ? "+" : "−") + fr1(Math.abs(n)));
const norm = (s: string) =>
  Array.from(s, (c) => {
    const n = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    return n.length === c.length ? n : c;
  }).join("");

type Nat = "F" | "R" | "J" | "D";
const NAT_OF: Record<FactNature, Nat> = { fact: "F", reported: "R", probable_joke: "J", inference: "D" };
const NAT: Record<Nat, { chip: string; ink: string; light: string; tilt: number; dashed?: boolean; kw: string }> = {
  F: { chip: "FAIT", ink: "#1a1a20", light: "#e9e9ee", tilt: -2, kw: "fait faits certain sur" },
  R: { chip: "RAPPORTÉ", ink: "#1d4f7a", light: "#7cc4ff", tilt: 3, kw: "rapporte rapportes selon dit par" },
  J: { chip: "POUR RIRE", ink: "#7a5400", light: "#f5c04a", tilt: -7, kw: "pour rire blague blagues humour" },
  D: { chip: "DÉDUIT ?", ink: "#5a3a8a", light: "#c4a0ff", tilt: 1, dashed: true, kw: "deduit deduits devine suppose" },
};
const STATE = {
  new: { label: "Noté cette semaine", color: "#ff8a95", kw: "nouveau nouveaux semaine recent recents derniers" },
  fixed: { label: "Corrigé", color: "#6ee7a8", kw: "corrige corriges correction modifie" },
  weak: { label: "Peu sûr", color: "#f5c04a", kw: "peu sur doute douteux fiabilite verifier faible" },
  nosrc: { label: "Sans message source", color: "#b9b9c3", kw: "sans source aucune" },
} as const;
type StateKey = keyof typeof STATE;
const WORD = ["", "douteux", "à vérifier", "probable", "plutôt sûr", "sûr"];

type TokType = "nat" | "by" | "state" | "drawer";
interface Tok {
  type: TokType;
  v: string;
}
interface Drawer {
  key: string;
  label: string;
  color: string;
  personal: boolean;
  createdAt?: string;
  reason?: string | null;
}
interface Item {
  f: Fact;
  key: string;
  n: Nat;
  m: number;
  days: number;
  code: string;
  by: string | null;
  drawer: Drawer;
}
type Sort = "recent" | "sure" | "number";
type Density = "list" | "cards";

const TEST: Record<TokType, (i: Item, v: string) => boolean> = {
  nat: (i, v) => i.n === v,
  by: (i, v) => i.by === v,
  state: (i, v) => (v === "new" ? i.days <= 7 : v === "fixed" ? i.f.corrected !== null : v === "weak" ? i.m <= 2 : !i.f.sourceMessageId),
  drawer: (i, v) => i.f.category === v,
};
const SORTS: Record<Sort, (a: Item, b: Item) => number> = {
  recent: (a, b) => a.days - b.days || b.f.number - a.f.number,
  sure: (a, b) => b.m - a.m || a.days - b.days,
  number: (a, b) => a.f.number - b.f.number,
};
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobile = () => matchMedia("(max-width: 760px)").matches;
const cc = (color: string) => ({ ["--cc" as string]: color }) as CSSProperties;

function savedDensity(): Density | null {
  try {
    const v = localStorage.getItem("a9-dossier-density");
    return v === "list" || v === "cards" ? v : null;
  } catch {
    return null;
  }
}

/** The search words, marked in a text. */
function hl(text: string, qn: string): ReactNode {
  if (!qn) return text;
  const n = norm(text);
  const out: ReactNode[] = [];
  let i = 0;
  let j = n.indexOf(qn, i);
  while (j !== -1) {
    out.push(text.slice(i, j), <mark key={j}>{text.slice(j, j + qn.length)}</mark>);
    i = j + qn.length;
    j = n.indexOf(qn, i);
  }
  out.push(text.slice(i));
  return out;
}

function Marks({ m }: { m: number }) {
  return (
    <span className="marks" role="img" aria-label={`fiabilité ${String(m)} sur 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className={i < m ? "on" : undefined} />
      ))}
    </span>
  );
}

const stampText = (i: Item) => (i.n === "R" ? (i.by ? `SELON ${i.by.toUpperCase()}` : "RAPPORTÉ") : NAT[i.n].chip);
function Stamp({ item, size }: { item: Item; size: "xs" | "sm" | "lg" }) {
  const nat = NAT[item.n];
  return (
    <span className={`stamp ${size}${nat.dashed ? " dashed" : ""}`} style={{ color: nat.ink, ["--r" as string]: `${String(nat.tilt * (size === "lg" ? 1 : 0.4))}deg` }}>
      {stampText(item)}
    </span>
  );
}
const Fixed = ({ item }: { item: Item }) => (item.f.corrected ? <i className="fixed">corrigé</i> : null);

function Label({ drawer }: { drawer: Drawer }) {
  return (
    <span className="lbl">
      <i style={cc(drawer.color)} />
      <span>{drawer.label}</span>
    </span>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const W = 100;
  const H = 20;
  const mn = Math.min(...values);
  const span = Math.max(...values) - mn;
  const y = (v: number) => (span ? H - 3 - ((v - mn) / span) * (H - 6) : H / 2).toFixed(1);
  let p = `M0 ${y(values[0] ?? 0)}`;
  for (let i = 1; i < values.length; i++) p += ` H${((i / (values.length - 1)) * W).toFixed(1)} V${y(values[i] ?? 0)}`;
  return (
    <svg viewBox={`0 0 ${String(W)} ${String(H)}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={p} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** The archived message, read here first; Discord second. */
function MessageBlock({ messageId, link }: { messageId: string; link?: string | null }) {
  const { data, isPending } = useQuery({ queryKey: ["message", messageId], queryFn: () => getJson<MessageContext>(`/api/messages/${messageId}`) });
  const target = data?.messages?.find((m) => m.isTarget);
  const discord = data?.link ?? link ?? null;
  return (
    <>
      {isPending && <p className="srcnote">Je cherche dans mes archives…</p>}
      {data && !data.found && <p className="srcnote">Ce message n'est plus dans mes archives.</p>}
      {data?.found && data.hidden && <p className="srcnote">{data.isDm ? "Message privé : seul son auteur le voit ici." : "Salon privé : son contenu reste sur Discord."}</p>}
      {target && !data?.hidden && (
        <div className="msg">
          <span>
            <Avatar id={target.id} name={target.author} hash={null} size={28} />
          </span>
          <div>
            <div className="mh">
              <b>{target.author}</b>
              <span>
                {data?.isDm ? "message privé" : `#${data?.channelName ?? "salon"}`} · {dm(target.at)} {clock(target.at, TIME_ZONE)}
              </span>
            </div>
            <p>{target.content || "(sans texte)"}</p>
          </div>
        </div>
      )}
      {discord && (
        <a className="dlink" href={discord} target="_blank" rel="noreferrer noopener">
          Voir sur Discord ↗
        </a>
      )}
    </>
  );
}

function SourceBlock({ item, name }: { item: Item; name: string }) {
  const f = item.f;
  let note: string | null = null;
  if (!f.sourceMessageId) {
    if (f.sources > 1) note = item.n === "D" ? `Déduit de ${String(f.sources)} messages, aucun ne le dit tout seul.` : `Vu dans ${String(f.sources)} messages.`;
    else if (f.sources === 1) note = "Le message d'origine n'est plus dans mes archives.";
    else if (item.by) note = `Rapporté par ${item.by}, le message n'a pas été gardé.`;
    else if (f.corrected) note = `Écrit par ${f.corrected.by ?? name} sur le site.`;
    else note = "Sans source : noté avant que je garde les messages d'origine.";
  }
  return (
    <div className="src">
      <span className="lab">Source</span>
      {f.sourceMessageId ? (
        <MessageBlock messageId={f.sourceMessageId} link={f.source} />
      ) : (
        <>
          <p className="srcnote">{note}</p>
          {f.source && (
            <a className="dlink" href={f.source} target="_blank" rel="noreferrer noopener">
              Voir sur Discord ↗
            </a>
          )}
        </>
      )}
    </div>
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
    mutationFn: (action: "correct" | "remove") =>
      postJson<{ requestId: string }>(`/api/facts/${item.f.id}`, action === "remove" ? { action, reason } : { action, content: text.trim(), reason }),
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
    <div className="pform">
      <p>Ce que j'ai retenu : « {item.f.content} »</p>
      <label htmlFor="e-text">La bonne version</label>
      <textarea
        id="e-text"
        rows={3}
        value={text}
        disabled={sent}
        autoFocus
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <label htmlFor="e-why">Pourquoi (obligatoire pour retirer)</label>
      <input
        id="e-why"
        value={reason}
        disabled={sent}
        placeholder="ex. : je suis en master, pas en licence"
        onChange={(e) => {
          setReason(e.target.value);
        }}
      />
      {save.error && <p style={{ color: "#8a2a33", margin: 0 }}>{save.error.message === "too_many" ? "Beaucoup de corrections aujourd'hui : réessaie demain." : save.error.message}</p>}
      {!sent ? (
        <div className="row-wrap">
          <button type="button" className="ink-button" disabled={save.isPending || !text.trim() || text.trim() === item.f.content} onClick={() => { save.mutate("correct"); }}>
            Enregistrer
          </button>
          <button type="button" className="ink-button ghost" disabled={save.isPending || reason.trim().length < 3} onClick={() => { save.mutate("remove"); }}>
            Retirer ce fragment
          </button>
          <button type="button" className="ink-link" disabled={save.isPending} onClick={onDone}>
            Annuler
          </button>
        </div>
      ) : (
        finished && (
          <div className="row-wrap">
            <button type="button" className="ink-link" onClick={onDone}>
              Revenir à la fiche
            </button>
          </div>
        )
      )}
      <Process request={request} />
    </div>
  );
}

/** A fragment in full, pulled out over the veil. */
function Pulled({
  item,
  list,
  data,
  editing,
  locked,
  onStep,
  onClose,
  onEdit,
  onLock,
}: {
  item: Item;
  list: Item[];
  data: DossierData;
  editing: boolean;
  locked: boolean;
  onStep: (dir: number) => void;
  onClose: () => void;
  onEdit: (on: boolean) => void;
  onLock: (locked: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = list.findIndex((x) => x.key === item.key);
  const f = item.f;
  useEffect(() => {
    if (!editing) ref.current?.focus();
  }, [editing, item.key]);
  return (
    <div className="fcard pulled" role="dialog" aria-modal="true" aria-label={`Fragment ${item.code}`} tabIndex={-1} ref={ref} style={cc(item.drawer.color)}>
      <span className="ptab">{item.code}</span>
      <button type="button" className="pclose" aria-label="Ranger la fiche" disabled={locked} onClick={onClose}>
        ×
      </button>
      <div className="phead">
        <span className="dchip">
          <i />
          {item.drawer.label}
        </span>
        <span>#{f.ref}</span>
        {item.days <= 7 && <span style={{ color: "#8a2a33" }}>nouveau</span>}
      </div>
      <div className="ptop">
        <Stamp item={item} size="lg" />
        <span className="relw">
          <Marks m={item.m} /> {WORD[item.m]}
        </span>
      </div>
      {editing ? (
        <Correction
          item={item}
          memberId={data.id}
          onLock={onLock}
          onDone={() => {
            onEdit(false);
          }}
        />
      ) : (
        <p className="ptext">{f.content}</p>
      )}
      <dl className="pmeta">
        <div>
          <dt>noté</dt>
          <dd>
            le {dmy(f.createdAt)} à {clock(f.createdAt, TIME_ZONE)}
          </dd>
        </div>
        {f.corrected && (
          <div>
            <dt>corrigé</dt>
            <dd>
              {agoDays(daysSince(f.corrected.at), f.corrected.at)}
              {f.corrected.by ? ` par ${f.corrected.by}` : ""}
              {f.corrected.reason ? ` : « ${f.corrected.reason} »` : ""}
              <s>{f.corrected.before}</s>
            </dd>
          </div>
        )}
      </dl>
      <SourceBlock item={item} name={data.name} />
      <div className="pfoot">
        <div className="pnav">
          <button type="button" aria-label="Fiche précédente" disabled={idx <= 0 || editing} onClick={() => { onStep(-1); }}>
            ◂
          </button>
          <span>{idx < 0 ? "hors filtre" : `${String(idx + 1)} sur ${String(list.length)}`}</span>
          <button type="button" aria-label="Fiche suivante" disabled={idx < 0 || idx >= list.length - 1 || editing} onClick={() => { onStep(1); }}>
            ▸
          </button>
        </div>
        {data.canEdit && !editing && (
          <button type="button" className="ink-button" onClick={() => { onEdit(true); }}>
            Corriger
          </button>
        )}
      </div>
    </div>
  );
}

/** The folder band: who, the report, where we stand. */
function Folder({ data, count, onNous }: { data: DossierData; count: number; onNous: () => void }) {
  const r = data.relationship;
  const h = data.history;
  const delta = (k: "affinity" | "trust") => (h.at(-1)?.[k] ?? 0) - (h[0]?.[k] ?? 0);
  const moved = (k: "affinity" | "trust") => (Math.abs(delta(k)) < 0.05 ? "stable sur 30 j" : `${signed(delta(k))} en 30 j`);
  return (
    <section className="folder" aria-label={`Le dossier de ${data.name}`}>
      <span className="ftab">DOSSIER N°{data.id}</span>
      <article className="paper idc">
        <span className="photo">
          <Avatar id={data.id} name={data.name} hash={data.avatar} size={64} />
        </span>
        <div>
          <h1>{data.name}</h1>
          {data.aliases.length > 0 && <p className="alias">alias : {data.aliases.join(", ")}</p>}
          <dl className="idf">
            <div>
              <dt>ouvert le</dt>
              <dd>{dmy(data.firstSeenAt)}</dd>
            </div>
            {data.changedAt && (
              <div>
                <dt>modifié</dt>
                <dd>{agoDays(daysSince(data.changedAt), data.changedAt)}</dd>
              </div>
            )}
            <div>
              <dt>messages</dt>
              <dd>{formatCount(data.messages)}</dd>
            </div>
            <div>
              <dt>fragments</dt>
              <dd>{formatCount(count)}</dd>
            </div>
          </dl>
        </div>
        {data.tagline && (
          <p className="tagnote" style={tilt(data.tagline, 1.6)}>
            « {data.tagline} »
          </p>
        )}
        {(data.isMine || data.isBot) && (
          <span className="stamp idstamp" style={data.isMine ? undefined : { color: "#4f5662" }}>
            {data.isMine ? "C'EST TOI" : "BOT"}
          </span>
        )}
      </article>
      <article className="paper report">
        <span className="rhead">RAPPORT</span>
        <p>{data.summary ?? "Pas encore assez de fragments pour en écrire un."}</p>
        {data.isMine && <p className="mine">Tu peux corriger ou retirer chaque fragment : ouvre-le, puis « Corriger ». Pour tout effacer, tape /oublie-moi sur Discord.</p>}
        {data.summaryAt && (
          <div className="rfoot">
            <span>réécrit {agoDays(daysSince(data.summaryAt), data.summaryAt)}</span>
          </div>
        )}
      </article>
      <article className="paper relm">
        <span className="rhead">ENTRE NOUS</span>
        {r ? (
          <>
            <div className="duo">
              <div>
                <span className="lab">Affinité</span>
                <b className="aff">{signed(r.affinity)}</b>
                <Spark values={h.map((x) => x.affinity)} color="#b3202f" />
                <small>{moved("affinity")}</small>
              </div>
              <div>
                <span className="lab">Confiance</span>
                <b className="tru">{fr1(r.trust)}</b>
                <Spark values={h.map((x) => x.trust)} color="#1d4f7a" />
                <small>{moved("trust")}</small>
              </div>
            </div>
            <div className="relm-foot">
              {r.feeling ? <span className="stamp feel">{r.feeling.toUpperCase()}</span> : <span />}
              <button type="button" className="ink-link" onClick={onNous}>
                Tout voir
              </button>
            </div>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 13.5 }}>Je ne lui ai jamais vraiment parlé.</p>
        )}
      </article>
    </section>
  );
}

interface Geometry {
  W: number;
  x: (i: number) => number;
}
const L = 4;
const R = 60;
const CH = 96;

function Curve({ vals, color, dots, isAff, width, hover }: { vals: number[]; color: string; dots: number[]; isAff: boolean; width: number; hover: number | null }) {
  if (!width || vals.length < 2) return null;
  const T = 10;
  const B = 10;
  let mn = Math.min(...vals);
  let mx = Math.max(...vals);
  if (mx - mn < 1) {
    const mid = (mx + mn) / 2;
    mn = mid - 0.5;
    mx = mid + 0.5;
  }
  const pad = (mx - mn) * 0.2;
  mn -= pad;
  mx += pad;
  const x = (i: number) => L + (i / (vals.length - 1)) * (width - L - R);
  const y = (v: number) => T + (1 - (v - mn) / (mx - mn)) * (CH - T - B);
  let p = `M${x(0).toFixed(1)} ${y(vals[0] ?? 0).toFixed(1)}`;
  for (let i = 1; i < vals.length; i++) p += ` H${x(i).toFixed(1)} V${y(vals[i] ?? 0).toFixed(1)}`;
  const last = vals.at(-1) ?? 0;
  return (
    <>
      <i className="guide" style={hover === null ? undefined : { left: x(hover) - 1 }} />
      <i className="pt" style={hover === null ? undefined : { left: x(hover), top: y(vals[hover] ?? 0) }} />
      <svg viewBox={`0 0 ${String(width)} ${String(CH)}`} aria-hidden="true">
        <line x1={L} x2={width - R} y1={CH - 1} y2={CH - 1} stroke="#cfc6b1" strokeWidth="2" />
        <path d={p} fill="none" stroke={color} strokeWidth="3" />
        {dots.map((i) => (
          <rect key={i} x={(x(i) - 3.5).toFixed(1)} y={(y(vals[i] ?? 0) - 3.5).toFixed(1)} width="7" height="7" fill={color} />
        ))}
        <text x={width - R + 10} y={(y(last) + 5).toFixed(1)} fill={color} fontFamily="Silkscreen, monospace" fontSize="14" style={{ paintOrder: "stroke", stroke: "#e9e4d6", strokeWidth: 4 }}>
          {isAff ? signed(last) : fr1(last)}
        </text>
      </svg>
    </>
  );
}

/** Days ago an event happened, the way the 30-day history counts them. */
const eventDay = (e: RelationEvent, now: number) => Math.max(0, Math.floor((now - Date.parse(e.createdAt)) / DAY));

function Deltas({ e }: { e: RelationEvent }) {
  return (
    <>
      {e.affinityDelta !== 0 && <span className="dlt aff">affinité {signed(e.affinityDelta)}</span>}
      {e.trustDelta !== 0 && <span className="dlt tru">confiance {signed(e.trustDelta)}</span>}
    </>
  );
}

function Slip({ e, day, hot }: { e: RelationEvent; day: number; hot: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`slip${hot ? " hot" : ""}`} data-day={day} style={tilt(e.reason, 0.8)}>
      <div className="stub">
        <time dateTime={e.createdAt}>{agoDays(day, e.createdAt)}</time>
      </div>
      <div className="sb">
        <div>
          <Deltas e={e} />
        </div>
        <p>{e.reason}</p>
        {e.sourceMessageId && (
          <>
            <button type="button" className="ink-link" aria-expanded={open} onClick={() => { setOpen(!open); }} style={{ alignSelf: "flex-start" }}>
              {open ? "Masquer le message" : "Voir le message"}
            </button>
            {open && (
              <div className="src">
                <MessageBlock messageId={e.sourceMessageId} />
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** Between us: thirty days of curves, and the slips of what made them move. */
function Nous({ data }: { data: DossierData }) {
  const r = data.relationship;
  const now = useMemo(() => Date.now(), []);
  const events = useMemo(() => [...data.events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)), [data.events]);
  const [shown, setShown] = useState(4);
  const [hover, setHover] = useState<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const fig = useRef<HTMLDivElement>(null);
  const slips = useRef<HTMLUListElement>(null);
  const pending = useRef<number | null>(null);
  const h = data.history;
  const last = h.length - 1;

  useLayoutEffect(() => {
    const el = fig.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth);
    });
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    const day = pending.current;
    if (day === null) return;
    pending.current = null;
    slips.current?.querySelector(`[data-day="${String(day)}"]`)?.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
    const t = setTimeout(() => {
      setFlash(null);
    }, 1600);
    return () => {
      clearTimeout(t);
    };
  }, [flash, shown]);

  if (!r) return <p className="empty-s">Je ne lui ai jamais vraiment parlé.</p>;

  const geo: Geometry = { W: width, x: (i) => L + (i / Math.max(1, last)) * (width - L - R) };
  const at = (clientX: number) => {
    const rect = fig.current?.getBoundingClientRect();
    if (!rect || !width) return null;
    return Math.max(0, Math.min(last, Math.round(((clientX - rect.left - L) / (width - L - R)) * last)));
  };
  const dayOf = (i: number) => last - i;
  const hoverDay = hover === null ? null : dayOf(hover);
  const dotsOf = (k: "affinityDelta" | "trustDelta") => [...new Set(events.filter((e) => e[k] !== 0).map((e) => last - eventDay(e, now)).filter((i) => i >= 0))];
  const pick = (clientX: number) => {
    const i = at(clientX);
    if (i === null) return;
    const day = dayOf(i);
    const k = events.findIndex((e) => eventDay(e, now) === day);
    if (k < 0) return;
    if (k >= shown) setShown(Math.ceil((k + 1) / 4) * 4);
    pending.current = day;
    setFlash(day);
  };
  const figProps = {
    onPointerMove: (e: ReactPointerEvent) => {
      setHover(at(e.clientX));
    },
    onPointerLeave: () => {
      setHover(null);
    },
    onClick: (e: ReactMouseEvent) => {
      pick(e.clientX);
    },
  };
  const point = hover === null ? null : h[hover];
  const tipLeft = hover === null ? 0 : geo.x(hover) + 16 + 250 > width ? Math.max(0, geo.x(hover) - 16 - 250) : geo.x(hover) + 16;
  const hoverEvents = hoverDay === null ? [] : events.filter((e) => eventDay(e, now) === hoverDay);

  return (
    <div className="nous">
      <article className="paper gp">
        <span className="rhead">30 DERNIERS JOURS</span>
        <div className="duo">
          <div>
            <span className="lab">Affinité</span>
            <b className="aff">{signed(r.affinity)}</b>
            <small>comment on me traite</small>
          </div>
          <div>
            <span className="lab">Confiance</span>
            <b className="tru">{fr1(r.trust)}</b>
            <small>ce que je crois de ce qui est dit</small>
          </div>
        </div>
        <div className={`charts${hover === null ? "" : " hov"}`} role="img" aria-label={`Affinité et confiance sur 30 jours : affinité ${signed(r.affinity)}, confiance ${fr1(r.trust)} aujourd'hui`}>
          <span className="lab aff">Affinité</span>
          <div className="fig" ref={fig} {...figProps}>
            <Curve vals={h.map((x) => x.affinity)} color="#b3202f" dots={dotsOf("affinityDelta")} isAff width={width} hover={hover} />
          </div>
          <span className="lab tru">Confiance</span>
          <div className="fig" {...figProps}>
            <Curve vals={h.map((x) => x.trust)} color="#1d4f7a" dots={dotsOf("trustDelta")} isAff={false} width={width} hover={hover} />
          </div>
          <div className="xaxis">
            <span>il y a 30 j</span>
            <span>aujourd'hui</span>
          </div>
          <div className="ctip" style={{ left: tipLeft, top: 20 }}>
            {point && hoverDay !== null && (
              <>
                <b>{agoDays(hoverDay, new Date(now - hoverDay * DAY))}</b>
                <div className="v">
                  <span className="va">affinité {signed(point.affinity)}</span>
                  <span className="vt">confiance {fr1(point.trust)}</span>
                </div>
                {hoverEvents.map((e, i) => (
                  <p key={i}>
                    <Deltas e={e} />
                    <br />
                    {e.reason}
                  </p>
                ))}
              </>
            )}
          </div>
        </div>
        {r.howTheyTreatMe && (
          <p className="how">
            <span className="lab">Comment on me traite</span>
            {r.howTheyTreatMe}
          </p>
        )}
        {r.feeling && (
          <span className="stamp feel" style={{ alignSelf: "flex-end" }}>
            {r.feeling.toUpperCase()}
          </span>
        )}
      </article>
      <section>
        <h3 className="h3">Ce qui a bougé entre nous</h3>
        {events.length === 0 ? (
          <p className="empty-s">Rien de notable ces 30 derniers jours.</p>
        ) : (
          <>
            <ul className="slips" ref={slips}>
              {events.slice(0, shown).map((e, i) => {
                const day = eventDay(e, now);
                return <Slip key={`${e.createdAt}-${String(i)}`} e={e} day={day} hot={day === hoverDay || day === flash} />;
              })}
            </ul>
            {events.length > shown && (
              <button type="button" className="ink-link slips-more" onClick={() => { setShown(shown + 4); }}>
                Afficher {Math.min(4, events.length - shown)} de plus
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}

interface Option {
  type: TokType | "frag";
  v: string;
  label: string;
  kw: string;
  n: number;
}

export function Dossier() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const asked = params.get("fragment");
  const { data, error } = useQuery({ queryKey: ["dossier", id], queryFn: () => getJson<DossierData>(`/api/dossiers/${id}`) });

  const [tab, setTab] = useState<"frag" | "nous">(params.get("onglet") === "entre-nous" ? "nous" : "frag");
  const [tokens, setTokens] = useState<Tok[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [density, setDensity] = useState<Density | null>(savedDensity);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [locked, setLocked] = useState(false);
  const [sugg, setSugg] = useState(false);
  const [act, setAct] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const weekRow = useRef<HTMLDivElement>(null);
  const work = useRef<HTMLElement>(null);
  const lastFocus = useRef<Element | null>(null);
  const lastItem = useRef<Item | null>(null);
  const qn = norm(q.trim());

  const drawers = useMemo<Drawer[]>(() => {
    if (!data) return [];
    const has = new Set(data.facts.map((f) => f.category));
    const all = data.categories.map((c) => ({ key: c.key, label: c.label.toUpperCase(), color: c.color, personal: c.personal ?? false, createdAt: c.createdAt, reason: c.reason }));
    const known = new Set(all.map((c) => c.key));
    // A fragment in a drawer the list doesn't know still gets one.
    const orphans = [...has].filter((k) => !known.has(k)).map((k) => ({ key: k, label: k.toUpperCase(), color: "#b9b9c3", personal: false }));
    return [...all.filter((d) => !d.personal), ...orphans, ...all.filter((d) => d.personal)].filter((d) => has.has(d.key));
  }, [data]);

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const byKey = new Map(drawers.map((d) => [d.key, d]));
    const now = new Date();
    return data.facts.map((f) => ({
      f,
      key: f.ref,
      n: NAT_OF[f.nature],
      m: reliability(f.confidence),
      days: daysSince(f.createdAt, now),
      code: code(f.number),
      by: f.reportedByName,
      drawer: byKey.get(f.category) ?? { key: f.category, label: f.category.toUpperCase(), color: "#b9b9c3", personal: false },
    }));
  }, [data, drawers]);

  const textHit = (i: Item) => !qn || norm(i.f.content).includes(qn) || i.code.toLowerCase().includes(qn) || i.f.ref.toLowerCase().includes(qn) || (i.by !== null && norm(i.by).includes(qn));
  const passes = (i: Item, skip?: TokType, noText = false) => {
    if (!noText && !textHit(i)) return false;
    const groups = new Map<TokType, string[]>();
    for (const t of tokens) groups.set(t.type, [...(groups.get(t.type) ?? []), t.v]);
    for (const [k, vs] of groups) if (k !== skip && !vs.some((v) => TEST[k](i, v))) return false;
    return true;
  };
  const drawerTok = tokens.find((t) => t.type === "drawer")?.v ?? null;
  const filtering = Boolean(qn) || tokens.length > 0;
  const beyondDrawer = Boolean(qn) || tokens.some((t) => t.type !== "drawer");
  const dens: Density = density ?? (items.length > 24 ? "list" : "cards");
  const pool = items.filter((i) => passes(i)).sort(SORTS[sort]);
  const visible = drawers.flatMap((d) => pool.filter((i) => i.f.category === d.key));

  // The fragment a link asked for opens once, when the dossier arrives.
  const askedDone = useRef(false);
  useEffect(() => {
    if (askedDone.current || !asked || items.length === 0) return;
    askedDone.current = true;
    const hit = items.find((i) => i.f.id === asked || i.f.ref === asked);
    if (hit) setOpen(hit.key);
  }, [asked, items]);

  // Sticky offsets: under the site header, and under the tools.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const head = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
      el.style.setProperty("--hh", `${String(head)}px`);
      const rail = el.querySelector<HTMLElement>(".rail");
      const stick = !mobile() ? (tools.current?.offsetHeight ?? 0) + 16 : rail ? rail.offsetHeight : 0;
      el.style.setProperty("--stick", `${String(stick)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    const head = document.querySelector(".masthead");
    if (head) ro.observe(head);
    if (tools.current) ro.observe(tools.current);
    addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      removeEventListener("resize", measure);
    };
  });

  const openItem = open ? (items.find((i) => i.key === open) ?? (editing ? lastItem.current : null)) : null;
  if (openItem) lastItem.current = openItem;
  const closeVeil = () => {
    if (locked) return;
    setOpen(null);
    setEditing(false);
    if (lastFocus.current instanceof HTMLElement && document.contains(lastFocus.current)) lastFocus.current.focus();
  };
  const openFact = (key: string) => {
    if (!open) lastFocus.current = document.activeElement;
    setOpen(key);
    setEditing(false);
  };
  const step = (dir: number) => {
    const i = visible.findIndex((x) => x.key === open);
    const next = visible[i + dir];
    if (next) setOpen(next.key);
  };

  useEffect(() => {
    if (!openItem) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [openItem]);

  // A fragment that left (removed) closes its card once nothing is running.
  useEffect(() => {
    if (open && !editing && !items.some((i) => i.key === open) && data) setOpen(null);
  }, [open, editing, items, data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (open) {
        if (e.key === "Escape") closeVeil();
        else if (!editing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          step(e.key === "ArrowLeft" ? -1 : 1);
        }
        return;
      }
      const el = document.activeElement;
      if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      if (e.key === "/") {
        e.preventDefault();
        setTab("frag");
        setTimeout(() => input.current?.focus(), 0);
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
    };
  });

  if (error instanceof HttpError && error.status === 404) {
    return (
      <main className="page">
        <p className="empty">Aucun dossier ici. Soit je ne connais pas cette personne, soit elle a quitté mes archives.</p>
        <Link to="/dossiers">← Les dossiers</Link>
      </main>
    );
  }
  if (!data) return <main className="page" aria-busy="true" />;

  const drawerOf = (k: string) => drawers.find((d) => d.key === k);
  const tokLabel = (t: Tok) =>
    t.type === "nat" ? NAT[t.v as Nat].chip : t.type === "by" ? `SELON ${t.v.toUpperCase()}` : t.type === "state" ? STATE[t.v as StateKey].label.toUpperCase() : (drawerOf(t.v)?.label ?? t.v);
  const tokColor = (t: Tok) => (t.type === "nat" ? NAT[t.v as Nat].light : t.type === "by" ? "#7cc4ff" : t.type === "state" ? STATE[t.v as StateKey].color : (drawerOf(t.v)?.color ?? "#b9b9c3"));

  const addTok = (t: Tok) => {
    setTokens((list) => {
      const base = t.type === "drawer" ? list.filter((x) => x.type !== "drawer") : list;
      return base.some((x) => x.type === t.type && x.v === t.v) ? base : [...base, t];
    });
    setQ("");
  };
  const scrollToWork = () => {
    const head = document.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0;
    const top = (work.current?.getBoundingClientRect().top ?? 0) + scrollY - head - 8;
    if (scrollY > top) scrollTo({ top, behavior: reduceMotion() ? "auto" : "smooth" });
  };
  const setDrawer = (k: string | null) => {
    setTokens((list) => {
      const rest = list.filter((x) => x.type !== "drawer");
      return k && k !== drawerTok ? [...rest, { type: "drawer", v: k }] : rest;
    });
    scrollToWork();
  };
  const clearAll = () => {
    setQ("");
    setTokens([]);
  };

  // Suggestions: the filters that help, with how many fragments each leaves.
  const words = qn ? qn.split(/\s+/).filter(Boolean) : [];
  const has = (t: TokType, v: string) => tokens.some((x) => x.type === t && x.v === v);
  const cnt = (t: TokType, v: string) => items.filter((i) => passes(i, t, true) && TEST[t](i, v)).length;
  const fits = (o: { label: string; kw: string }) => words.length === 0 || words.every((w) => norm(`${o.label} ${o.kw}`).includes(w));
  const prep = (list: Omit<Option, "n">[]) =>
    list
      .filter((o) => o.type !== "frag" && !has(o.type, o.v))
      .map((o) => ({ ...o, n: cnt(o.type as TokType, o.v) }))
      .filter((o) => o.n > 0 && fits(o));
  const groups: { title: string; opts: Option[]; hint?: string }[] = [];
  if (sugg) {
    const nat = prep((["R", "J", "D", "F"] as Nat[]).map((k) => ({ type: "nat", v: k, label: NAT[k].chip, kw: NAT[k].kw }))).filter((o) => words.length > 0 || o.v !== "F");
    if (nat.length) groups.push({ title: "Tampons", opts: nat, hint: words.length ? undefined : "Sans tampon, c'est un fait." });
    const reps = prep([...new Set(items.flatMap((i) => (i.by ? [i.by] : [])))].map((nm) => ({ type: "by", v: nm, label: `Selon ${nm}`, kw: "rapporte dit par" }))).sort((a, b) => b.n - a.n);
    if (reps.length) groups.push({ title: "Selon qui", opts: words.length ? reps : reps.slice(0, 5) });
    const states = prep((Object.keys(STATE) as StateKey[]).map((k) => ({ type: "state", v: k, label: STATE[k].label, kw: STATE[k].kw })));
    if (states.length) groups.push({ title: "À regarder", opts: states });
    if (words.length) {
      const drs = prep(drawers.map((d) => ({ type: "drawer", v: d.key, label: d.label, kw: "tiroir" })));
      if (drs.length) groups.push({ title: "Tiroirs", opts: drs });
      const frags = visible.slice(0, 5).map((i) => ({ type: "frag" as const, v: i.key, label: i.f.content, kw: "", n: 0 }));
      if (frags.length) groups.push({ title: `Fragments qui contiennent « ${q.trim()} »`, opts: frags });
    }
  }
  const opts = groups.flatMap((g) => g.opts);
  const active = Math.min(act, opts.length - 1);
  const choose = (o: Option | undefined) => {
    if (!o) return;
    setSugg(false);
    setAct(-1);
    if (o.type === "frag") openFact(o.v);
    else addTok({ type: o.type, v: o.v });
  };

  // The rail and the drawers.
  const big = items.length > 20;
  const tot = (k: string | null) => items.filter((i) => k === null || i.f.category === k).length;
  const hits = (k: string | null) => items.filter((i) => (k === null || i.f.category === k) && passes(i, "drawer")).length;
  const fresh = (k: string | null) => items.filter((i) => (k === null || i.f.category === k) && i.days <= 7).length;
  const max = Math.max(1, ...drawers.map((d) => tot(d.key)));
  const count = (k: string | null) => {
    const n = fresh(k);
    return (
      <span className="ri-n">
        {n > 0 && !beyondDrawer && <em>+{n}</em>}
        {beyondDrawer ? (
          <>
            {hits(k)}
            <small>/{tot(k)}</small>
          </>
        ) : (
          tot(k)
        )}
      </span>
    );
  };
  const railItem = (d: Drawer) => (
    <button key={d.key} type="button" className={`ri${beyondDrawer && !hits(d.key) ? " dim" : ""}`} aria-pressed={drawerTok === d.key} style={cc(d.color)} onClick={() => { setDrawer(d.key); }}>
      <Label drawer={d} />
      {count(d.key)}
      <i className="fill" style={{ width: `${Math.max(6, (tot(d.key) / max) * 60).toFixed(0)}%` }} />
    </button>
  );
  const personal = drawers.filter((d) => d.personal);

  const row = (i: Item) => (
    <button key={i.key} type="button" className={`row${i.days <= 7 ? " new" : ""}`} style={cc(i.drawer.color)} onClick={() => { openFact(i.key); }}>
      <span className="num">{i.code}</span>
      <span className="txt">
        {hl(i.f.content, qn)}
        {i.n !== "F" && <Stamp item={i} size="xs" />}
        <Fixed item={i} />
      </span>
      <span className="when">
        <Marks m={i.m} />
        <time dateTime={i.f.createdAt}>{agoDays(i.days, i.f.createdAt)}</time>
      </span>
    </button>
  );
  const card = (i: Item) => (
    <li key={i.key}>
      <button type="button" className={`card${i.days <= 7 ? " new" : ""}`} style={cc(i.drawer.color)} onClick={() => { openFact(i.key); }}>
        <span className="ctab">{i.code}</span>
        <span className="ctop">
          {i.n === "F" ? <span /> : <Stamp item={i} size="sm" />}
          <Marks m={i.m} />
        </span>
        <span className="ctext">
          {hl(i.f.content, qn)}
          <Fixed item={i} />
        </span>
        <span className="cfoot">
          <time dateTime={i.f.createdAt}>{agoDays(i.days, i.f.createdAt)}</time>
          <span>{i.f.sourceMessageId ? "source" : i.f.sources > 1 ? `${String(i.f.sources)} messages` : ""}</span>
        </span>
      </button>
    </li>
  );
  const list = (its: Item[], rest: number, d: Drawer | null) => {
    const more =
      rest > 0 && d ? (
        <button type="button" className={`more ${dens}`} onClick={() => { setDrawer(d.key); }}>
          Ouvrir le tiroir ({rest} de plus)
        </button>
      ) : null;
    return dens === "list" ? (
      <div className="ledger">
        {its.map(row)}
        {more}
      </div>
    ) : (
      <>
        <ul className="cards">{its.map(card)}</ul>
        {more}
      </>
    );
  };

  let body: ReactNode;
  const week = !drawerTok && !beyondDrawer && big ? items.filter((i) => i.days <= 7).sort(SORTS.recent) : [];
  if (visible.length === 0) {
    body = (
      <div className="empty">
        <Sprite cell={3} mood="curious" still />
        <div>
          <p>{qn ? `Rien sur « ${q.trim()} »${tokens.length ? " avec ces filtres" : ""} dans le dossier de ${data.name}.` : items.length === 0 ? "Rien d'archivé pour l'instant." : "Aucun fragment avec ces filtres."}</p>
          {filtering && (
            <button type="button" className="link-btn" onClick={clearAll}>
              Tout réafficher
            </button>
          )}
          {qn && (
            <Link className="link-btn" to={`/archives?q=${encodeURIComponent(q.trim())}`}>
              Chercher dans toutes les archives
            </Link>
          )}
        </div>
      </div>
    );
  } else if (drawerTok) {
    const i = drawers.findIndex((d) => d.key === drawerTok);
    const next = drawers[(i + 1) % drawers.length];
    body = (
      <>
        {list(visible, 0, null)}
        {!beyondDrawer && next && next.key !== drawerTok && (
          <button type="button" className="nextd" onClick={() => { setDrawer(next.key); }}>
            Tiroir suivant : {next.label} ▸
          </button>
        )}
      </>
    );
  } else {
    body = drawers.map((d) => {
      const its = visible.filter((i) => i.f.category === d.key);
      if (!its.length) return null;
      const lim = beyondDrawer || !big ? its.length : 4;
      return (
        <section key={d.key} className="group" style={cc(d.color)}>
          <div className="ghead">
            <Label drawer={d} />
            <small>{beyondDrawer ? `${String(its.length)} sur ${String(tot(d.key))}` : tot(d.key)}</small>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="handle" aria-hidden="true" />
              <button type="button" className="gopen" aria-label={`Ouvrir le tiroir ${d.label}`} onClick={() => { setDrawer(d.key); }}>
                Ouvrir ▸
              </button>
            </span>
          </div>
          {list(its.slice(0, lim), its.length - lim, d)}
        </section>
      );
    });
  }
  const openDrawer = drawerTok ? drawerOf(drawerTok) : undefined;
  const ordered = [...tokens.keys()].sort((a, b) => Number(tokens[b]?.type === "drawer") - Number(tokens[a]?.type === "drawer"));

  return (
    <main className="page">
      <div className="ds" ref={root}>
        <Folder
          data={data}
          count={items.length}
          onNous={() => {
            setTab("nous");
            tabsRef.current?.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
          }}
        />

        <div className="tabs" role="tablist" ref={tabsRef}>
          <button type="button" role="tab" id="t-frag" aria-selected={tab === "frag"} aria-controls="v-frag" onClick={() => { setTab("frag"); }}>
            Fragments <b>{items.length}</b>
          </button>
          <button type="button" role="tab" id="t-nous" aria-selected={tab === "nous"} aria-controls="v-nous" onClick={() => { setTab("nous"); }}>
            Entre nous <b>{data.events.length}</b>
          </button>
        </div>
        <section className="work" ref={work}>
          <div id="v-frag" role="tabpanel" aria-labelledby="t-frag" hidden={tab !== "frag"}>
            <div className="tools" ref={tools}>
              <div className="sbox">
                <div
                  className="sfield"
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button")) input.current?.focus();
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true">
                    <path fill="currentColor" d="M1 0h3v1H1zM0 1h1v3H0zM4 1h1v3H4zM1 4h3v1H1zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6z" />
                  </svg>
                  {ordered.map((k) => {
                    const t = tokens[k];
                    if (!t) return null;
                    return (
                      <span key={`${t.type}:${t.v}`} className={`tok${t.type === "nat" && NAT[t.v as Nat].dashed ? " dashed" : ""}`} style={{ ["--c" as string]: tokColor(t) }}>
                        {tokLabel(t)}
                        <button
                          type="button"
                          aria-label={`Retirer le filtre ${tokLabel(t)}`}
                          onClick={() => {
                            setTokens(tokens.filter((_, j) => j !== k));
                            input.current?.focus();
                          }}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                  <input
                    ref={input}
                    type="text"
                    role="combobox"
                    aria-expanded={sugg}
                    aria-controls="sugg"
                    aria-autocomplete="list"
                    aria-activedescendant={sugg && active >= 0 ? `opt-${String(active)}` : undefined}
                    aria-label="Chercher ou filtrer les fragments"
                    placeholder={tokens.length ? "Affiner…" : "Chercher ou filtrer…"}
                    autoComplete="off"
                    spellCheck={false}
                    value={q}
                    onFocus={() => { setSugg(true); }}
                    onBlur={() => {
                      setSugg(false);
                      setAct(-1);
                    }}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setAct(-1);
                      setSugg(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        setSugg(true);
                        const n = opts.length;
                        if (!n) return;
                        setAct(e.key === "ArrowDown" ? (active + 1) % n : active <= 0 ? n - 1 : active - 1);
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        if (sugg && active >= 0) choose(opts[active]);
                        else setSugg(false);
                      } else if (e.key === "Escape") {
                        if (sugg) setSugg(false);
                        else if (q) setQ("");
                        e.stopPropagation();
                      } else if (e.key === "Backspace" && !q && tokens.length) {
                        setTokens(tokens.slice(0, -1));
                      }
                    }}
                  />
                  {filtering && (
                    <span className="scount">
                      {visible.length} sur {items.length}
                    </span>
                  )}
                  {filtering && (
                    <button type="button" className="sclear" onClick={clearAll}>
                      Effacer
                    </button>
                  )}
                  <kbd aria-hidden="true">/</kbd>
                </div>
                {sugg && (
                  <div
                    className="sugg"
                    id="sugg"
                    role="listbox"
                    aria-label="Suggestions"
                    onMouseDown={(e) => {
                      e.preventDefault();
                    }}
                  >
                    {groups.length === 0 ? (
                      <p className="hint" style={{ padding: "8px 0" }}>
                        {words.length ? `Aucun fragment ne contient « ${q.trim()} ».` : "Tous les filtres utiles sont déjà mis."}
                      </p>
                    ) : (
                      (() => {
                        let k = 0;
                        return groups.map((g) => (
                          <div key={g.title} className="sg" role="group" aria-label={g.title}>
                            <h4>{g.title}</h4>
                            {g.opts.map((o) => {
                              const n = k++;
                              const props = {
                                id: `opt-${String(n)}`,
                                role: "option",
                                "aria-selected": n === active,
                                className: "opt",
                                onMouseMove: () => {
                                  if (n !== active) setAct(n);
                                },
                                onClick: () => {
                                  choose(o);
                                },
                              };
                              if (o.type === "frag") {
                                const it = items.find((x) => x.key === o.v);
                                return (
                                  <div key={o.v} {...props}>
                                    <span className="onum">{it?.code}</span>
                                    <span className="otxt">{hl(o.label, qn)}</span>
                                  </div>
                                );
                              }
                              let lead: ReactNode;
                              if (o.type === "nat") {
                                const nat = NAT[o.v as Nat];
                                lead = (
                                  <>
                                    <span className={`look${nat.dashed ? " dashed" : ""}`} style={{ ["--c" as string]: nat.light }}>
                                      {nat.chip}
                                    </span>
                                    {o.v === "F" && <span>seulement</span>}
                                  </>
                                );
                              } else if (o.type === "by") {
                                lead = <span>{o.label}</span>;
                              } else if (o.type === "drawer") {
                                lead = (
                                  <>
                                    <i className="dot" style={cc(drawerOf(o.v)?.color ?? "#b9b9c3")} />
                                    <span className="pxl">{o.label}</span>
                                  </>
                                );
                              } else {
                                lead = (
                                  <>
                                    <i className="dot" style={cc(STATE[o.v as StateKey].color)} />
                                    <span>{o.label}</span>
                                  </>
                                );
                              }
                              return (
                                <div key={`${o.type}:${o.v}`} {...props}>
                                  {lead}
                                  <span className="n">{o.n}</span>
                                </div>
                              );
                            })}
                            {g.hint && <p className="hint">{g.hint}</p>}
                          </div>
                        ));
                      })()
                    )}
                  </div>
                )}
              </div>
              <div className="tools-end">
                <select
                  className="sel"
                  aria-label="Trier"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as Sort);
                  }}
                >
                  <option value="recent">Les plus récents</option>
                  <option value="sure">Les plus sûrs</option>
                  <option value="number">Par numéro</option>
                </select>
                <div className="density" role="group" aria-label="Affichage">
                  {(
                    [
                      ["list", "Registre", "M0 0h5v1H0zM0 2h5v1H0zM0 4h5v1H0z"],
                      ["cards", "Fiches", "M0 0h2v2H0zM3 0h2v2H3zM0 3h2v2H0zM3 3h2v2H3z"],
                    ] as const
                  ).map(([d, label, path]) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={dens === d}
                      onClick={() => {
                        setDensity(d);
                        try {
                          localStorage.setItem("a9-dossier-density", d);
                        } catch {
                          // private mode
                        }
                      }}
                    >
                      <svg width="10" height="10" viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true">
                        <path fill="currentColor" d={path} />
                      </svg>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div aria-live="polite">
              <div className="cab">
                <nav className="rail" aria-label="Tiroirs">
                  <button type="button" className="ri all" aria-pressed={drawerTok === null} onClick={() => { setDrawer(null); }}>
                    <span>TOUT LE CLASSEUR</span>
                    {count(null)}
                  </button>
                  {drawers.filter((d) => !d.personal).map(railItem)}
                  {personal.length > 0 && <p className="rail-sep">TIROIRS PERSO</p>}
                  {personal.map(railItem)}
                </nav>
                <div className="main">
                  {openDrawer && (
                    <div className="dhead">
                      <div>
                        <Label drawer={openDrawer} />
                        <small>
                          {beyondDrawer
                            ? `${String(visible.length)} sur ${String(tot(openDrawer.key))} fragments`
                            : `${String(tot(openDrawer.key))} fragment${tot(openDrawer.key) > 1 ? "s" : ""}`}
                        </small>
                        {openDrawer.personal && openDrawer.createdAt && (
                          <p className="dwhy">
                            Tiroir perso, je l'ai ouvert le {dm(openDrawer.createdAt)}
                            {openDrawer.reason ? ` : ${openDrawer.reason}` : ""}.
                          </p>
                        )}
                      </div>
                      <button type="button" className="gopen" onClick={() => { setDrawer(null); }}>
                        ◂ Tout le classeur
                      </button>
                    </div>
                  )}
                  {week.length > 0 && (
                    <section className="week">
                      <div className="week-head">
                        <Sprite cell={3} mood="amused" still />
                        <p>
                          Cette semaine, j'ai noté <b>{week.length} fragment{week.length > 1 ? "s" : ""}</b> dans son dossier.
                        </p>
                        <div className="wnav">
                          {[-1, 1].map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              aria-label={dir < 0 ? "Précédents" : "Suivants"}
                              onClick={() => {
                                const r = weekRow.current;
                                r?.scrollBy({ left: dir * r.clientWidth * 0.8, behavior: reduceMotion() ? "auto" : "smooth" });
                              }}
                            >
                              {dir < 0 ? "◂" : "▸"}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="week-row" ref={weekRow}>
                        {week.map((i) => (
                          <button key={i.key} type="button" className="mini" style={cc(i.drawer.color)} onClick={() => { openFact(i.key); }}>
                            <span className="ctab">{i.code}</span>
                            <span className="mtext">{i.f.content}</span>
                            <span className="cfoot">
                              <span>{i.drawer.label}</span>
                              <time dateTime={i.f.createdAt}>{agoDays(i.days, i.f.createdAt)}</time>
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  {body}
                </div>
              </div>
            </div>
          </div>
          <div id="v-nous" role="tabpanel" aria-labelledby="t-nous" hidden={tab !== "nous"}>
            {tab === "nous" && <Nous data={data} />}
          </div>
        </section>
      </div>

      {openItem &&
        createPortal(
          <div className="ds">
            <div
              className="veil"
              onClick={(e) => {
                if (e.target === e.currentTarget) closeVeil();
              }}
            >
              <Pulled item={openItem} list={visible} data={data} editing={editing} locked={locked} onStep={step} onClose={closeVeil} onEdit={setEditing} onLock={setLocked} />
            </div>
          </div>,
          document.body,
        )}
    </main>
  );
}
