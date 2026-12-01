import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getJson, HttpError, postJson, type DirectView } from "../api.ts";
import { Clock, Switch, Tape } from "../components/Console.tsx";
import { when } from "../format.ts";

const DURATIONS = [10, 15, 20, 30, 60];

/** Admin › Le direct: the screens plugged in, what they show, their sound, their nights and their milestones. */
export function AdminDirect() {
  const { data, error } = useQuery({ queryKey: ["direct"], queryFn: () => getJson<DirectView>("/api/direct"), retry: false });
  const [d, setD] = useState<DirectView | null>(null);
  const [flash, setFlash] = useState("");
  const [screen, setScreen] = useState({ name: "bureau", sound: true, intro: false, music: true });
  const save = useMutation({ mutationFn: (next: DirectView) => postJson("/api/direct", next) });
  useEffect(() => {
    if (data) setD(data);
  }, [data]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => { setFlash(""); }, 2500);
    return () => {
      clearTimeout(t);
    };
  }, [flash]);

  if (error instanceof HttpError && error.status === 404) return <p className="empty">Le direct n'est pas encore branché au site.</p>;
  if (!d) return <div aria-busy="true" />;
  const set = (next: DirectView) => {
    setD(next);
    save.mutate(next);
  };
  const shown = d.rotation.filter((r) => r.on);
  const loop = shown.reduce((a, r) => a + r.seconds, 0);
  const move = (i: number, by: number) => {
    const list = [...d.rotation];
    const j = i + by;
    const a = list[i];
    const b = list[j];
    if (!a || !b) return;
    list[i] = b;
    list[j] = a;
    set({ ...d, rotation: list });
  };
  const query = new URLSearchParams({ ecran: screen.name || "ecran", son: screen.sound ? "1" : "0", intro: screen.intro ? "1" : "0", musique: screen.music ? "1" : "0" });
  const url = `${window.location.origin}/direct?${query.toString()}`;
  const command = `chromium --kiosk --noerrdialogs --autoplay-policy=no-user-gesture-required "${url}"`;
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
          <span className="meta strong push-right">{d.screens.length} en ce moment</span>
        </div>
        <ul className="plain screen-list">
          {d.screens.map((e) => (
            <li key={e.id}>
              <i className="led on" aria-hidden="true" />
              <b>{e.name}</b>
              <span className="meta">
                {e.kind} · depuis {when(e.since)} · {e.sound ? "son" : "sans son"}
                {e.music ? ` · musique : ${e.music}` : ""}
              </span>
              <span className="row-wrap push-right">
                <button type="button" className="button-ghost small" onClick={() => { setFlash(`Rechargement envoyé à ${e.name}.`); }}>
                  Recharger
                </button>
                <button type="button" className="button-ghost small" onClick={() => { setFlash(`Bruitage de test envoyé à ${e.name}.`); }}>
                  Tester
                </button>
              </span>
            </li>
          ))}
        </ul>
        <div className="row-wrap">
          <button type="button" className="button" onClick={() => { setFlash("Rechargement envoyé à tous les écrans."); }}>
            Recharger tous les écrans
          </button>
          <button type="button" className="button-ghost" onClick={() => { setFlash("Bruitage de test envoyé partout."); }}>
            Envoyer un bruitage de test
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
            {shown.length} sur {d.rotation.length} · un tour de {Math.floor(loop / 60)} min {String(loop % 60).padStart(2, "0")}
          </span>
        </div>
        <ol className="plain rotation">
          {d.rotation.map((r, i) => (
            <li key={r.key}>
              <button type="button" className={`key${r.on ? " on" : ""}`} aria-pressed={r.on} onClick={() => { set({ ...d, rotation: d.rotation.map((x) => (x.key === r.key ? { ...x, on: !x.on } : x)) }); }}>
                <i className="led" aria-hidden="true" />
                {r.label}
              </button>
              <select
                className="mini-select"
                aria-label={`Durée de ${r.label}`}
                value={r.seconds}
                onChange={(e) => {
                  set({ ...d, rotation: d.rotation.map((x) => (x.key === r.key ? { ...x, seconds: Number(e.target.value) } : x)) });
                }}
              >
                {DURATIONS.map((s) => (
                  <option key={s} value={s}>
                    {s} s
                  </option>
                ))}
              </select>
              <button type="button" className="mini-arrow" aria-label={`Monter ${r.label}`} disabled={i === 0} onClick={() => { move(i, -1); }}>
                ▲
              </button>
              <button type="button" className="mini-arrow" aria-label={`Descendre ${r.label}`} disabled={i === d.rotation.length - 1} onClick={() => { move(i, 1); }}>
                ▼
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="console-unit w3" aria-labelledby="d-music">
        <Tape id="d-music">Sa musique</Tape>
        <div className="unit-row">
          <Switch on={d.music.on} label="Jouer sa musique de fond" onClick={() => { set({ ...d, music: { ...d.music, on: !d.music.on } }); }} />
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
              value={d.music[k]}
              onChange={(e) => {
                set({ ...d, music: { ...d.music, [k]: Number(e.target.value) } });
              }}
            />
            <b>{d.music[k]} %</b>
          </label>
        ))}
        <div className="keys">
          {d.music.parts.map((p) => (
            <button key={p.key} type="button" className={`key${p.on ? " on" : ""}`} aria-pressed={p.on} onClick={() => { set({ ...d, music: { ...d.music, parts: d.music.parts.map((x) => (x.key === p.key ? { ...x, on: !x.on } : x)) } }); }}>
              <i className="led" style={p.on ? { background: p.color, boxShadow: `0 0 8px ${p.color}` } : undefined} aria-hidden="true" />
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="console-unit w3" aria-labelledby="d-night">
        <Tape id="d-night">Sa nuit</Tape>
        <div className="clocks">
          <Clock label="Début" hour={d.night.start} min={0} max={23} onSet={(h) => { set({ ...d, night: { ...d.night, start: h } }); }} />
          <Clock label="Fin" hour={d.night.end} min={0} max={23} onSet={(h) => { set({ ...d, night: { ...d.night, end: h } }); }} />
        </div>
        {(
          [
            ["mute", "Couper le son la nuit"],
            ["dim", "Assombrir l'écran la nuit"],
            ["sunrise", "Jouer le lever et le coucher"],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="unit-row">
            <Switch on={d.night[k]} label={label} onClick={() => { set({ ...d, night: { ...d.night, [k]: !d.night[k] } }); }} />
            <span className="soft small">{label}</span>
          </div>
        ))}
      </section>

      <section className="console-unit w3" aria-labelledby="d-public">
        <Tape id="d-public">Ce que le public voit</Tape>
        <div className="unit-row">
          <Switch on={d.audience.machine} label="Montrer la machine" onClick={() => { set({ ...d, audience: { ...d.audience, machine: !d.audience.machine } }); }} />
          <span className="soft small">Montrer la machine (processeur, mémoire, température, services) sur le direct</span>
        </div>
        <div className="unit-row">
          <Switch on={d.audience.names} label="Montrer les pseudos" onClick={() => { set({ ...d, audience: { ...d.audience, names: !d.audience.names } }); }} />
          <span className="soft small">Montrer les pseudos, sinon des initiales</span>
        </div>
        <p className="meta">Les membres qui ont refusé n'y apparaissent jamais, ni rien de leurs messages privés.</p>
      </section>

      <section className="console-unit" aria-labelledby="d-milestones">
        <Tape id="d-milestones">Ses paliers</Tape>
        <div className="milestones">
          {d.milestones.map((m) => (
            <label key={m.key}>
              <span>{m.label}</span>
              <input
                type="number"
                className="odo-input"
                min={m.step}
                step={m.step}
                value={m.every}
                onChange={(e) => {
                  set({ ...d, milestones: d.milestones.map((x) => (x.key === m.key ? { ...x, every: Math.max(m.step, Number(e.target.value)) } : x)) });
                }}
              />
            </label>
          ))}
        </div>
        <div className="keys">
          <span className="label small">Son âge</span>
          {d.ages.map((a) => (
            <button key={a.key} type="button" className={`key${a.on ? " on" : ""}`} aria-pressed={a.on} onClick={() => { set({ ...d, ages: d.ages.map((x) => (x.key === a.key ? { ...x, on: !x.on } : x)) }); }}>
              <i className="led" aria-hidden="true" />
              {a.label}
            </button>
          ))}
        </div>
        {d.lastMilestone && (
          <p className="meta">
            Dernier : {d.lastMilestone.label} · {when(d.lastMilestone.at)}
          </p>
        )}
      </section>

      <section className="console-unit" aria-labelledby="d-anims">
        <div className="section-head unit-head">
          <Tape id="d-anims">Ses animations</Tape>
          <span className="meta strong push-right">{d.animations.length} événements</span>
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
              {d.animations.map((a) => (
                <tr key={a.key}>
                  <td>{a.event}</td>
                  <td className="soft">{a.animation}</td>
                  {(["image", "sound"] as const).map((k) => (
                    <td key={k}>
                      <button type="button" className={`key small${a[k] ? " on" : ""}`} aria-pressed={a[k]} aria-label={`${k === "image" ? "Image" : "Son"} pour ${a.event}`} onClick={() => { set({ ...d, animations: d.animations.map((x) => (x.key === a.key ? { ...x, [k]: !x[k] } : x)) }); }}>
                        <i className="led" aria-hidden="true" />
                        {a[k] ? "oui" : "non"}
                      </button>
                    </td>
                  ))}
                  <td>
                    <button type="button" className="button-ghost small" onClick={() => { setFlash(`« ${a.animation} » envoyée aux écrans.`); }}>
                      Tester
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="console-unit" aria-labelledby="d-address">
        <Tape id="d-address">L'adresse d'un écran</Tape>
        <div className="unit-row">
          <label className="address-name">
            <span className="label small">Nom</span>
            <input
              className="search px-dim"
              value={screen.name}
              onChange={(e) => {
                setScreen({ ...screen, name: e.target.value.replace(/\s+/g, "-").toLowerCase() });
              }}
            />
          </label>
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
        <code className="address-code">{url}</code>
        <div className="row-wrap">
          <button type="button" className="button-ghost small" onClick={() => { copy(url); }}>
            Copier l'adresse
          </button>
        </div>
        <code className="address-code">{command}</code>
        <div className="row-wrap">
          <button type="button" className="button-ghost small" onClick={() => { copy(command); }}>
            Copier la commande
          </button>
          <span className="meta" aria-live="polite">
            {flash}
          </span>
        </div>
      </section>
    </div>
  );
}
