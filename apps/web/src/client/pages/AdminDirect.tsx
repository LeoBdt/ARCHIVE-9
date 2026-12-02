import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getJson, postJson, type DirectView, type LiveScreenSettings, type OpenScreen, type ScreenKey, type ScreenOverrides } from "../api.ts";
import { Clock, Switch, Tape } from "../components/Console.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { when } from "../format.ts";

const DURATIONS = [10, 15, 20, 30, 60];
const SCREENS: Record<string, string> = {
  archives: "La salle des archives",
  stats: "Mes chiffres",
  journal: "Historique",
  machine: "La machine",
  links: "Carte des liens",
  top: "Top du jour",
  countdown: "Compte à rebours",
  weather: "Météo de l'humeur",
  birthday: "Son anniversaire",
};
const PARTS: [string, string, string][] = [
  ["idle", "Veille", "#7cc4ff"],
  ["circuits", "Circuits", "#6ee7a8"],
  ["orbit", "Orbite", "#c4a0ff"],
  ["cloud", "Nuage", "#f5c04a"],
  ["back", "Retour", "#ff8a95"],
];
const MILESTONES: [string, string, number][] = [
  ["facts", "Fragments, tous les", 10],
  ["bigFacts", "Gros palier, tous les", 100],
  ["relations", "Relations, toutes les", 1],
  ["skills", "Skills, tous les", 1],
  ["replies", "Réponses en un jour", 10],
  ["versions", "Versions du noyau, toutes les", 1],
];
const AGES: [string, string][] = [
  ["month", "1 mois"],
  ["hundredDays", "100 jours"],
  ["year", "1 an"],
];
/** Event, animation, and whether it makes a sound unless told otherwise. */
const ANIMATIONS: [string, string, string, boolean][] = [
  ["info", "Il retient une info", "Compteur géant", true],
  ["burst", "Plusieurs infos d'un coup", "Mode rafale", true],
  ["firstFact", "Premier fragment sur quelqu'un", "Le dossier qui s'ouvre", true],
  ["relationUp", "Une relation monte", "Compteur géant", true],
  ["relationDown", "Une relation baisse", "Compteur géant", true],
  ["skill", "Nouveau skill", "Plein écran jaune", true],
  ["midday", "Réflexion de midi", "Plein écran violet", true],
  ["evening", "Réflexion du soir", "Mode cinéma", true],
  ["tidy", "Ménage du soir", "Scan et doublons", true],
  ["milestone", "Palier atteint", "Animation de palier", true],
  ["newMember", "Nouveau membre", "Sa scène", true],
  ["budget", "Budget à 80 %, puis épuisé", "Alerte budget", true],
  ["version", "Nouvelle version", "La télé qui s'allume", true],
  ["fallback", "Noyau de secours", "Glitch", true],
  ["replies", "Réponses et actions", "Bandeau", false],
  ["sunrise", "Lever", "Le lever", true],
  ["sunset", "Coucher", "Le coucher", true],
];

/** What a kiosk can set for itself; the milestones and its ages are the same on every screen. */
const OWN = ["rotation", "music", "night", "audience", "animations"] as const;
type Own = (typeof OWN)[number];

/** The general settings with what one kiosk changes, as the site sends them to it. */
function withOwn(general: LiveScreenSettings, own: ScreenOverrides): LiveScreenSettings {
  const missing = own.rotation ? general.rotation.filter((g) => !own.rotation?.some((r) => r.key === g.key)) : [];
  return { ...general, ...own, rotation: own.rotation ? [...own.rotation, ...missing] : general.rotation };
}

/** Admin › Le direct: the screens plugged in, what they show, their sound, their nights and their milestones. */
export function AdminDirect() {
  const queries = useQueryClient();
  const { data } = useQuery({ queryKey: ["direct"], queryFn: () => getJson<DirectView>("/api/direct") });
  // The screens come and go: asked again every few seconds, apart from the settings.
  const open = useQuery({ queryKey: ["direct-screens"], queryFn: () => getJson<OpenScreen[]>("/api/direct/screens"), refetchInterval: 5000 });
  const [s, setS] = useState<LiveScreenSettings | null>(null);
  const [flash, setFlash] = useState("");
  const [screen, setScreen] = useState({ sound: true, intro: false, music: true });
  /** Shown once, right after it is made. */
  const [newKey, setNewKey] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<{ id: string; label: string } | null>(null);
  const [newName, setNewName] = useState("");
  /** The keys with their own settings, changed here before the server answers. */
  const [keys, setKeys] = useState<ScreenKey[]>([]);
  /** Whose settings the page shows: a key's, or every screen's with null. */
  const [scope, setScope] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (next: LiveScreenSettings) => postJson("/api/direct", next) });
  const saveKey = useMutation({
    mutationFn: ({ id, change }: { id: string; change: { name?: string; settings?: ScreenOverrides } }) => postJson(`/api/direct/keys/${id}`, change),
    onError: (e) => {
      setFlash(e.message === "name_taken" ? "Un écran porte déjà ce nom." : "Enregistrement impossible.");
      void queries.invalidateQueries({ queryKey: ["direct"] });
    },
  });
  const command = useMutation({
    mutationFn: ({ target, what }: { target: string; what: "reload" | "test" | `test:${string}`; done: string }) => postJson<{ sent: number }>(`/api/direct/screens/${target}/${what}`, {}),
    onSuccess: (r, v) => {
      setFlash(r.sent ? v.done : "Aucun écran ne l'a reçu.");
      void queries.invalidateQueries({ queryKey: ["direct-screens"] });
    },
    onError: () => {
      setFlash("Envoi impossible.");
    },
  });
  const makeKey = useMutation({
    mutationFn: (name: string) => postJson<{ key: string }>("/api/direct/keys", { name }),
    onError: (e) => {
      setFlash(e.message === "name_taken" ? "Un écran porte déjà ce nom." : "Création impossible.");
    },
    onSuccess: (r) => {
      setNewKey(r.key);
      setNewName("");
      void queries.invalidateQueries({ queryKey: ["direct"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => postJson(`/api/direct/keys/${id}/revoke`, {}),
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ["direct"] });
    },
  });
  useEffect(() => {
    if (!data) return;
    setS(data.settings);
    setKeys(data.keys);
  }, [data]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => { setFlash(""); }, 2500);
    return () => {
      clearTimeout(t);
    };
  }, [flash]);

  if (!data || !s) return <div aria-busy="true" />;
  const current = scope ? (keys.find((k) => k.id === scope) ?? null) : null;
  /** What the shown screen follows: the general settings, with its own sections for a kiosk. */
  const v = current ? withOwn(s, current.settings) : s;
  const owns = (sec: Own) => !current || current.settings[sec] !== undefined;
  const changeKey = (id: string, change: { name?: string; settings?: ScreenOverrides }) => {
    setKeys((list) => list.map((k) => (k.id === id ? { ...k, ...change } : k)));
    saveKey.mutate({ id, change });
  };
  /** A change goes to the general settings, or to the sections the shown kiosk sets for itself. */
  const set = (next: LiveScreenSettings) => {
    if (!current) {
      setS(next);
      save.mutate(next);
      return;
    }
    const own: ScreenOverrides = {};
    for (const sec of OWN) if (current.settings[sec] !== undefined) Object.assign(own, { [sec]: next[sec] });
    changeKey(current.id, { settings: own });
  };
  /** A kiosk takes a section for itself, starting from the general one, or gives it back. */
  const toggleOwn = (sec: Own) => {
    if (!current) return;
    const own: ScreenOverrides = {};
    for (const x of OWN) {
      if (x === sec) {
        if (current.settings[x] === undefined) Object.assign(own, { [x]: s[x] });
      } else if (current.settings[x] !== undefined) Object.assign(own, { [x]: current.settings[x] });
    }
    changeKey(current.id, { settings: own });
  };
  const ownSwitch = (sec: Own) =>
    current && (
      <span className="own-switch push-right">
        <span className="soft small">Propre à {current.name}</span>
        <Switch on={owns(sec)} label={`Réglage propre à ${current.name}`} onClick={() => { toggleOwn(sec); }} />
      </span>
    );
  const shown = v.rotation.filter((r) => r.on);
  const loop = shown.reduce((a, r) => a + r.seconds, 0);
  const move = (i: number, by: number) => {
    const list = [...v.rotation];
    const a = list[i];
    const b = list[i + by];
    if (!a || !b) return;
    list[i] = b;
    list[i + by] = a;
    set({ ...v, rotation: list });
  };
  const anim = (k: string, sound: boolean) => v.animations[k] ?? { image: true, sound };
  const query = new URLSearchParams({ cle: newKey ?? "TA-CLE" });
  if (!screen.sound) query.set("son", "0");
  if (!screen.intro) query.set("intro", "0");
  if (!screen.music) query.set("musique", "0");
  const url = `${window.location.origin}/direct?${query.toString()}`;
  const kiosk = `chromium --kiosk --noerrdialogs --autoplay-policy=no-user-gesture-required "${url}"`;
  const screens = open.data ?? data.screens;
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => { setFlash("Copié."); },
      () => { setFlash("Copie impossible : sélectionne le texte."); },
    );
  };

  return (
    <div className="console">
      <section className="console-unit" aria-labelledby="d-screens">
        <div className="section-head unit-head">
          <Tape id="d-screens" red>
            Les écrans branchés
          </Tape>
          <span className="meta strong push-right">{screens.length} en ce moment</span>
        </div>
        {screens.length === 0 ? (
          <p className="empty">Aucun écran ne montre le direct en ce moment.</p>
        ) : (
          <ul className="plain screen-list">
            {screens.map((e) => (
              <li key={e.id}>
                <i className="led on" aria-hidden="true" />
                <b>{e.name}</b>
                <span className="meta">
                  {e.kind} · depuis {when(e.since)} · {e.sound ? "avec le son" : "sans son"}
                  {e.music ? ` · musique : ${PARTS.find(([k]) => k === e.music)?.[1] ?? e.music}` : ""}
                </span>
                <span className="row-wrap push-right">
                  {e.keyId && (
                    <button type="button" className="button-ghost small" onClick={() => { setScope(e.keyId); }}>
                      Régler
                    </button>
                  )}
                  <button type="button" className="button-ghost small" onClick={() => { command.mutate({ target: e.id, what: "reload", done: `${e.name} se recharge.` }); }}>
                    Recharger
                  </button>
                  <button type="button" className="button-ghost small" onClick={() => { command.mutate({ target: e.id, what: "test", done: `Test envoyé à ${e.name}.` }); }}>
                    Tester
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="row-wrap">
          <button type="button" className="button" disabled={!screens.length} onClick={() => { command.mutate({ target: "all", what: "reload", done: "Tous les écrans se rechargent." }); }}>
            Recharger tous les écrans
          </button>
          <button type="button" className="button-ghost" disabled={!screens.length} onClick={() => { command.mutate({ target: "all", what: "test", done: "Test envoyé à tous les écrans." }); }}>
            Envoyer un test
          </button>
          <span className="meta" aria-live="polite">
            {flash}
          </span>
        </div>
      </section>

      <section className="console-unit" aria-labelledby="d-scope">
        <Tape id="d-scope">Réglages de</Tape>
        <div className="keys">
          <button type="button" className={`key${current ? "" : " on"}`} aria-pressed={!current} onClick={() => { setScope(null); }}>
            <i className="led" aria-hidden="true" />
            Tous les écrans
          </button>
          {keys.map((k) => (
            <button key={k.id} type="button" className={`key${current?.id === k.id ? " on" : ""}`} aria-pressed={current?.id === k.id} onClick={() => { setScope(k.id); }}>
              <i className="led" aria-hidden="true" />
              {k.name}
            </button>
          ))}
        </div>
        {current ? (
          <>
            <div className="unit-row">
              <label htmlFor="d-screen-name" className="label small">
                Nom de l'écran
              </label>
              <input
                key={current.id}
                id="d-screen-name"
                className="search px-dim"
                maxLength={40}
                placeholder="Bureau, salon…"
                defaultValue={current.name}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  // A kiosk always has a name: emptied, it keeps the one it had.
                  if (!name) e.target.value = current.name;
                  else if (name !== current.name) changeKey(current.id, { name });
                }}
              />
            </div>
            <p className="meta">Ce qui n'est pas propre à cet écran suit le réglage de tous les écrans. Ses paliers et son âge sont les mêmes partout.</p>
          </>
        ) : (
          keys.length === 0 && <p className="meta">Une clé par kiosque permet de régler chaque écran à part.</p>
        )}
      </section>

      <section className="console-unit w3" aria-labelledby="d-rotation">
        <div className="section-head unit-head">
          <Tape id="d-rotation">Ce qui passe à l'écran</Tape>
          <span className="meta strong push-right">
            {shown.length} sur {v.rotation.length} · un tour de {Math.floor(loop / 60)} min {String(loop % 60).padStart(2, "0")}
          </span>
          {ownSwitch("rotation")}
        </div>
        <fieldset className="unit-body" disabled={!owns("rotation")}>
        <ol className="plain rotation">
          {v.rotation.map((r, i) => {
            const label = SCREENS[r.key] ?? r.key;
            return (
              <li key={r.key}>
                <button type="button" className={`key${r.on ? " on" : ""}`} aria-pressed={r.on} onClick={() => { set({ ...v, rotation: v.rotation.map((x) => (x.key === r.key ? { ...x, on: !x.on } : x)) }); }}>
                  <i className="led" aria-hidden="true" />
                  {label}
                </button>
                <select
                  className="mini-select"
                  aria-label={`Durée de ${label}`}
                  value={r.seconds}
                  onChange={(e) => {
                    set({ ...v, rotation: v.rotation.map((x) => (x.key === r.key ? { ...x, seconds: Number(e.target.value) } : x)) });
                  }}
                >
                  {DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} s
                    </option>
                  ))}
                </select>
                <button type="button" className="mini-arrow" aria-label={`Monter ${label}`} disabled={i === 0} onClick={() => { move(i, -1); }}>
                  ▲
                </button>
                <button type="button" className="mini-arrow" aria-label={`Descendre ${label}`} disabled={i === v.rotation.length - 1} onClick={() => { move(i, 1); }}>
                  ▼
                </button>
              </li>
            );
          })}
        </ol>
        </fieldset>
      </section>

      <section className="console-unit w3" aria-labelledby="d-music">
        <div className="section-head unit-head">
          <Tape id="d-music">Sa musique</Tape>
          {ownSwitch("music")}
        </div>
        <fieldset className="unit-body" disabled={!owns("music")}>
        <div className="unit-row">
          <Switch on={v.music.on} label="Jouer sa musique de fond" onClick={() => { set({ ...v, music: { ...v.music, on: !v.music.on } }); }} />
          <span className="soft small">Sa musique de fond, en boucle.</span>
        </div>
        {(
          [
            ["music", "Musique"],
            ["effects", "Bruitages"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="fader">
            <span>{label}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={v.music[k]}
              onChange={(e) => {
                set({ ...v, music: { ...v.music, [k]: Number(e.target.value) } });
              }}
            />
            <b>{v.music[k]} %</b>
          </label>
        ))}
        <div className="keys">
          {PARTS.map(([k, label, color]) => {
            const on = v.music.parts[k] ?? true;
            return (
              <button key={k} type="button" className={`key${on ? " on" : ""}`} aria-pressed={on} onClick={() => { set({ ...v, music: { ...v.music, parts: { ...v.music.parts, [k]: !on } } }); }}>
                <i className="led" style={on ? { background: color, boxShadow: `0 0 8px ${color}` } : undefined} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        </fieldset>
      </section>

      <section className="console-unit w3" aria-labelledby="d-night">
        <div className="section-head unit-head">
          <Tape id="d-night">Sa nuit</Tape>
          {ownSwitch("night")}
        </div>
        <fieldset className="unit-body" disabled={!owns("night")}>
        <div className="clocks">
          <Clock key={`${scope ?? "all"}-start`} label="Début" hour={v.night.start} min={0} max={23} onSet={(h) => { set({ ...v, night: { ...v.night, start: h } }); }} />
          <Clock key={`${scope ?? "all"}-end`} label="Fin" hour={v.night.end} min={0} max={23} onSet={(h) => { set({ ...v, night: { ...v.night, end: h } }); }} />
        </div>
        {(
          [
            ["mute", "Couper le son la nuit"],
            ["dim", "Assombrir l'écran la nuit"],
            ["sunrise", "Jouer le lever et le coucher"],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="unit-row">
            <Switch on={v.night[k]} label={label} onClick={() => { set({ ...v, night: { ...v.night, [k]: !v.night[k] } }); }} />
            <span className="soft small">{label}</span>
          </div>
        ))}
        </fieldset>
      </section>

      <section className="console-unit w3" aria-labelledby="d-public">
        <div className="section-head unit-head">
          <Tape id="d-public">Ce que le direct montre</Tape>
          {ownSwitch("audience")}
        </div>
        <fieldset className="unit-body" disabled={!owns("audience")}>
        <div className="unit-row">
          <Switch on={v.audience.machine} label="Montrer la machine" onClick={() => { set({ ...v, audience: { ...v.audience, machine: !v.audience.machine } }); }} />
          <span className="soft small">Montrer la machine (processeur, mémoire, température, services) sur le direct</span>
        </div>
        <div className="unit-row">
          <Switch on={v.audience.names} label="Montrer les pseudos" onClick={() => { set({ ...v, audience: { ...v.audience, names: !v.audience.names } }); }} />
          <span className="soft small">Montrer les pseudos et les photos de profil, sinon des initiales</span>
        </div>
        <p className="meta">Les membres qui ont refusé n'y apparaissent jamais, ni rien de leurs messages privés.</p>
        </fieldset>
      </section>

      {!current && (
      <section className="console-unit" aria-labelledby="d-milestones">
        <Tape id="d-milestones">Ses paliers</Tape>
        <div className="milestones">
          {MILESTONES.map(([k, label, step]) => (
            <label key={k}>
              <span>{label}</span>
              <input
                type="number"
                className="odo-input"
                min={step}
                step={step}
                value={s.milestones[k] ?? step}
                onChange={(e) => {
                  set({ ...s, milestones: { ...s.milestones, [k]: Math.max(step, Number(e.target.value)) } });
                }}
              />
            </label>
          ))}
        </div>
        <div className="keys">
          <span className="label small">Son âge</span>
          {AGES.map(([k, label]) => {
            const on = s.ages[k] ?? true;
            return (
              <button key={k} type="button" className={`key${on ? " on" : ""}`} aria-pressed={on} onClick={() => { set({ ...s, ages: { ...s.ages, [k]: !on } }); }}>
                <i className="led" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        {data.lastMilestone && (
          <p className="meta">
            Dernier : {data.lastMilestone.label} · {when(data.lastMilestone.at)}
          </p>
        )}
      </section>
      )}

      <section className="console-unit" aria-labelledby="d-anims">
        <div className="section-head unit-head">
          <Tape id="d-anims">Ses animations</Tape>
          <span className="meta strong push-right">{ANIMATIONS.length} événements</span>
          {ownSwitch("animations")}
        </div>
        <fieldset className="unit-body" disabled={!owns("animations")}>
        <div className="table-wrap scroll-box">
          <table className="data anim-table">
            <thead>
              <tr>
                <th>Événement</th>
                <th>Animation</th>
                <th>Image</th>
                <th>Son</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {ANIMATIONS.map(([k, event, animation, sound]) => {
                const a = anim(k, sound);
                return (
                  <tr key={k}>
                    <td>{event}</td>
                    <td className="soft">{animation}</td>
                    {(["image", "sound"] as const).map((part) => (
                      <td key={part}>
                        <button type="button" className={`key small${a[part] ? " on" : ""}`} aria-pressed={a[part]} aria-label={`${part === "image" ? "Image" : "Son"} pour ${event}`} onClick={() => { set({ ...v, animations: { ...v.animations, [k]: { ...a, [part]: !a[part] } } }); }}>
                          <i className="led" aria-hidden="true" />
                          {a[part] ? "oui" : "non"}
                        </button>
                      </td>
                    ))}
                    <td>
                      <button type="button" className="button-ghost small" disabled={!screens.length} onClick={() => { command.mutate({ target: "all", what: `test:${k}`, done: `« ${animation} » envoyée aux écrans.` }); }}>
                        Tester
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </fieldset>
      </section>

      <section className="console-unit" aria-labelledby="d-address">
        <Tape id="d-address">Ton adresse d'écran</Tape>
        <p className="soft">
          Un kiosque prend le nom de sa clé. Dans un navigateur, le direct prend ton pseudo et un numéro : le prochain s'appellera <b>{data.nextName}</b>.
        </p>
        <div className="keys">
          {(
            [
              ["sound", "Son"],
              ["intro", "Intro"],
              ["music", "Musique"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={`key${screen[k] ? " on" : ""}`} aria-pressed={screen[k]} onClick={() => { setScreen({ ...screen, [k]: !screen[k] }); }}>
              <i className="led" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        {newKey ? (
          <p className="meta strong">Ta clé ne s'affichera plus : copie l'adresse maintenant.</p>
        ) : (
          <div className="row-wrap">
            <label htmlFor="d-new-name" className="sr-only">
              Nom de l'écran
            </label>
            <input id="d-new-name" className="search px-dim" maxLength={40} placeholder="Nom de l'écran (bureau, salon…)" value={newName} onChange={(e) => { setNewName(e.target.value); }} />
            <button type="button" className="button" disabled={makeKey.isPending || !newName.trim()} onClick={() => { makeKey.mutate(newName.trim()); }}>
              Créer une clé
            </button>
            <span className="meta">La clé dans l'adresse connecte le kiosque à ta place, pour le direct seulement.</span>
          </div>
        )}
        <code className="address-code">{url}</code>
        <div className="row-wrap">
          <button type="button" className="button-ghost small" disabled={!newKey} onClick={() => { copy(url); }}>
            Copier l'adresse
          </button>
        </div>
        <code className="address-code">{kiosk}</code>
        <div className="row-wrap">
          <button type="button" className="button-ghost small" disabled={!newKey} onClick={() => { copy(kiosk); }}>
            Copier la commande
          </button>
          <span className="meta" aria-live="polite">
            {flash}
          </span>
        </div>
      </section>

      <section className="console-unit" aria-labelledby="d-keys">
        <div className="section-head unit-head">
          <Tape id="d-keys">Les clés</Tape>
          <span className="meta strong push-right">{keys.length}</span>
        </div>
        {keys.length === 0 ? (
          <p className="empty">Aucune clé pour l'instant.</p>
        ) : (
          <ul className="plain screen-list">
            {keys.map((k) => (
              <li key={k.id}>
                <i className={`led${k.lastUsedAt ? " on" : ""}`} aria-hidden="true" />
                <b>{k.name}</b>
                <span className="meta">
                  {k.isMine ? "à toi" : `à ${k.owner}`} · {k.hint}… · créée {when(k.createdAt)} · {k.lastUsedAt ? `servie ${when(k.lastUsedAt)}` : "jamais servie"}
                </span>
                <span className="row-wrap push-right">
                  <button type="button" className="button-ghost small" onClick={() => { setScope(k.id); }}>
                    Régler
                  </button>
                  <button
                    type="button"
                    className="button-ghost small"
                    disabled={revoke.isPending}
                    onClick={() => {
                      setRevoking({ id: k.id, label: k.name });
                    }}
                  >
                    Révoquer
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {revoking && (
        <Sheet title={`Révoquer la clé de ${revoking.label} ?`} onClose={() => { setRevoking(null); }}>
          <p className="soft">Les kiosques qui s'en servent se déconnectent dans la minute.</p>
          <div className="row-wrap">
            <button
              type="button"
              className="button"
              onClick={() => {
                revoke.mutate(revoking.id);
                setRevoking(null);
              }}
            >
              Révoquer
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
