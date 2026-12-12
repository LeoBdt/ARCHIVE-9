import { useState, type ReactNode } from "react";

/** A label-maker strip, like the ones stuck on machines. */
export function Tape({ id, red = false, children }: { id: string; red?: boolean; children: ReactNode }) {
  return (
    <h2 id={id} className={`tape-label${red ? " red" : ""}`}>
      {children}
    </h2>
  );
}

export function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? " on" : ""}`} onClick={onClick}>
      <span className="switch-knob" />
      <span className="switch-text">{on ? "OUI" : "NON"}</span>
    </button>
  );
}

/** A digital clock set with ▲ ▼, applied with one button. */
export function Clock({ label, hour, min, max, onSet }: { label: string; hour: number; min: number; max: number; onSet: (h: number) => void }) {
  const [draft, setDraft] = useState(hour);
  const wrap = (h: number) => (min <= max ? h : (h + 24) % 24);
  return (
    <div className="clock">
      <span className="label small">{label}</span>
      <div className="clock-face">
        <b>{String(draft).padStart(2, "0")}:00</b>
        <span className="clock-buttons">
          <button type="button" aria-label={`${label} plus tard`} disabled={min <= max && draft >= max} onClick={() => { setDraft(wrap(draft + 1)); }}>
            ▲
          </button>
          <button type="button" aria-label={`${label} plus tôt`} disabled={min <= max && draft <= min} onClick={() => { setDraft(wrap(draft - 1)); }}>
            ▼
          </button>
        </span>
      </div>
      {draft !== hour && (
        <button type="button" className="button-ghost small" onClick={() => { onSet(draft); setDraft(hour); }}>
          Régler à {String(draft).padStart(2, "0")}:00
        </button>
      )}
    </div>
  );
}

/** A number set with ▲ ▼, applied with its button: the clock's face, for a count. */
export function Counter({ label, value, min, max, unit, onSet }: { label: string; value: number; min: number; max: number; unit: (n: number) => string; onSet: (n: number) => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <div className="clock">
      <span className="label small">{label}</span>
      <div className="clock-face">
        <b>{String(draft)}</b>
        <span className="clock-buttons">
          <button type="button" aria-label={`${label} : plus`} disabled={draft >= max} onClick={() => { setDraft(draft + 1); }}>
            ▲
          </button>
          <button type="button" aria-label={`${label} : moins`} disabled={draft <= min} onClick={() => { setDraft(draft - 1); }}>
            ▼
          </button>
        </span>
      </div>
      {draft !== value && (
        <button type="button" className="button-ghost small" onClick={() => { onSet(draft); setDraft(value); }}>
          Régler à {unit(draft)}
        </button>
      )}
    </div>
  );
}
