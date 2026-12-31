import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";
import "./styles.css";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { StrictMode, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, MemoryRouter, Navigate, Route, Routes, useParams } from "react-router";
import { getJson, HttpError, type Viewer } from "./api.ts";
import { PageError } from "./components/PageError.tsx";
import { Shell } from "./components/Shell.tsx";
import { startLive } from "./live.ts";
import { onOpenDirect } from "./openDirect.ts";
import { Access } from "./pages/Access.tsx";
import { Dossier } from "./pages/Dossier.tsx";
import { Dossiers } from "./pages/Dossiers.tsx";
import { Home } from "./pages/Home.tsx";
import { DirectStub, Hub } from "./pages/Hub.tsx";
import { Journal } from "./pages/Journal.tsx";
import { Mind } from "./pages/Mind.tsx";
import { Relations } from "./pages/Relations.tsx";
import { Royaume } from "./pages/Royaume.tsx";
import { Search } from "./pages/Search.tsx";
import { Admin } from "./pages/Settings.tsx";
import { Skills } from "./pages/Skills.tsx";
import { Soon } from "./pages/Soon.tsx";
import { System } from "./pages/System.tsx";
import { Team } from "./pages/Team.tsx";
import { Ways, WaysSettings } from "./pages/Ways.tsx";
import { Waiting } from "./pages/Waiting.tsx";

/** The mock build runs on fake data, with the routes kept in memory. */
const MOCK = import.meta.env.MODE === "mock";

const queries = new QueryClient({ defaultOptions: { queries: { retry: (count, error) => !(error instanceof HttpError) && count < 2 } } });

/** Dossiers used to live under /archives: old links still land on them. */
function OldDossierLink() {
  const { id = "" } = useParams();
  return <Navigate to={`/dossiers/${id}`} replace />;
}

function Site() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => getJson<Viewer>("/api/me") });
  if (me.isPending) return null;
  if (me.error instanceof HttpError && me.error.status === 403) return <Access refused />;
  if (!me.data) return <Navigate to="/acces" replace />;
  return <SignedIn viewer={me.data} />;
}

function SignedIn({ viewer }: { viewer: Viewer }) {
  useEffect(() => startLive(queries), []);
  // Their addresses come with the viewer: for anyone else they are unknown ones.
  const { door, ways = [] } = viewer.game ?? {};
  const settings = ways.find((way) => way.inside);
  return (
    <>
      <Routes>
        <Route path="/" element={<Hub viewer={viewer} />} />
        {door?.inside && <Route path={door.href} element={<Ways viewer={viewer} door={door} ways={ways} />} />}
        {/* The site serves le direct itself, as its own page; only the mock stops here. */}
        {MOCK && <Route path="/direct" element={<DirectStub />} />}
        <Route
          path="*"
          element={
          <Shell viewer={viewer}>
            <PageError>
            <Routes>
              <Route path="/accueil" element={<Home viewer={viewer} />} />
              <Route path="/dossiers" element={<Dossiers />} />
              <Route path="/dossiers/serveur" element={<Navigate to="/royaume" replace />} />
              <Route path="/dossiers/:id" element={<Dossier />} />
              <Route path="/royaume" element={<Royaume />} />
              <Route path="/relations" element={<Relations />} />
              <Route path="/archives" element={<Search />} />
              <Route path="/archives/:id" element={<OldDossierLink />} />
              <Route path="/caboche" element={<Mind viewer={viewer} />} />
              <Route path="/esprit" element={<Navigate to="/caboche" replace />} />
              <Route path="/skills" element={<Skills viewer={viewer} />} />
              <Route path="/journal" element={<Journal />} />
              <Route path="/journal/appris" element={<Navigate to="/journal?g=fragment" replace />} />
              <Route path="/journal/actions" element={<Navigate to="/journal?g=reply" replace />} />
              <Route path="/attente" element={<Waiting />} />
              <Route path="/equipe" element={<Team />} />
              <Route path="/systeme" element={<System tab="costs" viewer={viewer} />} />
              <Route path="/systeme/tri" element={<Navigate to="/journal?g=triage" replace />} />
              <Route path="/systeme/erreurs" element={<Navigate to="/journal?g=error" replace />} />
              <Route path="/systeme/versions" element={<System tab="versions" />} />
              <Route path="/admin" element={<Admin viewer={viewer} section="reglages" />} />
              <Route path="/admin/acces" element={<Admin viewer={viewer} section="acces" />} />
              <Route path="/admin/carnet" element={<Admin viewer={viewer} section="carnet" />} />
              <Route path="/admin/rangement" element={<Admin viewer={viewer} section="rangement" />} />
              <Route path="/admin/tiroirs" element={<Admin viewer={viewer} section="tiroirs" />} />
              <Route path="/admin/stockage" element={<Admin viewer={viewer} section="stockage" />} />
              <Route path="/admin/direct" element={<Admin viewer={viewer} section="direct" />} />
              {settings && <Route path={settings.href} element={<WaysSettings viewer={viewer} title={settings.name} back={door} />} />}
              <Route path="/memoire" element={<Navigate to="/caboche" replace />} />
              <Route path="/coulisses" element={<Navigate to="/systeme" replace />} />
              <Route path="/reglages" element={<Navigate to="/admin" replace />} />
              <Route path="/technique" element={<Navigate to="/admin/carnet" replace />} />
              <Route path="*" element={<Soon />} />
            </Routes>
            </PageError>
          </Shell>
          }
        />
      </Routes>
    </>
  );
}

/** In the mock, ?page=/journal opens straight on a page. */
function MockRouter({ children }: { children: ReactNode }) {
  const start = new URLSearchParams(window.location.search).get("page") ?? "/";
  return <MemoryRouter initialEntries={[start]}>{children}</MemoryRouter>;
}

const Router = MOCK ? MockRouter : BrowserRouter;

const root = document.getElementById("root");
if (root) {
  const app = createRoot(root);
  onOpenDirect(() => {
    app.unmount();
  });
  app.render(
    <StrictMode>
      <QueryClientProvider client={queries}>
        <Router>
          <Routes>
            <Route path="/acces" element={<Access />} />
            <Route path="*" element={<Site />} />
          </Routes>
        </Router>
      </QueryClientProvider>
    </StrictMode>,
  );
}
