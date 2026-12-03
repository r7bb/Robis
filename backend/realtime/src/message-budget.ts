/**
 * How many messages one connection may send: a bucket that holds a short
 * burst and refills at a steady rate. An honest tab dragging a shape and
 * moving its pointer sends a few dozen a second; a client sending far
 * more is dropped message by message until it slows, so one person cannot
 * make the gateway, or everyone sharing a document with them, do unbounded
 * work. Never stored; a closed connection is forgotten.
 */

/** The burst one connection may send at once. */
const BUDGET_BURST = 200;
/** Messages a second a connection may keep sending. */
const BUDGET_PER_SECOND = 100;
/** The largest message the gateway reads; a bigger one closes the socket. */
export const MAX_MESSAGE_BYTES = 1024 * 1024;

export function messageBudget(
  options: { burst?: number; perSecond?: number; now?: () => number } = {},
) {
  const burst = options.burst ?? BUDGET_BURST;
  const perSecond = options.perSecond ?? BUDGET_PER_SECOND;
  const now = options.now ?? (() => performance.now());
  const buckets = new Map<string, { tokens: number; at: number }>();

  return {
    /** Spends one message from this connection's budget; false when it has none left. */
    take(connectionId: string): boolean {
      const at = now();
      const bucket = buckets.get(connectionId) ?? { tokens: burst, at };
      const tokens = Math.min(burst, bucket.tokens + ((at - bucket.at) / 1000) * perSecond);
      const allowed = tokens >= 1;
      buckets.set(connectionId, { tokens: allowed ? tokens - 1 : tokens, at });
      return allowed;
    },
    forget(connectionId: string) {
      buckets.delete(connectionId);
    },
  };
}
