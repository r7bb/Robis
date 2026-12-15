import { z } from 'zod';
import { ASK_STATES } from '../asks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * An ask on a chat message, as the room shows it beside the message: who
 * asked whom, by when, and whether it is still waiting.
 */
export const askWire = z.object({
  id: uuid,
  messageId: uuid,
  channelId: uuid,
  /** Null once the asker's account is gone; the ask stays, it was asked. */
  askedById: uuid.nullable(),
  askedByName: z.string().nullable(),
  askedOfId: uuid,
  askedOfName: z.string(),
  /** The day it is needed by, `2026-12-18`, or null. */
  dueOn: z.string().nullable(),
  state: z.enum(ASK_STATES),
  createdAt: timestamp,
  resolvedAt: timestamp.nullable(),
  resolvedById: uuid.nullable(),
});

/** An ask waiting on you, with where it was asked, for the home's Needs you. */
const askOfYou = askWire.extend({
  workspaceId: uuid,
  workspaceName: z.string(),
  channelName: z.string(),
  /** The message's opening words; empty for a picture. */
  excerpt: z.string(),
  /** Whether you have replied to the message since it was asked of you. */
  replied: z.boolean(),
});

const askParams = workspaceParams.extend({ askId: z.string() });

export const askContracts = {
  'asks.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/messages/:messageId/ask',
    summary:
      'Turn a chat message into an ask of one member, optionally needed by a day. They are told, and it waits in their Needs you. One open ask per message; a closed one is replaced.',
    params: workspaceParams.extend({ messageId: z.string() }),
    body: z.object({ askedOfId: uuid, dueOn: dueDateSchema.nullable().optional() }),
    status: 201,
    response: z.object({ ask: askWire }),
  }),
  'asks.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/asks/:askId',
    summary:
      'Close an ask (the one asked marks it answered; the asker resolves it) or open it again; nobody else may.',
    params: askParams,
    body: z.object({ resolved: z.boolean() }),
    response: z.object({ ask: askWire }),
  }),
  'asks.mine': contract({
    method: 'GET',
    path: '/asks/mine',
    summary:
      'The open asks of you in chat, across every workspace you may see into: what is due first, then the newest.',
    response: z.object({ asks: z.array(askOfYou) }),
  }),
} as const;
