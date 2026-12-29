import "./style.css";

/** Asks the site for what lets us into the game's server. */
async function askTicket(): Promise<string> {
  const response = await fetch("/api/jeu/ticket", { method: "POST" });
  if (!response.ok) throw new Error(`ticket: ${response.status}`);
  return ((await response.json()) as { ticket: string }).ticket;
}

const status = document.querySelector("#status");
const say = (text: string) => {
  if (status) status.textContent = text;
};

askTicket().then(
  () => {
    say("Accès vérifié. Le monde arrive ici.");
  },
  () => {
    say("Accès refusé. Recharge la page.");
  },
);
