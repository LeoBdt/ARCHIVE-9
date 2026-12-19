import { useQuery } from "@tanstack/react-query";
import { getJson, type MessageContext } from "../../api.ts";
import { Avatar } from "../../components/Avatar.tsx";
import { clock, TIME_ZONE } from "../../format.ts";
import { dm } from "./util.tsx";

/** The archived message, read here first; Discord second. */
export function MessageBlock({ messageId, link }: { messageId: string; link?: string | null }) {
  const { data, isPending } = useQuery({ queryKey: ["message", messageId], queryFn: () => getJson<MessageContext>(`/api/messages/${messageId}`) });
  const target = data?.messages?.find((m) => m.isTarget);
  const discord = data?.link ?? link ?? null;
  return (
    <>
      {isPending && <p className="h-srcnote">Je cherche dans mes archives…</p>}
      {data && !data.found && <p className="h-srcnote">Ce message n'est plus dans mes archives.</p>}
      {data?.found && data.hidden && <p className="h-srcnote">{data.isDm ? "Message privé : seul son auteur le voit ici." : "Salon privé : son contenu reste sur Discord."}</p>}
      {target && !data?.hidden && (
        <div className="h-msg">
          <span>
            <Avatar id={target.id} name={target.author} hash={null} size={28} />
          </span>
          <div>
            <div className="h-mh">
              <b>{target.author}</b>
              <span>
                {data?.isDm ? "message privé" : `#${data?.channelName ?? "salon"}`} · {dm(target.at)} {clock(target.at, TIME_ZONE)}
              </span>
            </div>
            <p>{target.content || "(sans texte)"}</p>
          </div>
        </div>
      )}
      {discord && (
        <a className="h-dlink" href={discord} target="_blank" rel="noreferrer noopener">
          Voir sur Discord ↗
        </a>
      )}
    </>
  );
}
