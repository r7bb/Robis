import type { FastifyBaseLogger } from 'fastify';

/**
 * The answer to a Slack message shortcut (X3). Slack takes no words in the
 * reply to a shortcut, only a quick 200, so the answer is posted to the
 * address Slack sent with it (`response_url`), seen by the person who used
 * the shortcut alone. Only Slack's own answer address is ever posted to:
 * https on the default port at hooks.slack.com, with no name, password,
 * query or fragment. No redirect is followed, five seconds at most, and
 * the address is never logged: it lets its holder post in the channel.
 */

const TIMEOUT_MS = 5_000;

/** Whether an address is Slack's own answer address for an interaction. */
export function isSlackResponseUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '') return false;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
  return (
    parsed.hostname === 'hooks.slack.com' &&
    /^\/(app-actions|actions)\/[A-Za-z0-9]+\/\d+\/[A-Za-z0-9]+$/.test(parsed.pathname)
  );
}

/**
 * Post an answer seen only by the person who asked. Never throws: the
 * decision is recorded either way, and a failure is logged without the
 * address.
 */
export async function postSlackReply(
  log: FastifyBaseLogger,
  url: string,
  text: string,
): Promise<void> {
  if (!isSlackResponseUrl(url)) {
    log.warn('slack answer not sent: not Slack’s answer address');
    return;
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'content-type': 'application/json', 'user-agent': 'Robis-Chat/1' },
      body: JSON.stringify({ response_type: 'ephemeral', replace_original: false, text }),
    });
    await response.body?.cancel();
    if (!response.ok) log.warn({ status: response.status }, 'slack answer refused');
  } catch {
    log.warn('slack answer not sent: could not reach Slack');
  }
}
