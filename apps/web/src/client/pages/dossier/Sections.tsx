import type { ReactNode } from "react";
import type { Dossier, DossierStats } from "../../api.ts";
import { Avatar } from "../../components/Avatar.tsx";
import { Sprite } from "../../components/Sprite.tsx";
import { formatCount } from "../../format.ts";
import { busiestHours, linkFacts, NAT, NATURES, valueReliability, type Drawer, type FieldView, type Item } from "./model.ts";
import type { Open } from "./Pulled.tsx";
import { cc, dm, dmy, fr1, hl, MONTHS, signed } from "./util.tsx";

export function Marks({ m }: { m: number }) {
  return (
    <span className="h-marks" role="img" aria-label={`fiabilité ${String(m)} sur 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} className={i < m ? "h-on" : undefined} />
      ))}
    </span>
  );
}

export function Stamp({ item }: { item: Item }) {
  if (item.n === "F") return null;
  const nat = NAT[item.n];
  const text = item.n === "R" && item.by ? `SELON ${item.by.toUpperCase()}` : nat.text;
  return (
    <span className={`h-stamp${nat.dashed ? " h-dashed" : ""}`} style={{ color: nat.ink, ["--r" as string]: `${String(nat.tilt * 0.5)}deg` }}>
      {text}
    </span>
  );
}

/** A fragment's identifier, opening it; a dashed one when it left the dossier. */
export function Refs({ refs, items, onOpen }: { refs: { ref: string; now: string | null }[]; items: Item[]; onOpen: (o: Open) => void }) {
  return (
    <>
      {refs.map(({ ref, now }) => {
        const it = now ? items.find((i) => i.f.ref === now) : undefined;
        if (!it) {
          return (
            <span key={ref} className="h-ref h-gone" title="Ce fragment n'est plus dans le dossier">
              #{ref}
            </span>
          );
        }
        return (
          <span
            key={ref}
            className="h-ref"
            role="button"
            tabIndex={0}
            title={it.f.content}
            onClick={(e) => {
              e.stopPropagation();
              onOpen({ kind: "fact", key: it.key });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onOpen({ kind: "fact", key: it.key });
              }
            }}
          >
            #{now === ref ? ref : now}
          </span>
        );
      })}
    </>
  );
}

export function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const mx = Math.max(...values);
  const mn = Math.min(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - 3 - ((v - mn) / (mx - mn || 1)) * 20).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Sx({ id, no, title, meta, children }: { id: string; no: string; title: string; meta: ReactNode; children: ReactNode }) {
  return (
    <section className="h-sx" id={id}>
      <h2>
        <span className="h-no">{no}</span>
        {title}
        <i>{meta}</i>
      </h2>
      {children}
    </section>
  );
}

/* ---------- 01 identity ---------- */

export function Identity({ fields, items, name, fresh, onOpen }: { fields: FieldView[]; items: Item[]; name: string; fresh: (iso: string) => boolean; onOpen: (o: Open) => void }) {
  const base = fields.filter((f) => f.line.periods.length === 0);
  const known = base.filter((f) => f.value && !f.hidden).length;
  const row = (f: FieldView) => {
    const v = f.value;
    let cells: ReactNode[];
    if (f.locked) cells = [<span key="v" className="h-hid">MASQUÉ PAR {name.toUpperCase()}</span>, null, null, null, null];
    else if (!v) cells = [<span key="v" className="h-unk">INCONNU</span>, null, "—", "—", null];
    else {
      const m = valueReliability(v, items);
      const isNew = v.refs.some((r) => items.some((i) => i.f.ref === (r.now ?? r.ref) && fresh(i.f.createdAt)));
      cells = [
        <>
          {isNew && <i className="h-newdot" title="Nouveau depuis ta dernière visite" />}
          <span>{v.value}</span>
          {v.note && <span className="h-note">{v.note}</span>}
          {(v.unsure || (m !== null && m <= 2)) && <span className="h-weak">PEU SÛR</span>}
          {f.hidden && <span className="h-hid">MASQUÉ</span>}
        </>,
        m === null ? null : <Marks m={m} />,
        v.refs.length ? <Refs refs={v.refs} items={items} onOpen={onOpen} /> : v.by ? `par ${v.by}` : "—",
        dm(v.saidAt ?? v.validFrom),
        f.prev ? (
          <>
            <s>{f.prev.value}</s> <span>jusqu'au {dm(v.validFrom)}</span>
          </>
        ) : null,
      ];
    }
    return (
      <button key={f.line.key} type="button" className="h-tr" data-s onClick={() => { onOpen({ kind: "field", key: f.line.key }); }}>
        <span className="h-k">
          {f.line.label.toUpperCase()}
          {f.added && (
            <span className="h-pill" title={`Ligne que j'ai ajoutée le ${dmy(f.added.addedAt)}`}>
              AJOUTÉE
            </span>
          )}
        </span>
        <span className="h-v">{cells[0]}</span>
        <span className="h-m">{cells[1]}</span>
        <span className="h-s">{cells[2]}</span>
        <span className="h-d">{cells[3]}</span>
        <span className="h-o">{cells[4]}</span>
      </button>
    );
  };
  return (
    <Sx id="identite" no="01" title="IDENTITÉ" meta={`${String(known)} sur ${String(base.length)} connus`}>
      <div className="h-tbl">
        <div className="h-tr h-th" aria-hidden="true">
          <span>CHAMP</span>
          <span>VALEUR</span>
          <span>FIABILITÉ</span>
          <span>SOURCES</span>
          <span>NOTÉ LE</span>
          <span>AVANT</span>
        </div>
        {fields.map(row)}
      </div>
    </Sx>
  );
}

/* ---------- 02 rapport + opinion ---------- */

export function Rapport({ data, at, q, onNous }: { data: Dossier; at: string | null; q: string; onNous: () => void }) {
  const r = data.relationship;
  const text = data.summary ?? "";
  const paras = text.split(/\n+/).filter(Boolean);
  const h = data.history;
  const opin = data.isServer ? null : r ? (
    <div className="h-opin">
      <h3>CE QUE J'EN PENSE</h3>
      {r.feeling && (
        <div className="h-say">
          <Sprite cell={3} mood="amused" />
          <p>{r.feeling}</p>
        </div>
      )}
      {r.howTheyTreatMe && (
        <p className="h-how">
          <b>COMMENT {data.name.toUpperCase()} ME TRAITE</b>
          {r.howTheyTreatMe}
        </p>
      )}
      <div className="h-duo">
        <button type="button" onClick={onNous}>
          <span className="h-lab">AFFINITÉ</span>
          <b className="h-a">{signed(r.affinity)}</b>
          <Spark values={h.map((x) => x.affinity)} color="#b3202f" />
        </button>
        <button type="button" onClick={onNous}>
          <span className="h-lab">CONFIANCE</span>
          <b className="h-t">{fr1(r.trust)}</b>
          <Spark values={h.map((x) => x.trust)} color="#1d4f7a" />
        </button>
      </div>
    </div>
  ) : (
    <div className="h-opin">
      <h3>CE QUE J'EN PENSE</h3>
      <div className="h-say">
        <Sprite cell={3} mood="curious" />
        <p>On ne s'est encore jamais vraiment parlé.</p>
      </div>
    </div>
  );
  const older = at !== null && data.summaryAt !== null && at < data.summaryAt.slice(0, 10);
  return (
    <Sx id="rapport" no="02" title="RAPPORT" meta={data.summaryAt ? `réécrit le ${dmy(data.summaryAt)}` : "pas encore écrit"}>
      <div className="h-rap">
        <div>
          {older && data.summaryAt && <p className="h-rnote">Je ne garde que la dernière version du rapport : celle du {dmy(data.summaryAt)}.</p>}
          {text ? (
            <div className={`h-rtext${text.length < 500 ? " h-short" : ""}`}>
              {paras.map((p, i) => (
                <p key={i}>{hl(p, q.length >= 2 ? q : "")}</p>
              ))}
            </div>
          ) : (
            <p className="h-empty">Pas encore assez de fragments pour en écrire un.</p>
          )}
          {text && !data.isServer && (
            <div className="h-rmeta">
              <span>Ce que je relis avant de parler à {data.name}, juste après sa carte.</span>
              <span>Je le réécris quand son dossier bouge.</span>
            </div>
          )}
        </div>
        {opin}
      </div>
    </Sx>
  );
}

/* ---------- 03 activity ---------- */

const DAYS_LONG = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const plural = (n: number, word: string) => `${formatCount(n)} ${word}${n > 1 ? "s" : ""}`;

export function Activity({ stats, at, messages }: { stats: DossierStats; at: string | null; messages: number }) {
  const max = Math.max(1, ...stats.heat.flat());
  const peak = busiestHours(stats.heat);
  const heat = stats.heatTotal ? (
    <>
      <div className="h-heat" role="img" aria-label="Messages par jour et par heure, 90 derniers jours">
        {stats.heat.map((row, d) => [
          <span key={`d${String(d)}`}>{"LMMJVSD"[d]}</span>,
          ...row.map((v, hh) => (
            <i key={`${String(d)}-${String(hh)}`} style={{ background: `rgba(138,42,51,${(v ? 0.12 + (v / max) * 0.83 : 0.04).toFixed(2)})` }} data-tip={`${DAYS_LONG[d] ?? ""}, ${String(hh)} h – ${String(hh + 1)} h : ${plural(v, "message")}`} />
          )),
        ])}
      </div>
      <div className="h-hx">
        <span>0 h</span>
        <span>6 h</span>
        <span>12 h</span>
        <span>18 h</span>
        <span>23 h</span>
      </div>
      {peak && (
        <p className="h-hnote">
          Surtout {peak[0]} h – {peak[1]} h{peak[0] > peak[1] || peak[0] >= 21 ? ", tard le soir" : ""}.
        </p>
      )}
    </>
  ) : (
    <p className="h-empty">Aucun message ces 90 derniers jours.</p>
  );

  const w = stats.weeks;
  const wmax = Math.max(1, ...w.map((x) => x.n));
  // Half a year of slots at least, the latest week on the right: a short history doesn't stretch, it starts later.
  const slots = Math.max(w.length, 26);
  const bw = 100 / slots;
  const offset = slots - w.length;
  const labels: ReactNode[] = [];
  let lastMonth = "";
  let lastX = -99;
  w.forEach((x, i) => {
    const m = x.week.slice(5, 7);
    if (m === lastMonth) return;
    lastMonth = m;
    // Each month's name starts at its first bar, and only where it fits.
    const px = (offset + i) * bw;
    if (px - lastX > 10 && px < 92) {
      labels.push(
        <span key={x.week} style={{ left: `${px.toFixed(1)}%` }}>
          {MONTHS[Number(m) - 1]}
        </span>,
      );
      lastX = px;
    }
  });
  const shownTotal = at ? w.filter((x) => x.week <= at).reduce((n, x) => n + x.n, 0) : messages;
  const volume = (
    <>
      <svg className="h-vol" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Messages par semaine">
        {w.map((x, i) => (
          <rect
            key={x.week}
            x={((offset + i) * bw + bw * 0.12).toFixed(2)}
            y={(100 - (x.n / wmax) * 96).toFixed(2)}
            width={(bw * 0.76).toFixed(2)}
            height={((x.n / wmax) * 96).toFixed(2)}
            fill={at && x.week > at ? "#d6cfbc" : "#8a2a33"}
            data-tip={`Semaine du ${dm(`${x.week}T12:00:00Z`)} : ${plural(x.n, "message")}`}
          />
        ))}
      </svg>
      <div className="h-volx">{labels}</div>
      <p className="h-hnote">
        {plural(shownTotal, "message")} en {plural(w.length, "semaine")}.
      </p>
    </>
  );

  const total = Math.max(1, stats.channels.reduce((n, c) => n + c.n, 0));
  const chans = (
    <div className="h-chans">
      {stats.channels.slice(0, 6).map((c, i) => {
        const p = Math.round((c.n / total) * 100);
        const label = c.name ? `#${c.name}` : "salons privés";
        return (
          <div key={label} className="h-chan" data-s data-tip={`${label} : ${plural(c.n, "message")}, ${String(p)} %${i === 0 && c.name ? ", son salon principal" : ""}`}>
            <span>{label}</span>
            <span className="h-b">
              <i style={{ width: `${String(p)}%` }} />
            </span>
            <em>{p} %</em>
          </div>
        );
      })}
      {stats.channels.length === 0 && <p className="h-empty">Aucun message sur le serveur.</p>}
    </div>
  );

  return (
    <Sx id="activite" no="03" title="ACTIVITÉ" meta="survole pour le détail">
      <div className="h-act">
        <div className="h-blk">
          <h3>
            HEURES D'ÉCRITURE <small>90 j</small>
          </h3>
          {heat}
        </div>
        <div className="h-blk">
          <h3>
            MESSAGES PAR SEMAINE <small>depuis l'arrivée</small>
          </h3>
          {volume}
        </div>
        <div className="h-blk">
          <h3>
            SALONS <small>% des messages</small>
          </h3>
          {chans}
        </div>
      </div>
      <p className="h-calcnote">Calculé sur ses {plural(messages, "message")} du serveur, sans le modèle, à chaque fois que la page s'ouvre.</p>
    </Sx>
  );
}

/* ---------- 04 entourage ---------- */

export function Entourage({ stats, items, self, onOpen }: { stats: DossierStats; items: Item[]; self: { id: string; name: string; avatar: string | null }; onOpen: (o: Open) => void }) {
  const name = self.name;
  const ps = stats.peers;
  const max = ps[0]?.n ?? 1;
  const graph = ps.slice(0, 5);
  const W = 320;
  const H = 245;
  const cx = W / 2;
  const cy = 120;
  const R = 88;
  const spots = graph.map((p, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / graph.length;
    return { p, x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
  });
  return (
    <Sx id="entourage" no="04" title="ENTOURAGE" meta="d'après les réponses et les mentions">
      {ps.length === 0 ? (
        <p className="h-empty">Personne en 90 jours : aucune réponse ni mention.</p>
      ) : (
        <div className="h-netw">
          <div className="h-netbox">
            <svg className="h-net" viewBox={`0 0 ${String(W)} ${String(H)}`} role="img" aria-label={`Avec qui ${name} parle le plus`}>
              {spots.map(({ p, x, y }) => (
                <line key={p.id} x1={cx} y1={cy} x2={x.toFixed(1)} y2={y.toFixed(1)} stroke="#8a2a33" strokeOpacity={(0.3 + (0.7 * p.n) / max).toFixed(2)} strokeWidth={(1 + (5 * p.n) / max).toFixed(1)} />
              ))}
              {spots.map(({ p, x, y }) => (
                <text key={p.id} x={x.toFixed(1)} y={(y + (y > cy ? 28 : -19)).toFixed(1)} textAnchor="middle">
                  {p.name}
                </text>
              ))}
              <rect x={cx - 23} y={cy - 23} width="46" height="46" fill="#1a1a20" />
            </svg>
            {spots.map(({ p, x, y }) => (
              <span key={p.id} className="h-node" style={{ left: `${((x / W) * 100).toFixed(2)}%`, top: `${((y / H) * 100).toFixed(2)}%` }}>
                <Avatar id={p.id} name={p.name} hash={p.avatar} size={28} />
              </span>
            ))}
            <span className="h-node h-me" style={{ left: `${((cx / W) * 100).toFixed(2)}%`, top: `${((cy / H) * 100).toFixed(2)}%` }}>
              <Avatar id={self.id} name={name} hash={self.avatar} size={40} />
            </span>
          </div>
          <div>
            <div className="h-prow h-th" aria-hidden="true">
              <span>QUI</span>
              <span>ÉCHANGES · 90 J</span>
              <span>CE QUE J'EN SAIS</span>
            </div>
            {ps.map((p) => {
              const known = linkFacts(items, p.name)[0];
              return (
                <button key={p.id} type="button" className="h-prow" data-s onClick={() => { onOpen({ kind: "peer", key: p.id }); }}>
                  <span className="h-nm">
                    <Avatar id={p.id} name={p.name} hash={p.avatar} size={22} />
                    {p.name}
                  </span>
                  <span className="h-bb">
                    <span>
                      <i style={{ width: `${((p.n / max) * 100).toFixed(0)}%` }} />
                    </span>
                    <em>{p.n}</em>
                  </span>
                  <span className={`h-kn${known ? "" : " h-none"}`}>
                    {known ? (
                      <>
                        {known.f.content} <Refs refs={[{ ref: known.f.ref, now: known.f.ref }]} items={items} onOpen={onOpen} />
                      </>
                    ) : (
                      "Aucun fragment sur eux deux."
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Sx>
  );
}

/* ---------- 05 composition ---------- */

export function Composition({ items, drawers, onDrawer }: { items: Item[]; drawers: Drawer[]; onDrawer: (k: string) => void }) {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.f.category, (by.get(i.f.category) ?? 0) + 1);
  const cats = [...by].sort((a, b) => b[1] - a[1]);
  const info = (k: string) => drawers.find((d) => d.key === k) ?? { label: k.toUpperCase(), color: "#b9b9c3" };
  const n = Math.max(1, items.length);
  const pc = (c: number) => Math.round((c / n) * 100);
  const rel = [1, 2, 3, 4, 5].map((m) => items.filter((i) => i.m === m).length);
  const rmx = Math.max(1, ...rel);
  const label = (k: string) => {
    const l = info(k).label;
    return l.charAt(0) + l.slice(1).toLowerCase();
  };
  return (
    <Sx id="compo" no="05" title="COMPOSITION DU DOSSIER" meta={plural(items.length, "fragment")}>
      {items.length === 0 ? (
        <p className="h-empty">Rien d'archivé pour l'instant.</p>
      ) : (
        <div className="h-cmp">
          <div className="h-blk">
            <h3>PAR TIROIR</h3>
            <div className="h-stack">
              {cats.map(([k, c]) => (
                <button key={k} type="button" style={{ flex: c, ...cc(info(k).color) }} data-tip={`${label(k)} : ${plural(c, "fragment")}, ${String(pc(c))} %`} aria-label={`${label(k)} : ${String(c)}`} onClick={() => { onDrawer(k); }} />
              ))}
            </div>
            <div className="h-leg">
              {cats.map(([k, c]) => (
                <button key={k} type="button" style={cc(info(k).color)} data-tip={`Ouvrir le tiroir ${label(k)}`} onClick={() => { onDrawer(k); }}>
                  <i />
                  {label(k)}
                  <em>{c}</em>
                </button>
              ))}
            </div>
          </div>
          <div className="h-blk">
            <h3>PAR NATURE</h3>
            <div className="h-nat">
              {NATURES.map(([k, name, color]) => {
                const c = items.filter((i) => i.n === k).length;
                return (
                  <div key={k} data-tip={`${name} : ${String(c)} sur ${String(items.length)}, ${String(pc(c))} %`}>
                    <span>{name}</span>
                    <span className="h-b">
                      <i style={{ width: `${String(pc(c))}%`, background: color }} />
                    </span>
                    <em>{c}</em>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="h-blk">
            <h3>PAR FIABILITÉ</h3>
            <div className="h-hist">
              {rel.map((c, i) => (
                <div key={i} data-tip={`Fiabilité ${String(i + 1)} sur 5 : ${plural(c, "fragment")}`}>
                  <span>{c}</span>
                  <i style={{ height: `${((c / rmx) * 60).toFixed(0)}px` }} />
                  <Marks m={i + 1} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Sx>
  );
}

/** The fragments a card value or a link comes from, as rows. */
export function FragRow({ item, old, onOpen }: { item: Item; old?: boolean; onOpen: (o: Open) => void }) {
  return (
    <button type="button" className={`h-fr${old ? " h-old" : ""}`} style={cc(item.drawer.color)} onClick={() => { onOpen({ kind: "fact", key: item.key }); }}>
      <span className="h-n">{item.code}</span>
      <span className="h-t">{item.f.content}</span>
      <span className="h-w">
        <Stamp item={item} />
        <Marks m={item.m} />
        <span>{dm(item.f.createdAt)}</span>
      </span>
    </button>
  );
}
