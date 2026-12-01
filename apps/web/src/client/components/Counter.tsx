import { formatCount } from "../format.ts";

/** A mechanical counter: one box per digit. */
export function Counter({ value, label, digits = 5 }: { value: number; label: string; digits?: number }) {
  return (
    <div className="counter">
      <span className="counter-digits" aria-label={`${formatCount(value)} ${label}`}>
        {String(value)
          .padStart(digits, "0")
          .split("")
          .map((d, i) => (
            <i key={i}>{d}</i>
          ))}
      </span>
      <span className="counter-label">{label}</span>
    </div>
  );
}
