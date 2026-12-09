/**
 * What went wrong on the way back from Discord, from the `error` code Better Auth adds to
 * the error page. Only our own refusal says the person isn't on the server.
 */
export function loginError(code: string | null): string {
  if (code === "unable_to_create_user" || code === "unable_to_create_session") return "Connexion refusée. Seuls les membres du Royaume peuvent entrer.";
  if (code === "access_denied") return "Connexion annulée sur Discord.";
  if (code?.startsWith("state_") || code === "no_code") return "La connexion a expiré. Recommence.";
  return "Discord ne m'a pas répondu. Réessaie dans un moment.";
}
