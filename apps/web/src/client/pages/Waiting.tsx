import "../waiting.css";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type CSSProperties } from "react";
import { getJson } from "../api.ts";
import { Avatar } from "../components/Avatar.tsx";
import { Failed } from "../components/PageError.tsx";
import { TIME_ZONE, usd, versionText } from "../format.ts";
import type { WaitingConversation, WaitingView } from "../waiting-types.ts";

const SHOW = 5;
const BOX = 4;
const hm = (iso: string | number) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const hms = (d: Date) => d.toLocaleTimeString("fr-FR", { timeZone: TIME_ZONE });
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: TIME_ZONE });
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = s % 60;
  return h ? `${String(h)} h ${String(m).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
};
const plural = (n: number, word: string) => `${String(n)} ${word}${n > 1 ? "s" : ""}`;
const STEP: Record<string, string> = { purge: "le ménage", vecteurs: "les vecteurs", résumés: "les résumés", analyse: "l'analyse", réflexion: "la réflexion", rangement: "le rangement" };
const PHASE: Record<string, string> = { archivage: "j'archive les messages", attente: "j'attends mon tour", analyse: "j'analyse", fini: "fini" };

/** Ticks every second; the server's clock, moved by how long since it answered. */
function useNow(serverNow: string | undefined): Date {
  const [, setTick] = useState(0);
  const [base] = useState(() => ({ at: Date.now() }));
  useEffect(() => {
    const t = setInterval(() => {
      setTick((n) => n + 1);
    }, 1000);
    return () => {
      clearInterval(t);
    };
  }, []);
  if (!serverNow) return new Date();
  return new Date(new Date(serverNow).getTime() + (Date.now() - base.at));
}

function Conversation({ c, nextTick }: { c: WaitingConversation; nextTick: string | null }) {
  const [all, setAll] = useState(false);
  const list = all ? c.messages : c.messages.slice(-SHOW);
  const older = c.messages.length - list.length;
  const at = new Date(c.lastAt).getTime() + 15 * 60_000;
  return (
    <article className="conv">
      <div className="conv-h">
        <b>{c.where}</b>
        {c.people.length > 0 && <span>{c.people.join(", ")}</span>}
        <span className="state" style={{ "--k": c.done ? "var(--green)" : "var(--yellow)" } as CSSProperties}>
          {c.done ? "FINIE" : "EN COURS"}
        </span>
        <span className="when">{c.done ? `au prochain tour${nextTick ? `, ${hm(nextTick)}` : ""}` : `analysée à ${hm(at)} si personne ne répond`}</span>
      </div>
      {c.hidden ? (
        <p className="hidden-conv">{plural(c.count, "message")} : je n'en montre que le nombre.</p>
      ) : (
        <>
          {older > 0 && (
            <div className="more">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setAll(true);
                }}
              >
                Afficher {older} plus ancien{older > 1 ? "s" : ""}
              </button>
            </div>
          )}
          <ol className="msgs">
            {list.map((m) => (
              <li key={m.id}>
                <time>{hm(m.at)}</time>
                <span className="av-img" aria-hidden="true">
                  <Avatar id={m.authorId} name={m.name} hash={m.avatar} size={34} />
                </span>
                <p style={{ margin: 0 }}>
                  <span className="who">{m.name}</span>
                  {m.content || "(sans texte)"}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </article>
  );
}

function Box({ title, count, items }: { title: string; count: string | number; items: [string, string, string?][] }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, BOX);
  return (
    <div className="box">
      <h3>
        {title.toUpperCase()}
        <small>{count}</small>
      </h3>
      {items.length ? (
        <>
          <ul>
            {shown.map(([a, b, why], i) => (
              <li key={i}>
                <span>{a}</span>
                <small>{b}</small>
                {why && <span className="why">{why}</span>}
              </li>
            ))}
          </ul>
          {!all && items.length > BOX && (
            <button
              type="button"
              className="btn"
              style={{ color: "var(--text)", marginTop: 8 }}
              onClick={() => {
                setAll(true);
              }}
            >
              Afficher {items.length - BOX} de plus
            </button>
          )}
        </>
      ) : (
        <p className="none">Rien.</p>
      )}
    </div>
  );
}

/** What ARCHIVE-9 has lined up, live: next runs, what runs now, messages waiting, the other queues. */
export function Waiting() {
  const { data, isError } = useQuery({ queryKey: ["waiting"], queryFn: () => getJson<WaitingView>("/api/waiting"), refetchInterval: 15_000 });
  const now = useNow(data?.now);
  if (!data) return isError ? <Failed what="En attente" /> : <main className="page wt" aria-busy="true" />;
  const jobs = data.jobs;
  const running = jobs?.step === "analyse";
  const toTick = jobs ? new Date(jobs.nextTickAt).getTime() - now.getTime() : 0;
  const stopped = jobs?.analysisRetryAt && new Date(jobs.analysisRetryAt) > now ? jobs.analysisRetryAt : null;
  const total = data.conversations.reduce((s, c) => s + c.count, 0);
  const c = data.catchup;
  const lcd = (on: boolean) => (on ? "EN COURS" : jobs ? dur(Math.max(0, toTick)) : "--:--");
  const last = data.reflection.last;
  const catchLeft = c && c.phase !== "fini" ? c.total - c.analysed : 0;
  return (
    <main className="page wt">
      <div className="wt-top">
        <h1>En attente</h1>
        {data.online ? (
          <span className="live">
            EN DIRECT <small>{hms(now)}</small>
          </span>
        ) : (
          <span className="live" style={{ color: "var(--faint)" }}>
            HORS LIGNE <small>dernier signe {jobs ? hm(jobs.nextTickAt) : "inconnu"}</small>
          </span>
        )}
      </div>

      <section aria-labelledby="h-next">
        <div className="sec-h">
          <h2 id="h-next">Prochains passages</h2>
        </div>
        <div className="next">
          <article className="job" style={{ "--k": "var(--green)" } as CSSProperties}>
            <span className="tape">ANALYSE</span>
            <b className={`lcd${running ? " run" : ""}`}>{stopped ? "EN PAUSE" : lcd(running)}</b>
            <dl>
              <dt>À</dt>
              <dd>{stopped ? `reprend à ${hm(stopped)}` : running ? "maintenant" : jobs ? `${hm(jobs.nextTickAt)}, toutes les ${String(Math.round(jobs.tickMs / 60_000))} min` : "quand je serai en ligne"}</dd>
              <dt>Prend</dt>
              <dd>{plural(data.analysis.ready, "message")} de conversations finies</dd>
              <dt>Garde</dt>
              <dd>{plural(data.analysis.waiting, "message")} de conversations en cours</dd>
              <dt>Budget</dt>
              <dd>
                {usd(data.analysis.spentUsd)} sur {usd(data.analysis.capUsd)} en 24 h
              </dd>
            </dl>
          </article>
          <article className="job" style={{ "--k": "var(--purple)" } as CSSProperties}>
            <span className="tape">RÉFLEXION DU SOIR</span>
            <b className={`lcd${jobs?.step === "réflexion" || jobs?.step === "rangement" ? " run" : ""}`}>{jobs?.step === "réflexion" || jobs?.step === "rangement" ? "EN COURS" : dur(new Date(data.reflection.at).getTime() - now.getTime())}</b>
            <dl>
              <dt>À</dt>
              <dd>{hm(data.reflection.at)}, puis l'enquête et le rangement</dd>
              <dt>Rangera</dt>
              <dd>{plural(data.reflection.tidy, "dossier")}</dd>
              <dt>Dernière</dt>
              <dd>{last ? `${day(last.at)} ${hm(last.at)}, ${last.previous !== null ? `v${versionText(last.previous)} → ` : ""}v${versionText(last.label)}` : "pas encore"}</dd>
            </dl>
          </article>
          <article className="job" style={{ "--k": "var(--blue)" } as CSSProperties}>
            <span className="tape">RÉSUMÉS ET VECTEURS</span>
            <b className={`lcd${jobs?.step === "résumés" || jobs?.step === "vecteurs" ? " run" : ""}`}>{lcd(jobs?.step === "résumés" || jobs?.step === "vecteurs")}</b>
            <dl>
              <dt>À</dt>
              <dd>au même tour que l'analyse</dd>
              <dt>Résumés</dt>
              <dd>{data.summaries ? `${String(data.summaries)} à refaire` : "rien à refaire"}</dd>
              <dt>Vecteurs</dt>
              <dd>{data.vectors === null ? "pas de recherche par le sens" : data.vectors ? `${plural(data.vectors, "fragment")} sans vecteur` : "tous à jour"}</dd>
            </dl>
          </article>
        </div>
      </section>

      <section aria-labelledby="h-run">
        <div className="sec-h">
          <h2 id="h-run">En cours</h2>
        </div>
        <div className="runs">
          {c && c.phase !== "fini" && (
            <div className="run-r" style={{ "--k": "var(--yellow)" } as CSSProperties}>
              <span className="badge">RATTRAPAGE</span>
              <div>
                <b>
                  #{c.channel} : les {c.total} derniers messages
                </b>
                <small>
                  lancé par {c.requester} {c.via === "site" ? "depuis le site" : "avec /rattraper"}, {hm(c.startedAt)} · {PHASE[c.phase]} · {plural(c.facts, "fragment")} gardé{c.facts > 1 ? "s" : ""}
                </small>
              </div>
              <div>
                <div className="bar" role="progressbar" aria-valuenow={c.analysed} aria-valuemax={c.total}>
                  <i style={{ width: `calc(${String((c.analysed / Math.max(1, c.total)) * 100)}% - 4px)` }} />
                </div>
                <div className="n">
                  {c.analysed} sur {c.total} lus
                </div>
              </div>
            </div>
          )}
          {data.skills.map((s) => (
            <div key={s.id} className="run-r" style={{ "--k": "var(--bronze)" } as CSSProperties}>
              <span className="badge">SKILL</span>
              <div>
                <b>{s.label}</b>
                <small>
                  demandé sur le site par {s.by}, {hm(s.at)}
                </small>
              </div>
              <div className="n">{s.status === "running" ? `depuis ${hm(s.at)}` : "en file"}</div>
            </div>
          ))}
          {jobs?.step && jobs.step !== "analyse" && (
            <div className="run-r" style={{ "--k": "var(--blue)" } as CSSProperties}>
              <span className="badge">TÂCHE</span>
              <div>
                <b>Je fais {STEP[jobs.step] ?? jobs.step}</b>
                {jobs.stepSince && <small>depuis {hm(jobs.stepSince)}</small>}
              </div>
              <div className="n" />
            </div>
          )}
          {!(c && c.phase !== "fini") && data.skills.length === 0 && !jobs?.step && <p style={{ margin: 0, color: "var(--faint)" }}>Rien en ce moment.</p>}
        </div>
      </section>

      <section aria-labelledby="h-msg">
        <div className="sec-h">
          <h2 id="h-msg">Messages à analyser</h2>
          <small>
            {plural(total, "message")}
            {data.analysis.more ? " et plus" : ""}
            {c && c.phase !== "fini" ? ", sans le rattrapage" : ""}
          </small>
        </div>
        <div className="convs">
          {data.conversations.length ? data.conversations.map((conv) => <Conversation key={conv.id} c={conv} nextTick={jobs?.nextTickAt ?? null} />) : <p style={{ margin: 0, color: "var(--faint)" }}>Rien à analyser.</p>}
        </div>
      </section>

      <section aria-labelledby="h-other">
        <div className="sec-h">
          <h2 id="h-other">Le reste</h2>
        </div>
        <div className="lists">
          <Box
            title="Rangement de ce soir"
            count={data.tidy.length}
            items={data.tidy.map((t) => [`Dossier de ${t.name} : ${plural(t.facts, "fragment")}`, hm(data.reflection.at), t.changed ? "a changé depuis le dernier rangement" : t.tidiedAt ? `pas relu depuis le ${day(t.tidiedAt)}` : "jamais relu"])}
          />
          <Box title="Résumés à refaire" count={data.redo.length} items={data.redo.map((r) => [`Dossier de ${r.name}`, "prochain tour", "un fragment corrigé ou retiré depuis le dernier résumé"])} />
          <Box title="Tâches du site" count={data.requests.length} items={data.requests.map((r) => [`${r.label}, pour ${r.by}`, r.status === "running" ? "en cours" : `en file depuis ${hm(r.at)}`])} />
          <Box title="Accueils vocaux" count={data.voice?.waiting.length ?? 0} items={(data.voice?.waiting ?? []).map((w) => [w.name, data.voice?.channel ?? "", `arrivé à ${hm(w.since)}`])} />
          <Box title="Modèles en pause" count={data.cooling.length} items={data.cooling.map((m) => [m.id, `jusqu'à ${hm(m.until)}`, m.reason])} />
          <Box
            title="Rattrapage"
            count={catchLeft ? `${String(catchLeft)} restants` : 0}
            items={c && catchLeft ? [[`#${c.channel} : ${plural(catchLeft, "message")} encore à lire`, "à la suite", `${usd(c.costUsd)} dépensés sur ${usd(c.capUsd)} au plus`]] : []}
          />
        </div>
      </section>
    </main>
  );
}
