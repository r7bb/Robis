import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { automationRules, type Database, type Executor } from '@robis/database';
import { chooseBranch, isUuid, type RuleSubject } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { Rule, RunContext } from './actions.ts';
import { planOf } from './evaluate.ts';
import { type RunResult, runOnce } from './run.ts';

/**
 * Incoming webhooks for automation rules: each such rule has a secret
 * address, `/hooks/automations/<rule>/<token>`. The token is 32 random
 * bytes, shown once when made and kept only as its SHA-256, compared in
 * constant time. A wrong rule, a wrong token, a rule turned off and an
 * address turned off all look the same from outside: not found.
 */

/** A new token, and what is kept of it. */
export function newHookToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashOf(token) };
}

function hashOf(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Whether `token` is the one whose hash is kept, in constant time. */
export function tokenMatches(token: string, keptHash: string | null): boolean {
  if (!keptHash || !/^[0-9a-f]{64}$/.test(keptHash)) return false;
  const given = createHash('sha256').update(token, 'utf8').digest();
  return timingSafeEqual(given, Buffer.from(keptHash, 'hex'));
}

/** The rule this address belongs to, if the token is right and the rule is on; else null. */
export async function hookRule(db: Database, ruleId: string, token: string): Promise<Rule | null> {
  if (!isUuid(ruleId) || token.length > 100) return null;
  const [rule] = await db.select().from(automationRules).where(eq(automationRules.id, ruleId));
  // Compared even for a rule that is not there, so the answer takes as long.
  const matches = tokenMatches(token, rule?.hookTokenHash ?? '0'.repeat(64));
  if (!rule || !matches || !rule.enabled || rule.trigger !== 'webhook.received') return null;
  return rule;
}

/** A payload as a condition sees it: only through payload fields. */
export const payloadSubject = (payload: unknown): RuleSubject => ({
  title: '',
  status: '',
  priority: '',
  assigneeId: null,
  labels: [],
  payload,
});

/** A sender's own key for a delivery, so a retry is run once; else one of ours. */
export function deliveryKey(header: string | string[] | undefined): string {
  const given = typeof header === 'string' ? header.trim() : '';
  return /^[\w.:-]{1,100}$/.test(given) ? `webhook:${given}` : `webhook:${randomUUID()}`;
}

/** Run the rule on one delivery: its own actions, or the first branch that matches. */
export async function runHook(
  db: Database,
  rule: Rule,
  payload: unknown,
  runKey: string,
): Promise<RunResult> {
  const ctx: RunContext = {
    rule,
    depth: 0,
    eventId: null,
    runKey,
    trigger: 'webhook.received',
    issue: null,
    payload,
    retryable: true,
  };
  const chosen = chooseBranch(planOf(rule), payloadSubject(payload), null);
  return runOnce(
    db,
    ctx,
    chosen
      ? { outcome: 'applied', branch: chosen.branch, actions: chosen.actions }
      : { outcome: 'unmatched', note: null },
  );
}

/** Make a rule's address anew (the old one stops working), or turn it off; returns the token. */
export async function setHookToken(
  db: Executor,
  rule: { id: string; workspaceId: string },
  on: boolean,
): Promise<string | null> {
  const made = on ? newHookToken() : null;
  await db
    .update(automationRules)
    .set({ hookTokenHash: made?.hash ?? null, updatedAt: new Date() })
    .where(and(eq(automationRules.id, rule.id), eq(automationRules.workspaceId, rule.workspaceId)));
  return made?.token ?? null;
}
