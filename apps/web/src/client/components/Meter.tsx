/** One bar cut in parts, with what each part is underneath. */
export function Meter({ parts, total, unit }: { parts: { label: string; value: number; color: string }[]; total: number; unit: (n: number) => string }) {
  return (
    <div className="meter-wrap">
      <div className="meter" role="img" aria-label={parts.map((p) => `${p.label} ${unit(p.value)}`).join(", ")}>
        {parts.map((p) => (
          <i key={p.label} style={{ width: `${String(Math.max(0.5, (p.value / Math.max(1, total)) * 100))}%`, background: p.color }} />
        ))}
      </div>
      <ul className="plain meter-legend">
        {parts.map((p) => (
          <li key={p.label}>
            <i style={{ background: p.color }} />
            <span className="grow">{p.label}</span>
            <span className="meta">{unit(p.value)}</span>
            <span className="meta">{Math.round((p.value / Math.max(1, total)) * 100)} %</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
