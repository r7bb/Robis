import { decisionChatSources, decisions, recordAudit } from '@robis/database';
import { ADMISSION_REFUSALS, can, decisionKey } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { decisionIn } from '../decisions/store.ts';
import { holdDecisionLock, proposeDecision, type Writer } from '../decisions/write.ts';
import { ApiError } from '../errors.ts';
import { settledInRefusal } from '../plugins/authz.ts';
import { strike } from '../plugins/rate-limit.ts';
import type { Asker, Deps, Reply } from './answer.ts';
import type { ChatMessage } from './commands.ts';
import { decisionWordsOf } from './decision-words.ts';
import { boardFor, linkedMember, sentence } from './member.ts';

/**
 * Record a Slack or Discord message as a proposed decision (X3), from the
 * message action "Record as decision in Robis". Asked exactly what filing
 * an issue from there asks: a person linked to a member, settled in, whose
 * role may propose decisions, only so many a minute. The decision is about
 * the board the admin chose when that board is open and theirs to read, and
 * about the workspace otherwise. It is proposed through the same path as in
 * Robis, as the member, so the trail names them; then where it came from
 * is kept beside it: the app and the ids there, and the link back. Never a
 * direct message, and one decision per message: recording the same one
 * again answers with the decision already made.
 */

/** Decisions one person may record from chat in a minute. */
const DECISIONS_PER_MINUTE = 10;

const DIRECT_REFUSAL =
  'Robis never records a decision from a direct message. Choose a message in a channel of your team.';

const decisionLink = (deps: Deps, workspaceId: string, id: string) =>
  `${deps.webOrigin}/workspaces/${workspaceId}/decisions/${id}`;

/** What the member asked for is already a decision: its key and link, if they may read it. */
async function alreadyRecorded(deps: Deps, asker: Asker, id: string, memberId: string) {
  try {
    const row = await decisionIn(deps.db, asker.workspaceId, id, memberId);
    return {
      text: `That message is already recorded as ${decisionKey(row.number)}: ${row.title}`,
      link: decisionLink(deps, asker.workspaceId, id),
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { text: 'That message is already recorded as a decision.' };
  }
}

export async function recordFromChat(
  deps: Deps,
  asker: Asker,
  message: ChatMessage,
): Promise<Reply> {
  if (message.direct) return { text: DIRECT_REFUSAL };
  const words = decisionWordsOf(message.words);
  if (!words) {
    return { text: 'That message has no words to record. Choose one with text in it.' };
  }
  const member = await linkedMember(deps.db, asker);
  if (!member) {
    return {
      text: 'Link your account to Robis first: type /robis link, then open the link it gives you.',
    };
  }
  // The same gate as every workspace route: the action acts as the member.
  const unsettled = await settledInRefusal(deps.db, member, asker.workspaceId);
  if (unsettled) {
    return { text: `Open Robis first. ${sentence(ADMISSION_REFUSALS[unsettled])}` };
  }
  if (!can(member.role, 'decision:propose')) {
    return {
      text: 'Your role in this Robis workspace cannot propose decisions. Ask an admin if you need to.',
    };
  }
  const board = await boardFor(deps.db, asker, member.userId);
  if ((await strike(deps.rateStore, 'chat-decide', member.userId, 60_000)) > DECISIONS_PER_MINUTE) {
    return { text: 'That is a lot of decisions in a minute. Wait a moment and try again.' };
  }
  const writer: Writer = {
    actor: { id: member.userId, kind: member.kind, requestId: deps.requestId },
    reader: { id: member.userId, role: member.role },
    agent: member.kind === 'agent',
  };
  const place = {
    workspaceId: asker.workspaceId,
    provider: asker.provider,
    teamId: asker.teamId,
    channelId: message.channelId,
    messageId: message.messageId,
  };
  const outcome = await deps.db.transaction(async (tx) => {
    // Held before looking, so two clicks at once make one decision.
    await holdDecisionLock(tx, asker.workspaceId);
    const [already] = await tx
      .select({ id: decisionChatSources.decisionId })
      .from(decisionChatSources)
      .where(
        and(
          eq(decisionChatSources.workspaceId, place.workspaceId),
          eq(decisionChatSources.provider, place.provider),
          eq(decisionChatSources.teamId, place.teamId),
          eq(decisionChatSources.channelId, place.channelId),
          eq(decisionChatSources.messageId, place.messageId),
        ),
      );
    if (already) return { made: false, id: already.id };
    const id = await proposeDecision(tx, asker.workspaceId, writer, {
      ...words,
      projectId: board && !board.archived ? board.id : null,
    });
    await tx.insert(decisionChatSources).values({ ...place, decisionId: id, link: message.link });
    const [row] = await tx
      .select({ number: decisions.number })
      .from(decisions)
      .where(and(eq(decisions.id, id), eq(decisions.workspaceId, asker.workspaceId)));
    await recordAudit(tx, writer.actor, {
      workspaceId: asker.workspaceId,
      entityType: 'decision',
      entityId: id,
      eventType: 'decision.source_added',
      // Which app, never the ids there or the words.
      payload: {
        number: row!.number,
        key: decisionKey(row!.number),
        kind: `${asker.provider}_message`,
      },
    });
    return { made: true, id, number: row!.number };
  });
  if (!outcome.made) return alreadyRecorded(deps, asker, outcome.id, member.userId);
  return {
    text: `Recorded ${decisionKey(outcome.number!)} as a proposed decision: ${words.title}`,
    link: decisionLink(deps, asker.workspaceId, outcome.id),
  };
}
