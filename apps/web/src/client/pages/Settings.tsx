import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { PassAlerts } from "../components/TokenPass.tsx";
import { getJson, postJson, type AccessRow, type BudgetChoices, type BudgetKey, type BudgetsView, type SettingsView, type TrialsView, type Viewer } from "../api.ts";
import { tilt } from "../archive.ts";
import { Avatar } from "../components/Avatar.tsx";
import { BUDGETS, cap, CapGauge } from "../components/Budgets.tsx";
import { Clock, Counter, Switch, Tape } from "../components/Console.tsx";
import { isWorking, Process, useRequest } from "../components/Process.tsx";
import { PixelIcon } from "../components/PixelIcon.tsx";
import { Sprite } from "../components/Sprite.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { usd } from "../format.ts";
import { AdminDirect } from "./AdminDirect.tsx";
import { TechniqueSection, type TechniqueSectionKey } from "./Technique.tsx";

/** Where `-# noyau-<model>` shows under its messages. */
const MODEL_TAG = [
  ["Jamais", "Aucune mention du modèle sous ses messages.", "never"],
  ["En secours", "Ajoute « -# noyau-<modèle> » quand un modèle de secours répond.", "fallback"],
  ["Toujours", "Ajoute « -# noyau-<modèle> » sous chaque réponse, modèle principal compris.", "always"],
] as const;

const LEVELS = [
  ["observateur", "Il ne parle que quand on lui parle."],
  ["discret", "Au plus 2 interventions spontanées par heure et par salon."],
  ["normal", "Au plus 5 par heure et par salon."],
  ["bavard", "Au plus 12 par heure et par salon."],
];


type Change = Partial<Omit<SettingsView, "channels" | "budgets">> & { budgets?: BudgetChoices };

/** A cap as the owner types it: « 0,50 $ ». */

/** ARCHIVE-9 dozing off (or waking up), over and over, while you decide. */
function PauseScene({ toSleep }: { toSleep: boolean }) {
  const [asleep, setAsleep] = useState(!toSleep);
  useEffect(() => {
    const first = setTimeout(() => { setAsleep(toSleep); }, 700);
    const loop = setInterval(() => {
      setAsleep(!toSleep);
      setTimeout(() => { setAsleep(toSleep); }, 700);
    }, 3200);
    return () => {
      clearTimeout(first);
      clearInterval(loop);
    };
  }, [toSleep]);
  return (
    <div className={`pause-scene${asleep ? " asleep" : ""}`} aria-hidden="true">
      <Sprite cell={7} asleep={asleep} />
      <span className="pause-z">z</span>
      <span className="pause-z">z</span>
      <span className="pause-z">Z</span>
    </div>
  );
}

function Confirm({ text, art, onYes, onClose }: { text: string; art?: ReactNode; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={text} onClose={onClose}>
      {art}
      <div className="row-wrap">
        <button
          type="button"
          className="button"
          onClick={() => {
            onYes();
            onClose();
          }}
        >
          Confirmer
        </button>
        <button type="button" className="button-ghost" onClick={onClose}>
          Annuler
        </button>
      </div>
    </Sheet>
  );
}

/** Reading back a channel just opened: the bot counts and prices it, then waits for the go. */
/** « #général », or « le chat du vocal Soirée » for a voice channel's text chat. */
function channelLabel(c: { name: string; voice?: boolean }): string {
  return c.voice ? `le chat du vocal ${c.name}` : `#${c.name}`;
}

function CatchUpSheet({ channel, max, onClose }: { channel: { id: string; name: string; voice?: boolean }; max: number; onClose: () => void }) {
  const [count, setCount] = useState(String(Math.min(200, max)));
  const [planId, setPlanId] = useState<string | null>(null);
  const [startId, setStartId] = useState<string | null>(null);
  const { data: plan } = useRequest(planId);
  const { data: start } = useRequest(startId);
  const n = Number(count);
  const ask = useMutation({
    mutationFn: () => postJson<{ requestId: string }>("/api/admin/catchup", { channelId: channel.id, count: n }),
    onSuccess: (r) => {
      setPlanId(r.requestId);
    },
  });
  const go = useMutation({
    mutationFn: (id: string) => postJson<{ requestId: string }>("/api/admin/catchup/start", { planId: id }),
    onSuccess: (r) => {
      setStartId(r.requestId);
    },
  });
  const result = plan?.status === "done" ? plan.result : null;
  const ready = typeof result?.planId === "string" ? result.planId : null;
  const price = (k: string) => (typeof result?.[k] === "number" ? result[k] : 0);
  const working = isWorking(plan, planId) || isWorking(start, startId) || ask.isPending || go.isPending;
  const error = ask.error ?? go.error;
  return (
    <Sheet title={`Rattraper ${channelLabel(channel)}`} onClose={onClose} locked={working}>
      {planId === null && (
        <div className="row-wrap">
          <label htmlFor="catchup-count" className="label">
            Messages à relire, {max} au plus
          </label>
          <input
            id="catchup-count"
            type="number"
            min={1}
            max={max}
            className="search"
            style={{ width: 110 }}
            value={count}
            onChange={(e) => {
              setCount(e.target.value);
            }}
          />
          <button type="button" className="button" disabled={ask.isPending || !Number.isInteger(n) || n < 1 || n > max} onClick={() => { ask.mutate(); }}>
            Estimer
          </button>
        </div>
      )}
      {error && <p className="empty">{error.message === "too_many" ? "Trop de demandes aujourd'hui : réessaie demain." : error.message}</p>}
      <Process request={plan} />
      {ready && startId === null && (
        <div className="row-wrap">
          <span className="meta strong">
            Coût estimé : {usd(price("lowUsd"))} à {usd(price("highUsd"))}
          </span>
          <button type="button" className="button" disabled={go.isPending} onClick={() => { go.mutate(ready); }}>
            Lancer
          </button>
        </div>
      )}
      <Process request={start} />
      {start?.status === "done" && (
        <Link to="/attente" className="button-ghost small">
          Suivre dans En attente
        </Link>
      )}
    </Sheet>
  );
}

/** The daily caps: for each, the owner picks the .env's value or the site's. */
function BudgetsUnit({ budgets, isOwner, change }: { budgets: BudgetsView; isOwner: boolean; change: (text: string, value: Change) => void }) {
  const [draft, setDraft] = useState<Partial<Record<BudgetKey, string>>>({});
  const choose = (key: BudgetKey, choice: BudgetChoices[BudgetKey]): Change => ({ budgets: { ...budgets.choices, [key]: choice } });
  return (
    <section className="console-unit" aria-labelledby="u-budgets">
      <div className="section-head unit-head">
        <Tape id="u-budgets">Plafonds OpenRouter</Tape>
        <span className="meta">en dollars, sur 24 h glissantes, le Token Pass n'y compte pas</span>
        {!isOwner && <span className="meta push-right">réglés par le propriétaire</span>}
      </div>
      <div className="cap-table" role="table" aria-label="Plafonds OpenRouter">
        <div className="cap-th" role="row">
          <span role="columnheader">Tâche</span>
          <span role="columnheader">Dépensé sur 24 h</span>
          <span role="columnheader">D'où vient le plafond</span>
          <span role="columnheader">Plafond du site</span>
        </div>
        {BUDGETS.map(([key, label]) => {
          const choice = budgets.choices[key];
          const env = budgets.env[key];
          const spent = budgets.spent[key];
          const limit = budgets.inForce[key];
          const typed = draft[key] ?? String(choice.usd).replace(".", ",");
          const value = Number(typed.trim().replace(",", "."));
          const valid = typed.trim() !== "" && Number.isFinite(value) && value >= 0 && value <= 100;
          const onSite = choice.source === "site";
          return (
            <div key={key} className={`cap-tr${spent / Math.max(0.0001, limit) > 0.8 ? " hot" : ""}`} role="row">
              <span className="cap-name" role="cell">
                {label}
              </span>
              <span className="cap-use" role="cell">
                <b className="cap-amount">
                  {usd(spent)} <small>/ {cap(limit)}</small>
                </b>
                <CapGauge spent={spent} limit={limit} />
              </span>
              <span className="cap-source" role="cell">
                <span className="cap-switch" role="radiogroup" aria-label={`D'où vient le plafond : ${label}`}>
                  {(["env", "site"] as const).map((source) => (
                    <button
                      key={source}
                      type="button"
                      role="radio"
                      aria-checked={choice.source === source}
                      disabled={!isOwner}
                      onClick={() => {
                        if (choice.source === source) return;
                        if (source === "env") change(`${label} : reprendre le plafond du .env ?`, choose(key, { ...choice, source: "env" }));
                        else change(`${label} : prendre le plafond du site, ${cap(choice.usd)} ?`, choose(key, { ...choice, source: "site" }));
                      }}
                    >
                      <i className="led" aria-hidden="true" />
                      {source === "env" ? ".env" : "site"}
                    </button>
                  ))}
                </span>
                <small>.env : {env === undefined ? `vide, ${cap(budgets.defaults[key])} par défaut` : cap(env)}</small>
              </span>
              <form
                className="cap-set"
                role="cell"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (valid && onSite) change(`${label} : plafond à ${cap(value)} par jour ?`, choose(key, { source: "site", usd: value }));
                }}
              >
                <label htmlFor={`budget-${key}`} className="sr-only">
                  Plafond du site : {label}
                </label>
                <input
                  id={`budget-${key}`}
                  className="search"
                  inputMode="decimal"
                  value={typed}
                  disabled={!isOwner || !onSite}
                  onChange={(e) => {
                    setDraft({ ...draft, [key]: e.target.value });
                  }}
                />
                <button type="submit" className="button-ghost small" disabled={!isOwner || !onSite || !valid}>
                  Régler
                </button>
              </form>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Applied at the click: nothing here reaches the members. Apart from the other settings, so whatever happens to it leaves them alone. */
function TrialsUnit() {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["trials"], queryFn: () => getJson<TrialsView>("/api/settings/trials") });
  const save = useMutation({
    mutationFn: (change: { id: string; choice: string }) => postJson<TrialsView>("/api/settings/trials", change),
    onSuccess: (view) => {
      client.setQueryData(["trials"], view);
    },
    onError: () => client.invalidateQueries({ queryKey: ["trials"] }),
  });
  const here = data !== undefined;
  useEffect(() => {
    if (here && window.location.hash === "#u-trials") document.getElementById("u-trials")?.scrollIntoView({ block: "center" });
  }, [here]);
  if (!data) return null;
  return (
    <section className="console-unit" aria-labelledby="u-trials">
      <div className="section-head unit-head">
        <Tape id="u-trials">{data.title}</Tape>
        <span className={`lamp small${data.running ? "" : " off"}`} aria-hidden="true" />
        {data.version && <span className="meta strong">{data.version}</span>}
        {data.link && (
          <a className="button-ghost small push-right" href={data.link.href} target="_blank" rel="noopener">
            {data.link.text}
          </a>
        )}
      </div>
      {data.items.length > 0 && (
        <div className="trial-list">
          {data.items.map((it) => (
            <div key={it.id} className="trial-row">
              <span className="cap-name" id={`trial-${it.id}`}>
                {it.name}
              </span>
              <span className="keys" role="radiogroup" aria-labelledby={`trial-${it.id}`}>
                {it.choices.map((one) => (
                  <button
                    key={one.id}
                    type="button"
                    role="radio"
                    aria-checked={it.choice === one.id}
                    className={`key${it.choice === one.id ? " on" : ""}`}
                    disabled={save.isPending}
                    onClick={() => {
                      if (it.choice !== one.id) save.mutate({ id: it.id, choice: one.id });
                    }}
                  >
                    <i className="led" aria-hidden="true" />
                    {one.name}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="soft small" role="status">
        {save.isError ? "Rien n'a changé : réessaie." : data.says}
      </p>
    </section>
  );
}

function SettingsTab({ isOwner }: { isOwner: boolean }) {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => getJson<SettingsView>("/api/settings") });
  const [ask, setAsk] = useState<{ text: string; change: Change; art?: ReactNode } | null>(null);
  const [q, setQ] = useState("");
  const [catchUp, setCatchUp] = useState<{ id: string; name: string } | null>(null);
  const save = useMutation({
    mutationFn: (change: Change) => postJson("/api/settings", change),
    onSuccess: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  if (!data) return <div aria-busy="true" />;
  const change = (text: string, value: Change, art?: ReactNode) => {
    setAsk({ text, change: value, art });
  };
  const listened = new Set(data.listenedChannelIds);
  const needle = q.trim().toLowerCase();
  const groups = new Map<string, SettingsView["channels"]>();
  for (const c of data.channels) {
    if (needle && !c.name.toLowerCase().includes(needle)) continue;
    const key = c.category ?? "Sans catégorie";
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const setGroup = (ids: string[], on: boolean) => ({ listenedChannelIds: on ? [...new Set([...data.listenedChannelIds, ...ids])] : data.listenedChannelIds.filter((id) => !ids.includes(id)) });

  return (
    <div className="console">
      <section className="console-unit w2" aria-labelledby="u-pause">
        <Tape id="u-pause" red>
          Marche / arrêt
        </Tape>
        <div className="unit-row">
          <span className={`lamp${data.paused ? " off" : ""}`} aria-hidden="true" />
          <b className="unit-state">{data.paused ? "EN PAUSE" : "EN MARCHE"}</b>
          <Switch
            on={!data.paused}
            label="ARCHIVE-9 en marche"
            onClick={() => {
              change(data.paused ? "Relancer ARCHIVE-9 ?" : "Mettre ARCHIVE-9 en pause ?", { paused: !data.paused }, <PauseScene toSleep={!data.paused} />);
            }}
          />
        </div>
        <p className="soft small">En pause, ARCHIVE-9 n'écrit plus rien, mais il écoute et archive toujours.</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-spont">
        <Tape id="u-spont">Spontanéité dans AGENTS</Tape>
        <div role="radiogroup" aria-labelledby="u-spont" className="notches">
          <span className="notch-rail" aria-hidden="true" />
          {LEVELS.map(([name], n) => (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={data.spontaneity === n}
              className={data.spontaneity === n ? "on" : undefined}
              onClick={() => {
                change(`Passer la spontanéité à « ${name ?? ""} » ?`, { spontaneity: n });
              }}
            >
              <i aria-hidden="true" />
              <span>{name}</span>
            </button>
          ))}
        </div>
        <p className="soft small">{LEVELS[data.spontaneity]?.[1]}</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-reflect">
        <Tape id="u-reflect">Réflexions</Tape>
        <div className="clocks">
          <Clock
            label="Midi"
            hour={data.reflectionHours.midday}
            min={0}
            max={data.reflectionHours.evening - 1}
            onSet={(h) => {
              change(`Réflexion de midi à ${String(h).padStart(2, "0")}:00 ?`, { reflectionHours: { ...data.reflectionHours, midday: h } });
            }}
          />
          <Clock
            label="Soir"
            hour={data.reflectionHours.evening}
            min={data.reflectionHours.midday + 1}
            max={23}
            onSet={(h) => {
              change(`Réflexion du soir à ${String(h).padStart(2, "0")}:00 ?`, { reflectionHours: { ...data.reflectionHours, evening: h } });
            }}
          />
        </div>
        <p className="soft small">À midi, une pause courte (humeur, journal, une blague au plus). Le soir, la grande : opinions, résolutions, retours et rangement des tiroirs.</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-fallback">
        <Tape id="u-fallback">Noyau affiché</Tape>
        <div role="radiogroup" aria-labelledby="u-fallback" className="notches three">
          <span className="notch-rail" aria-hidden="true" />
          {MODEL_TAG.map(([name, , value]) => {
            const on = (data.showModelAlways ? "always" : data.showFallbackTag ? "fallback" : "never") === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                className={on ? "on" : undefined}
                onClick={() => {
                  change(`Afficher le noyau : « ${name} » ?`, { showModelAlways: value === "always", showFallbackTag: value !== "never" });
                }}
              >
                <i aria-hidden="true" />
                <span>{name}</span>
              </button>
            );
          })}
        </div>
        <p className="soft small">{MODEL_TAG.find(([, , v]) => v === (data.showModelAlways ? "always" : data.showFallbackTag ? "fallback" : "never"))?.[1]}</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-sources">
        <div className="section-head unit-head">
          <Tape id="u-sources">Sources web</Tape>
          <span className="push-right">
            <Switch
              on={data.showWebSources}
              label="Sources web sous ses réponses"
              onClick={() => {
                change(data.showWebSources ? "Ne plus afficher les sources web sous ses réponses ?" : "Afficher les sources web sous ses réponses ?", { showWebSources: !data.showWebSources });
              }}
            />
          </span>
        </div>
        <p className="soft small">{data.showWebSources ? "Sous une réponse qui a utilisé le web : les pages lues, ou la recherche faite." : "Ses réponses ne disent pas d'où vient ce qu'il a trouvé sur le web."}</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-loop">
        <Tape id="u-loop">Boucle entre bots</Tape>
        <div className="clocks">
          <Counter
            key={data.botLoopMax}
            label="D'affilée"
            value={data.botLoopMax}
            min={1}
            max={100}
            unit={(n) => `${String(n)} réponse${n > 1 ? "s" : ""}`}
            onSet={(n) => {
              change(`Arrêter après ${String(n)} réponse${n > 1 ? "s" : ""} d'affilée à un bot ?`, { botLoopMax: n });
            }}
          />
        </div>
        <p className="soft small">Après {data.botLoopMax} réponse{data.botLoopMax > 1 ? "s" : ""} d'affilée à des bots dans un salon, il se tait jusqu'au prochain message d'un humain. Partout, AGENTS compris.</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-tidy">
        <div className="section-head unit-head">
          <Tape id="u-tidy">Rangement des dossiers</Tape>
          <span className="push-right">
            <Switch
              on={data.tidyDryRun}
              label="Mode d'essai du rangement"
              onClick={() => {
                change(data.tidyDryRun ? "Laisser ARCHIVE-9 fusionner et supprimer seul ?" : "Repasser en mode d'essai ?", { tidyDryRun: !data.tidyDryRun });
              }}
            />
          </span>
        </div>
        <p className="soft small">{data.tidyDryRun ? "Mode d'essai : ses fusions et suppressions attendent l'accord d'un admin dans Rangement." : "Il fusionne et supprime seul."}</p>
      </section>

      <section className="console-unit w2" aria-labelledby="u-voice">
        <div className="section-head unit-head">
          <Tape id="u-voice">Présence en vocal</Tape>
          <span className="push-right">
            <Switch
              on={data.voicePresence}
              label="Présence en vocal"
              onClick={() => {
                change(data.voicePresence ? "Garder ARCHIVE-9 hors du vocal ?" : "Laisser ARCHIVE-9 rejoindre le vocal ?", { voicePresence: !data.voicePresence });
              }}
            />
          </span>
        </div>
        <p className="soft small">
          {!data.voicePresence
            ? "Il reste hors des salons vocaux."
            : data.spontaneity === 0
              ? "En mode observateur, il reste hors du vocal."
              : "Il rejoint le salon vocal le plus peuplé, suit le monde et accueille à voix haute qui arrive avec un de ses fragments. Il n'entend rien de ce qui s'y dit."}
        </p>
      </section>

      <BudgetsUnit budgets={data.budgets} isOwner={isOwner} change={change} />

      <section className="console-unit" aria-labelledby="u-channels">
        <div className="section-head unit-head">
          <Tape id="u-channels">Salons qu'il écoute</Tape>
          <span className="meta strong">
            {listened.size} sur {data.channels.length}
          </span>
          {data.channels.length > 0 && (
            <>
              <label htmlFor="channel-q" className="sr-only">
                Chercher un salon
              </label>
              <input
                id="channel-q"
                type="search"
                className="search px-dim push-right"
                placeholder="Chercher un salon…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                }}
              />
            </>
          )}
        </div>
        {data.channels.length === 0 ? (
          <p className="empty">La liste des salons arrive au prochain démarrage du bot.</p>
        ) : (
          <>
            <div className="patchboard scroll-box">
              {groups.size === 0 && <p className="empty">Aucun salon ne s'appelle comme ça.</p>}
              {[...groups].map(([category, list]) => {
                const all = list.every((c) => listened.has(c.id));
                return (
                  <div key={category} className="patch-row">
                    <div className="patch-head">
                      <span className="label">{category}</span>
                      <span className="meta">
                        {list.filter((c) => listened.has(c.id)).length}/{list.length}
                      </span>
                      <button
                        type="button"
                        className="link-button push-right"
                        onClick={() => {
                          change(all ? `Ne plus écouter les ${String(list.length)} salons de ${category} ?` : `Écouter tous les salons de ${category} ?`, setGroup(list.map((c) => c.id), !all));
                        }}
                      >
                        {all ? "tout couper" : "tout écouter"}
                      </button>
                    </div>
                    <div className="keys">
                      {list.map((c) => {
                        const on = listened.has(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className={`key${on ? " on" : ""}`}
                            aria-pressed={on}
                            onClick={() => {
                              change(on ? `Ne plus écouter ${channelLabel(c)} ?` : `Écouter et archiver ${channelLabel(c)} ?`, setGroup([c.id], !on));
                            }}
                          >
                            <i className="led" aria-hidden="true" />
                            {c.voice ? (
                              <span className="voice-chat" title="Le chat texte de ce salon vocal">
                                <PixelIcon name="voice" label="chat du vocal" />
                                {c.name}
                              </span>
                            ) : (
                              `#${c.name}`
                            )}
                            {c.isPublic === false && <span className="meta"> · privé</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            {data.catchUp.ready.length > 0 && (
              <div className="row-wrap" style={{ marginTop: 12 }}>
                <span className="label">À rattraper</span>
                {data.catchUp.ready.map((id) => {
                  const c = data.channels.find((x) => x.id === id);
                  return (
                    c && (
                      <button key={id} type="button" className="button-ghost small" onClick={() => { setCatchUp(c); }}>
                        Rattraper {channelLabel(c)}
                      </button>
                    )
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
      {isOwner && <TrialsUnit />}
      {catchUp && (
        <CatchUpSheet
          channel={catchUp}
          max={data.catchUp.max}
          onClose={() => {
            setCatchUp(null);
          }}
        />
      )}
      {ask && (
        <Confirm
          text={ask.text}
          art={ask.art}
          onYes={() => {
            save.mutate(ask.change);
          }}
          onClose={() => {
            setAsk(null);
          }}
        />
      )}
    </div>
  );
}

function AccessTab() {
  const client = useQueryClient();
  const [q, setQ] = useState("");
  const [ask, setAsk] = useState<AccessRow | null>(null);
  const { data } = useQuery({ queryKey: ["access"], queryFn: () => getJson<AccessRow[]>("/api/access") });
  const toggle = useMutation({
    mutationFn: (row: AccessRow) => postJson("/api/access", { memberId: row.id, admin: !row.isAdmin }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["access"] }),
  });
  const needle = q.trim().toLowerCase();
  const rows = (data ?? []).filter((r) => !needle || [r.name, r.username, r.id].some((v) => v.toLowerCase().includes(needle))).sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || Number(b.isAdmin) - Number(a.isAdmin));
  const admins = rows.filter((r) => r.isAdmin || r.isOwner);
  const others = rows.filter((r) => !r.isAdmin && !r.isOwner);
  return (
    <div className="stack-32">
      <section aria-labelledby="acces" className="warm-block">
        <h2 id="acces">Qui peut régler ARCHIVE-9</h2>
        <ul className="plain badges">
          {admins.map((r) => (
            <li key={r.id} className={`access-badge${r.isOwner ? " owner" : ""}`} style={tilt(r.name, 2)}>
              <i className="badge-clip" aria-hidden="true" />
              <span className="badge-stripe">{r.isOwner ? "PROPRIÉTAIRE" : "ADMIN"}</span>
              <Avatar id={r.id} name={r.name} hash={r.avatar} size={72} />
              <b className="badge-name">{r.name}</b>
              <span className="ink-meta">@{r.username}</span>
              <span className="card-ref">{r.id}</span>
              {!r.isOwner && (
                <button type="button" className="ink-link" onClick={() => { setAsk(r); }}>
                  Retirer le badge
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="membres" className="panel px-dim">
        <div className="section-head unit-head">
          <h2 id="membres">Les autres membres</h2>
          <label htmlFor="acces-q" className="sr-only">
            Chercher un membre
          </label>
          <input
            id="acces-q"
            type="search"
            className="search px-dim push-right"
            placeholder="Chercher un membre…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
        </div>
        <ul className="plain scroll-box access-list">
          {others.map((r) => (
            <li key={r.id} className="access-row">
              <Avatar id={r.id} name={r.name} hash={r.avatar} size={32} />
              <span className="grow" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <span>{r.name}</span>
                <span className="meta">
                  @{r.username} · {r.id}
                </span>
              </span>
              <button type="button" className="button-ghost small" onClick={() => { setAsk(r); }}>
                Lui donner un badge
              </button>
            </li>
          ))}
        </ul>
      </section>
      {ask && (
        <Confirm
          text={ask.isAdmin ? `Retirer les droits d'admin à ${ask.name} ?` : `Nommer ${ask.name} admin ?`}
          onYes={() => {
            toggle.mutate(ask);
          }}
          onClose={() => {
            setAsk(null);
          }}
        />
      )}
    </div>
  );
}

export type AdminSection = "reglages" | "acces" | "carnet" | "rangement" | "tiroirs" | "stockage" | "direct";

const ADMIN_TITLES: Record<AdminSection, string> = {
  reglages: "Réglages",
  acces: "Accès",
  carnet: "Mon carnet",
  rangement: "Rangement",
  tiroirs: "Tiroirs",
  stockage: "Stockage",
  direct: "Le direct",
};

const TECHNIQUE: Partial<Record<AdminSection, TechniqueSectionKey>> = { carnet: "notes", rangement: "tidy", tiroirs: "drawers", stockage: "storage" };

/** The admin pages, one per section. Accès is the owner's. */
export function Admin({ viewer, section }: { viewer: Viewer; section: AdminSection }) {
  if (!viewer.isAdmin || (section === "acces" && !viewer.isOwner))
    return (
      <main className="soon">
        <h1 style={{ fontSize: 28 }}>{viewer.isAdmin ? "Réservé au propriétaire." : "Réservé aux admins."}</h1>
      </main>
    );
  const technique = TECHNIQUE[section];
  return (
    <main className="page cascade">
      <h1 className="page-title">{ADMIN_TITLES[section]}</h1>
      {section === "reglages" && <PassAlerts />}
      {section === "reglages" ? <SettingsTab isOwner={viewer.isOwner} /> : section === "acces" ? <AccessTab /> : section === "direct" ? <AdminDirect /> : technique && <TechniqueSection section={technique} />}
    </main>
  );
}
