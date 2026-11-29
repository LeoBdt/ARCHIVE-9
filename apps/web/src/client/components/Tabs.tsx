import { useSearchParams } from "react-router";

/** A row of tabs; the page shows the panel of the selected one. */
export function Tabs<K extends string>({ tabs, value, onChange, label, className = "tabs" }: { tabs: [K, string, number?][]; value: K; onChange: (k: K) => void; label: string; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={className}>
      {tabs.map(([key, text, count]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => {
            onChange(key);
          }}
        >
          {text}
          {count !== undefined && <span className="tab-count">{count}</span>}
        </button>
      ))}
    </div>
  );
}

/** The page's tab, kept in `?tab=` so a link can open it. The first key is the default. */
export function useTab<K extends string>(keys: readonly [K, ...K[]]): [K, (k: K) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const first = keys[0];
  const tab = keys.find((k) => k === asked) ?? first;
  const setTab = (next: K) => {
    setParams(next === first ? {} : { tab: next }, { replace: true });
  };
  return [tab, setTab];
}

/** The tabs of a whole page, right under the header. */
export function PageTabs<K extends string>(props: { tabs: [K, string, number?][]; value: K; onChange: (k: K) => void; label: string }) {
  return <Tabs {...props} className="tabs page-tabs" />;
}
