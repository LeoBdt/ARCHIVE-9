import { Component, type ReactNode } from "react";
import { useLocation } from "react-router";

/** What a page shows when it can't load or breaks while drawing. */
export function Failed({ what }: { what: string }) {
  return (
    <main className="page">
      <h1>{what}</h1>
      <p style={{ color: "var(--faint)" }}>
        La page n'a pas pu se charger. Recharge dans un moment.
      </p>
      <button
        type="button"
        className="btn"
        onClick={() => {
          window.location.reload();
        }}
      >
        Recharger
      </button>
    </main>
  );
}

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.error(error);
  }
  override render() {
    return this.state.failed ? <Failed what="Oups" /> : this.props.children;
  }
}

/** A page that throws while drawing shows an error, not a blank screen; changing page clears it. */
export function PageError({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Catch key={pathname}>{children}</Catch>;
}
