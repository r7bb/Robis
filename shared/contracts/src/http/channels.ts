import { z } from 'zod';
import { MESSAGE_REACTIONS, SAVED_MESSAGES_MAX } from '../limits.ts';
import {
  createChannelSchema,
  createMessageSchema,
  listMessagesQuerySchema,
  updateChannelSchema,
  uuid,
} from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Ids stay plain strings: one that is not a channel is a 404, not a 400. */
const channelParams = workspaceParams.extend({ channelId: z.string() });

const channel = z.object({
  id: uuid,
  name: z.string(),
  topic: z.string().nullable(),
  createdAt: timestamp,
});

const messageReactionSummary = z.object({
  reaction: z.enum(MESSAGE_REACTIONS),
  count: z.number().int().positive(),
  mine: z.boolean(),
});

/** A message as the API shows it; never its search vector. */
/** A picture posted to a room (B2); `url` is the members-only route that serves it. */
const messageImage = z.object({
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});

const message = z.object({
  id: uuid,
  channelId: uuid,
  /** Empty for a message that is only a picture. */
  body: z.string(),
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  authorId: uuid,
  authorName: z.string(),
  image: messageImage.nullable().default(null),
  /** Each reaction on it with anyone on it: how many, and whether one is yours. */
  reactions: z.array(messageReactionSummary).default([]),
  /** When it was pinned to the room, or null for not pinned. */
  pinnedAt: timestamp.nullable().default(null),
  /** Whether you saved it to come back to; nobody else's saving shows. */
  saved: z.boolean().default(false),
});

const messageParams = workspaceParams.extend({ messageId: z.string() });

/** A message you saved, with where it was said and when you saved it. */
const savedMessage = message.extend({
  channelName: z.string(),
  savedAt: timestamp,
});

/** A pinned message as the room's list of pins shows it. */
const pin = message.extend({
  pinnedAt: timestamp,
  /** Who pinned it; null once their account is gone. */
  pinnedByName: z.string().nullable(),
});

export const channelContracts = {
  'channels.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/channels',
    summary: "A workspace's channels, by name.",
    params: workspaceParams,
    response: z.object({ channels: z.array(channel) }),
  }),
  'channels.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/channels',
    summary: 'Open a channel; its name is normalised, and must be free.',
    params: workspaceParams,
    body: createChannelSchema,
    status: 201,
    response: z.object({ channel }),
  }),
  'channels.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/channels/:channelId',
    summary: 'Rename a channel or change its topic.',
    params: channelParams,
    body: updateChannelSchema,
    response: z.object({ channel }),
  }),
  'channels.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/channels/:channelId',
    summary: 'Delete a channel and its messages.',
    params: channelParams,
    status: 204,
    response: null,
  }),
  'messages.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/channels/:channelId/messages',
    summary: "A page of a channel's messages, newest first, with a cursor for the next.",
    params: channelParams,
    query: listMessagesQuerySchema,
    response: z.object({ messages: z.array(message), nextCursor: z.string().nullable() }),
  }),
  'messages.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/channels/:channelId/messages',
    summary: 'Post a message to a channel.',
    params: channelParams,
    body: createMessageSchema,
    status: 201,
    response: z.object({ message }),
  }),
  'messages.createImage': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/channels/:channelId/images',
    summary:
      'Post a picture to a channel as its own message; re-encoded and stripped of metadata, within the workspace’s storage limit.',
    params: channelParams,
    rawBody: 'image/*',
    status: 201,
    response: z.object({ message }),
  }),
  'messages.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/messages/:messageId',
    summary:
      'Change the words of your own message; it is marked as edited. Only its author may, admins included.',
    params: workspaceParams.extend({ messageId: z.string() }),
    body: createMessageSchema,
    response: z.object({ message }),
  }),
  'messages.pin': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/messages/:messageId/pin',
    summary: 'Pin a message to its room for everyone in it; members and up may, guests may not.',
    params: messageParams,
    response: z.object({ message }),
  }),
  'messages.unpin': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/messages/:messageId/pin',
    summary: 'Take a pin off a message; members and up may, guests may not.',
    params: messageParams,
    response: z.object({ message }),
  }),
  'channels.pins': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/channels/:channelId/pins',
    summary: "A room's pinned messages, the latest pinned first.",
    params: channelParams,
    response: z.object({ pins: z.array(pin) }),
  }),
  'messages.save': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/messages/:messageId/save',
    summary: `Save a message to come back to; saving it twice is once. At most ${SAVED_MESSAGES_MAX} here. Nobody else sees it.`,
    params: messageParams,
    status: 204,
    response: null,
  }),
  'messages.unsave': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/messages/:messageId/save',
    summary: 'Take a message off your saved list.',
    params: messageParams,
    status: 204,
    response: null,
  }),
  'savedMessages.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/saved-messages',
    summary: 'The messages you saved here, the latest saved first.',
    params: workspaceParams,
    response: z.object({ saved: z.array(savedMessage) }),
  }),
  'messages.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/messages/:messageId',
    summary: "Delete your own message, or as an admin, anyone's.",
    params: workspaceParams.extend({ messageId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
