/**
 * A message posted through a webhook: no real account behind it, and often someone else's
 * name and face on it. A bot's answer to a command also carries a webhook id, its own
 * application's, and stays a message from that bot.
 */
export function isWebhookPost(webhookId: string | null | undefined, applicationId: string | null | undefined): boolean {
  return Boolean(webhookId) && webhookId !== applicationId;
}

/** Discord's code for « Unknown User »: no account has this ID. */
const UNKNOWN_USER = 10013;

/**
 * Asks Discord whether an ID is an account. A webhook is not one, so it answers Unknown User.
 * Any other failure (network, rate limit) is « don't know », never « webhook ».
 */
export async function isWebhookId(fetchUser: (id: string) => Promise<unknown>, id: string): Promise<boolean | null> {
  try {
    await fetchUser(id);
    return false;
  } catch (err) {
    return typeof err === "object" && err !== null && "code" in err && err.code === UNKNOWN_USER ? true : null;
  }
}
