import { z } from 'zod';
import { createMessageSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** A message waiting to be sent, as its author sees it; nobody else does. */
const scheduled = z.object({
  id: uuid,
  channelId: uuid,
  body: z.string(),
  sendAt: timestamp,
  createdAt: timestamp,
});

export const scheduledMessageContracts = {
  'scheduledMessages.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/channels/:channelId/scheduled',
    summary:
      'Write a message now and send it later: at `sendAt`, between a minute and 60 days ahead. Only you see it until then.',
    params: workspaceParams.extend({ channelId: z.string() }),
    body: createMessageSchema.extend({ sendAt: z.iso.datetime({ offset: true }) }),
    response: z.object({ scheduled }),
  }),
  'scheduledMessages.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/scheduled',
    summary: 'Your messages waiting to be sent in this workspace, soonest first.',
    params: workspaceParams,
    response: z.object({ scheduled: z.array(scheduled) }),
  }),
  'scheduledMessages.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/scheduled/:scheduledId',
    summary: 'Cancel one of your scheduled messages; it is never sent.',
    params: workspaceParams.extend({ scheduledId: z.string() }),
    response: z.object({ deleted: z.literal(true) }),
  }),
  'scheduledMessages.sendNow': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/scheduled/:scheduledId/send',
    summary: 'Send one of your scheduled messages now instead of later.',
    params: workspaceParams.extend({ scheduledId: z.string() }),
    response: z.object({ messageId: uuid }),
  }),
};
