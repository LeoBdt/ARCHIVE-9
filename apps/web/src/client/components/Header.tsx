import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { signOut, type Viewer } from "../api.ts";
import { Avatar } from "./Avatar.tsx";

const LINKS = [
  { to: "/", label: "Accueil" },
  { to: "/dossiers", label: "Dossiers" },
  { to: "/esprit", label: "Esprit" },
  { to: "/journal", label: "Journal" },
  { to: "/systeme", label: "Système" },
];

function SearchBox({ className, id }: { className: string; id: string }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.key === "/" && !typing && input.current?.offsetParent) {
        event.preventDefault();
        input.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <form
      role="search"
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        const q = input.current?.value.trim() ?? "";
        void navigate(q ? `/archives?q=${encodeURIComponent(q)}` : "/archives");
      }}
    >
      <label htmlFor={id} className="sr-only">
        Fouiller les archives
      </label>
      <input id={id} ref={input} type="search" className="search px-dim" placeholder="Fouiller les archives…  /" style={{ width: "100%" }} />
    </form>
  );
}

export function Header({ viewer }: { viewer: Viewer }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="top">
        <NavLink to="/" className="brand">
          ARCHIVE-9
        </NavLink>
        <nav aria-label="Navigation principale" className="nav">
          {LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === "/"}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <SearchBox className="search-desktop" id="search" />
        <NavLink to={`/dossiers/${viewer.id}`} className="me px-dim" title="Ton dossier">
          <Avatar id={viewer.id} name={viewer.name} hash={viewer.avatar} size={28} />
          {viewer.name}
        </NavLink>
        {viewer.isAdmin && (
          <NavLink to="/reglages" className="settings-link" title="Réglages">
            Réglages
          </NavLink>
        )}
        <button
          type="button"
          className="signout"
          onClick={() => {
            void signOut();
          }}
        >
          Sortir
        </button>
        <button
          type="button"
          className="menu-button px-dim"
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <i />
          <i />
          <i />
        </button>
      </header>
      <nav aria-label="Navigation" className="bottom-nav">
        {LINKS.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.to === "/"}>
            {link.label}
          </NavLink>
        ))}
      </nav>
      {open && (
        <nav
          aria-label="Toutes les pages"
          className="sheet"
          onClick={() => {
            setOpen(false);
          }}
        >
          <NavLink to={`/dossiers/${viewer.id}`}>Mon dossier</NavLink>
          <NavLink to="/archives">Fouiller les archives</NavLink>
          {viewer.isAdmin && <NavLink to="/reglages">Réglages</NavLink>}
          <a
            href="/acces"
            onClick={(event) => {
              event.preventDefault();
              void signOut();
            }}
          >
            Se déconnecter
          </a>
        </nav>
      )}
    </>
  );
}

export { SearchBox };
