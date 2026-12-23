/**
 * A message posted through a webhook: no real account behind it, and often someone else's
 * name and face on it. A bot's answer to a command also carries a webhook id, its own
 * application's, and stays a message from that bot.
 */
export function isWebhookPost(webhookId: string | null | undefined, applicationId: string | null | undefined): boolean {
  return Boolean(webhookId) && webhookId !== applicationId;
}
