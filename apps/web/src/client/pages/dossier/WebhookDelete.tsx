import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { postJson, type Dossier } from "../../api.ts";
import { isWorking, Process, useRequest } from "../../components/Process.tsx";
import { formatCount } from "../../format.ts";

/** Owner only, webhook dossiers only: the bot asks Discord again before it erases anything. */
export function WebhookDelete({ id, erase }: { id: string; erase: NonNullable<Dossier["erase"]> }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const { data: request } = useRequest(requestId);
  const send = useMutation({
    mutationFn: () => postJson<{ requestId: string }>(`/api/dossiers/${id}/supprimer`, {}),
    onSuccess: (result) => {
      setRequestId(result.requestId);
    },
  });
  const done = request?.status === "done";
  useEffect(() => {
    if (!done) return;
    void client.invalidateQueries({ queryKey: ["dossiers"] });
    const t = setTimeout(() => void navigate("/dossiers"), 1500);
    return () => {
      clearTimeout(t);
    };
  }, [done, client, navigate]);

  if (requestId) return <Process request={request} />;
  if (!asking) {
    return (
      <p>
        <button type="button" className="h-ink-button h-ghost" onClick={() => { setAsking(true); }}>
          Supprimer ce dossier
        </button>
      </p>
    );
  }
  const working = send.isPending || isWorking(request, requestId);
  return (
    <div className="h-pform">
      <p>
        C'est un webhook, pas un compte. Ça efface {formatCount(erase.messages)} messages et {formatCount(erase.facts)} fragments
        {erase.elsewhere > 0 ? `, dont ${formatCount(erase.elsewhere)} écrits dans d'autres dossiers` : ""}, et le dossier lui-même.
      </p>
      {send.error && <p className="h-srcnote">{send.error.message === "too_many" ? "Beaucoup de demandes aujourd'hui : réessaie demain." : send.error.message}</p>}
      <div className="h-pfoot">
        <button type="button" className="h-ink-button h-ghost" disabled={working} onClick={() => { send.mutate(); }}>
          Supprimer pour de bon
        </button>
        <button type="button" className="h-ink-button" disabled={working} onClick={() => { setAsking(false); }}>
          Annuler
        </button>
      </div>
    </div>
  );
}
