import { UNIT_NAMES, type UnitId } from "@archive-9/core";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { getJson, postJson, type RequestView, type Viewer } from "../../api.ts";
import { isWorking, useRequest } from "../../components/Process.tsx";
import { UnitFace } from "../../components/UnitFace.tsx";
import { TIME_ZONE } from "../../format.ts";
import type { TeamMeeting, TeamMeetingPage, TeamMeetingRow, TeamTask } from "../../team-types.ts";
import { moment } from "./Life.tsx";
import { ORDER } from "./units.ts";

/** While they talk, each message is saved as it is said and the site is told; asked again this often in case the stream dropped, like a request it follows. */
const LIVE_MS = 2_000;

const nameOf = (id: UnitId) => (id === 9 ? "ARCHIVE-9" : `ARCHIVE-${String(id)}`);
const hm = (at: string) => new Date(at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const day = (at: string) => new Date(at).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });
const many = (n: number, one: string) => `${String(n)} ${one}${n > 1 ? "s" : ""}`;

const STATE: Record<TeamTask["status"], [text: string, color: string]> = {
  waiting: ["À FAIRE", ""],
  running: ["EN COURS", "var(--yellow)"],
  done: ["FAIT", "#1f7a4d"],
  failed: ["RATÉ", "#9b1c2a"],
  cancelled: ["ANNULÉ", "#5a5a63"],
};

function Plan({ plan }: { plan: TeamMeeting["plan"] }) {
  return (
    <ul className="e-work e-plan">
      {plan.map((p, i) => {
        const [state, color] = p.task ? STATE[p.task.status] : STATE.waiting;
        const what = `${nameOf(p.unit)} : ${p.what}`;
        return (
          <li key={i}>
            <UnitFace id={p.unit} />
            <span>
              <b>{p.task?.day ? <Link to={`/journal?jour=${p.task.day}&affaire=${encodeURIComponent(`run:${p.task.id}`)}`}>{what}</Link> : what}</b>
              <small>{p.why}</small>
              {p.task?.result && <small className={p.task.status === "failed" ? "bad" : undefined}>{p.task.result}</small>}
            </span>
            <span className="e-when">
              <i className={`e-state${color ? "" : " hollow"}`} style={color ? { background: color } : undefined}>
                {state}
              </i>
              <time dateTime={p.task?.endedAt ?? p.dueAt}>{moment(p.task?.endedAt ?? p.task?.startedAt ?? p.dueAt)}</time>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const KEPT = { memory: "Se souvient", self: "Devient", method: "Change sa méthode" };

/** The nine around the table: whoever speaks stands out, the one about to speak too. */
function Table({ speaking, next }: { speaking: UnitId | null; next: UnitId | null }) {
  return (
    <ul className="e-table" aria-hidden="true">
      {ORDER.map((id) => (
        <li key={id} className={id === (next ?? speaking) ? "on" : undefined}>
          <UnitFace id={id} size={48} />
          <span>{id === 9 ? "9" : UNIT_NAMES[id].replace(/^(?:Le |L')/, "")}</span>
        </li>
      ))}
    </ul>
  );
}

function Discussion({ id }: { id: string }) {
  const { data, isError } = useQuery({
    queryKey: ["team-meetings", id],
    queryFn: () => getJson<TeamMeeting>(`/api/equipe/reunions/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "running" ? LIVE_MS : false),
  });
  const running = data?.status === "running";
  const said = data?.turns.length ?? 0;
  // Those there at first are just read; the ones that come after pop in.
  const [first, setFirst] = useState<number | null>(null);
  if (data && first === null) setFirst(said);
  // Reading the end, the page follows the talk; scrolled elsewhere, it stays put.
  const end = useRef<HTMLDivElement>(null);
  const atEnd = useRef(false);
  useEffect(() => {
    const look = () => {
      const top = end.current?.getBoundingClientRect().top;
      atEnd.current = top !== undefined && top > 0 && top <= window.innerHeight;
    };
    if (running && atEnd.current) end.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    look();
    window.addEventListener("scroll", look, { passive: true });
    return () => {
      window.removeEventListener("scroll", look);
    };
  }, [running, said]);

  if (!data) return <p className="e-talk">{isError ? "Je n'arrive pas à relire cette réunion." : "Je relis…"}</p>;
  const units = [...new Set(data.notes.map((n) => n.unit))];
  return (
    <div className="e-talk">
      {running && <Table speaking={data.turns.at(-1)?.unit ?? null} next={data.next} />}
      <ol className="e-chat" aria-live={running ? "polite" : undefined}>
        {data.turns.map((t, i) => (
          <li key={i} className={`${t.unit === 9 ? "boss" : ""}${first !== null && i >= first ? " fresh" : ""}`}>
            <UnitFace id={t.unit} size={48} />
            <div>
              <p className="who">
                <b>{nameOf(t.unit)}</b>
                {t.unit !== 9 && <span>{UNIT_NAMES[t.unit]}</span>}
                <time dateTime={t.at}>{hm(t.at)}</time>
              </p>
              <p className="say">{t.text}</p>
            </div>
          </li>
        ))}
        {running && data.next && (
          <li className={data.next === 9 ? "boss" : undefined}>
            <UnitFace id={data.next} size={48} />
            <div>
              <p className="who">
                <b>{nameOf(data.next)}</b>
              </p>
              <p className="say dots" role="img" aria-label={`${nameOf(data.next)} va parler`}>
                <i />
                <i />
                <i />
              </p>
            </div>
          </li>
        )}
        {said === 0 && !data.next && <li className="none">{running ? "Ils s'installent." : "Personne n'a parlé."}</li>}
      </ol>
      <div ref={end} />
      {data.plan.length > 0 && (
        <div>
          <h3>Le plan</h3>
          <Plan plan={data.plan} />
        </div>
      )}
      {units.length > 0 && (
        <div>
          <h3>Ce qu'ils en gardent</h3>
          <ul className="e-work e-plan">
            {units.map((unit) => (
              <li key={unit}>
                <UnitFace id={unit} />
                <span>
                  <b>{nameOf(unit)}</b>
                  {data.notes
                    .filter((n) => n.unit === unit)
                    .map((n) => (
                      <span key={n.id} className="e-kept">
                        {n.kind === "method" && (n.status === "proposed" || n.status === "refused") ? "Propose une méthode" : KEPT[n.kind]} : {n.content}
                        {n.before && <small>À la place de : {n.before}</small>}
                        {n.reason && <small>Pourquoi : {n.reason}</small>}
                      </span>
                    ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Meeting({ meeting, open, onToggle }: { meeting: TeamMeetingRow; open: boolean; onToggle: () => void }) {
  return (
    <li id={`reunion-${meeting.id}`}>
      <button type="button" className="e-meet" aria-expanded={open} onClick={onToggle}>
        <span className="d">
          <b>{day(meeting.at)}</b>
          <span>
            {hm(meeting.at)}
            {meeting.calledBy && `, appelée par ${meeting.calledBy.name}`}
          </span>
        </span>
        <span className="f">
          {meeting.units.map((u) => (
            <UnitFace key={u} id={u} named />
          ))}
        </span>
        <span className="tot">
          {meeting.status === "running" ? <span className="e-live">EN DIRECT</span> : meeting.status === "stopped" && <span>interrompue</span>}
          {many(meeting.messages, "message")}
        </span>
      </button>
      {open && <Discussion id={meeting.id} />}
    </li>
  );
}

/** Why the bot said no, in its own words. */
const refusal = (request: RequestView) => request.steps.filter((s) => s.kind !== "step").at(-1)?.text ?? "La réunion n'a pas pu commencer.";

/** « Lancer une réunion », for admins: the bot opens it, or says why not. */
function Call({ running }: { running: boolean }) {
  const client = useQueryClient();
  const [asked, setAsked] = useState<string | null>(null);
  const { data: request } = useRequest(asked);
  const call = useMutation({
    mutationFn: () => postJson<{ requestId: string }>("/api/equipe/reunions", {}),
    onSuccess: (r) => { setAsked(r.requestId); },
  });
  const done = request?.status === "done";
  useEffect(() => {
    if (done) void client.invalidateQueries({ queryKey: ["team-meetings"] });
  }, [done, client]);
  const working = call.isPending || isWorking(request, asked);
  const problem = call.error ? (call.error.message === "too_many" ? "Beaucoup de demandes aujourd'hui : réessaie demain." : "Envoi impossible.") : request?.status === "failed" ? refusal(request) : null;
  return (
    <>
      {!running && (
        <button type="button" className="button-ghost small" disabled={working} onClick={() => { call.mutate(); }}>
          {working ? "Je les appelle…" : "Lancer une réunion"}
        </button>
      )}
      {problem && !working && <p role="status">{problem}</p>}
    </>
  );
}

/** « Leurs réunions »: held here, followed live, then kept with the plan and what came of it. */
export function Meetings() {
  const [params, setParams] = useSearchParams();
  const picked = params.get("reunion");
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => getJson<Viewer>("/api/me") });
  const list = useInfiniteQuery({
    queryKey: ["team-meetings", "list"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => getJson<TeamMeetingPage>(`/api/equipe/reunions${pageParam ? `?avant=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: (last) => (last.more ? last.rows.at(-1)?.at : undefined),
    refetchInterval: (q) => (q.state.data?.pages[0]?.rows.some((m) => m.status === "running") ? LIVE_MS : 60_000),
  });
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const running = rows.find((m) => m.status === "running")?.id ?? null;
  // The one being held is open by itself, and stays so once it's over: nobody loses the end of it.
  const [followed, setFollowed] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  if (running && followed !== running) setFollowed(running);
  // A link can lead to a meeting older than the ones listed.
  const missing = picked !== null && list.data !== undefined && !rows.some((m) => m.id === picked);
  const older = useQuery({ queryKey: ["team-meetings", picked], queryFn: () => getJson<TeamMeeting>(`/api/equipe/reunions/${picked ?? ""}`), enabled: missing, retry: false });
  const shown = missing && older.data ? [...rows, older.data] : rows;
  const found = shown.some((m) => m.id === picked);

  // Followed from the journal or a sheet: brought into sight once, not at each refresh. A click on its own row stays put.
  const reached = useRef<string | null>(null);
  useEffect(() => {
    if (!picked || !found || reached.current === picked) return;
    reached.current = picked;
    document.getElementById(`reunion-${picked}`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [picked, found]);

  const isOpen = (id: string) => closed !== id && (id === picked || id === followed);
  const toggle = (id: string) => {
    const open = isOpen(id);
    const next = new URLSearchParams(params);
    if (!open) next.set("reunion", id);
    else if (picked === id) next.delete("reunion");
    setClosed(open ? id : null);
    reached.current = open ? null : id;
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <section id="reunions" aria-labelledby="h-meetings">
      <div className="e-mh">
        <h2 id="h-meetings">Leurs réunions</h2>
        {me?.isAdmin && <Call running={running !== null} />}
      </div>
      <div className="e-day">
        <ol className="e-meets">
          {shown.map((m) => (
            <Meeting key={m.id} meeting={m} open={isOpen(m.id)} onToggle={() => { toggle(m.id); }} />
          ))}
          {shown.length === 0 && <li className="none">{list.data ? "Pas encore de réunion." : list.isError ? "Je n'arrive pas à lire leurs réunions." : "Je cherche…"}</li>}
        </ol>
        {list.hasNextPage && (
          <button type="button" className="e-more" disabled={list.isFetchingNextPage} onClick={() => { void list.fetchNextPage(); }}>
            Afficher plus
          </button>
        )}
      </div>
    </section>
  );
}
