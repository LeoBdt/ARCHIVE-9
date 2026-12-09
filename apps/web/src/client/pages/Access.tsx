import { useSearchParams } from "react-router";
import { signIn } from "../api.ts";
import { Sprite } from "../components/Sprite.tsx";
import { loginError } from "../loginError.ts";

export function Access({ refused = false }: { refused?: boolean }) {
  const [params] = useSearchParams();
  const failed = params.has("erreur");
  return (
    <main className="access">
      <span className="hub-brand">ARCHIVE-9</span>
      <div className="access-box px">
        <Sprite />
        <div className="label">Accès au noyau</div>
        <h1>Identifie-toi.</h1>
        {refused ? (
          <p className="error">Tu ne fais pas partie du Royaume. Mes archives restent fermées.</p>
        ) : failed ? (
          <p className="error">{loginError(params.get("error"))}</p>
        ) : (
          <p>Connecte-toi avec Discord. Je vérifie que tu fais partie du Royaume, rien de plus.</p>
        )}
        {!refused && (
          <button
            type="button"
            className="button"
            onClick={() => {
              void signIn();
            }}
          >
            Se connecter avec Discord
          </button>
        )}
      </div>
    </main>
  );
}
