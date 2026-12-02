import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getJson, postJson, type DirectView, type LiveScreenSettings, type OpenScreen } from "../api.ts";
import { Clock, Switch, Tape } from "../components/Console.tsx";
import { Sheet } from "../components/Sheet.tsx";
import { when } from "../format.ts";

const DURATIONS = [10, 15, 20, 30, 60];
const SCREENS: Record<string, string> = {
  archives: "La salle des archives",
  stats: "Mes chiffres",
  journal: "Ce que je fais",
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
  const save = useMutation({ mutationFn: (next: LiveScreenSettings) => postJson("/api/direct", next) });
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
    mutationFn: () => postJson<{ key: string }>("/api/direct/keys", {}),
    onSuccess: (r) => {
      setNewKey(r.key);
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
    if (data) setS(data.settings);
  }, [data]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => { setFlash(""); }, 2500);
    return () => {
      clearTimeout(t);
    };
  }, [flash]);

  if (!data || !s) return <div aria-busy="true" />;
  const set = (next: LiveScreenSettings) => {
    setS(next);
    save.mutate(next);
  };
  const shown = s.rotation.filter((r) => r.on);
  const loop = shown.reduce((a, r) => a + r.seconds, 0);
  const move = (i: number, by: number) => {
    const list = [...s.rotation];
    const a = list[i];
    const b = list[i + by];
    if (!a || !b) return;
    list[i] = b;
    list[i + by] = a;
    set({ ...s, rotation: list });
  };
  const anim = (k: string, sound: boolean) => s.animations[k] ?? { image: true, sound };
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

      <section className="console-unit w3" aria-labelledby="d-rotation">
        <div className="section-head unit-head">
          <Tape id="d-rotation">Ce qui passe à l'écran</Tape>
          <span className="meta strong push-right">
            {shown.length} sur {s.rotation.length} · un tour de {Math.floor(loop / 60)} min {String(loop % 60).padStart(2, "0")}
          </span>
        </div>
        <ol className="plain rotation">
          {s.rotation.map((r, i) => {
            const label = SCREENS[r.key] ?? r.key;
            return (
              <li key={r.key}>
                <button type="button" className={`key${r.on ? " on" : ""}`} aria-pressed={r.on} onClick={() => { set({ ...s, rotation: s.rotation.map((x) => (x.key === r.key ? { ...x, on: !x.on } : x)) }); }}>
                  <i className="led" aria-hidden="true" />
                  {label}
                </button>
                <select
                  className="mini-select"
                  aria-label={`Durée de ${label}`}
                  value={r.seconds}
                  onChange={(e) => {
                    set({ ...s, rotation: s.rotation.map((x) => (x.key === r.key ? { ...x, seconds: Number(e.target.value) } : x)) });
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
                <button type="button" className="mini-arrow" aria-label={`Descendre ${label}`} disabled={i === s.rotation.length - 1} onClick={() => { move(i, 1); }}>
                  ▼
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="console-unit w3" aria-labelledby="d-music">
        <div className="section-head unit-head">
          <Tape id="d-music">Sa musique</Tape>
          <span className="push-right">
            <Switch on={s.music.on} label="Jouer sa musique de fond" onClick={() => { set({ ...s, music: { ...s.music, on: !s.music.on } }); }} />
          </span>
        </div>
        <p className="soft small">Sa musique de fond, en boucle.</p>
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
              value={s.music[k]}
              onChange={(e) => {
                set({ ...s, music: { ...s.music, [k]: Number(e.target.value) } });
              }}
            />
            <b>{s.music[k]} %</b>
          </label>
        ))}
        <div className="keys">
          {PARTS.map(([k, label, color]) => {
            const on = s.music.parts[k] ?? true;
            return (
              <button key={k} type="button" className={`key${on ? " on" : ""}`} aria-pressed={on} onClick={() => { set({ ...s, music: { ...s.music, parts: { ...s.music.parts, [k]: !on } } }); }}>
                <i className="led" style={on ? { background: color, boxShadow: `0 0 8px ${color}` } : undefined} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="console-unit w3" aria-labelledby="d-night">
        <Tape id="d-night">Sa nuit</Tape>
        <div className="clocks">
          <Clock label="Début" hour={s.night.start} min={0} max={23} onSet={(h) => { set({ ...s, night: { ...s.night, start: h } }); }} />
          <Clock label="Fin" hour={s.night.end} min={0} max={23} onSet={(h) => { set({ ...s, night: { ...s.night, end: h } }); }} />
        </div>
        {(
          [
            ["mute", "Couper le son la nuit"],
            ["dim", "Assombrir l'écran la nuit"],
            ["sunrise", "Jouer le lever et le coucher"],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="unit-row">
            <Switch on={s.night[k]} label={label} onClick={() => { set({ ...s, night: { ...s.night, [k]: !s.night[k] } }); }} />
            <span className="soft small">{label}</span>
          </div>
        ))}
      </section>

      <section className="console-unit w3" aria-labelledby="d-public">
        <Tape id="d-public">Ce que le direct montre</Tape>
        <div className="unit-row">
          <Switch on={s.audience.machine} label="Montrer la machine" onClick={() => { set({ ...s, audience: { ...s.audience, machine: !s.audience.machine } }); }} />
          <span className="soft small">Montrer la machine (processeur, mémoire, température, services) sur le direct</span>
        </div>
        <div className="unit-row">
          <Switch on={s.audience.names} label="Montrer les pseudos" onClick={() => { set({ ...s, audience: { ...s.audience, names: !s.audience.names } }); }} />
          <span className="soft small">Montrer les pseudos, sinon des initiales</span>
        </div>
        <p className="meta">Les membres qui ont refusé n'y apparaissent jamais, ni rien de leurs messages privés.</p>
      </section>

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

      <section className="console-unit" aria-labelledby="d-anims">
        <div className="section-head unit-head">
          <Tape id="d-anims">Ses animations</Tape>
          <span className="meta strong push-right">{ANIMATIONS.length} événements</span>
        </div>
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
                        <button type="button" className={`key small${a[part] ? " on" : ""}`} aria-pressed={a[part]} aria-label={`${part === "image" ? "Image" : "Son"} pour ${event}`} onClick={() => { set({ ...s, animations: { ...s.animations, [k]: { ...a, [part]: !a[part] } } }); }}>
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
      </section>

      <section className="console-unit" aria-labelledby="d-address">
        <Tape id="d-address">Ton adresse d'écran</Tape>
        <p className="soft">
          Chaque écran prend ton pseudo et un numéro, dans l'ordre où tu les branches. Le prochain s'appellera <b>{data.nextName}</b>.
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
            <button type="button" className="button" disabled={makeKey.isPending} onClick={() => { makeKey.mutate(); }}>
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
          <span className="meta strong push-right">{data.keys.length}</span>
        </div>
        {data.keys.length === 0 ? (
          <p className="empty">Aucune clé pour l'instant.</p>
        ) : (
          <ul className="plain screen-list">
            {data.keys.map((k) => (
              <li key={k.id}>
                <i className={`led${k.lastUsedAt ? " on" : ""}`} aria-hidden="true" />
                <b>{k.isMine ? "Toi" : k.name}</b>
                <span className="meta">
                  {k.hint}… · créée {when(k.createdAt)} · {k.lastUsedAt ? `servie ${when(k.lastUsedAt)}` : "jamais servie"}
                </span>
                <span className="row-wrap push-right">
                  <button
                    type="button"
                    className="button-ghost small"
                    disabled={revoke.isPending}
                    onClick={() => {
                      setRevoking({ id: k.id, label: `${k.hint}…` });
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
        <Sheet title={`Révoquer la clé ${revoking.label} ?`} onClose={() => { setRevoking(null); }}>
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
