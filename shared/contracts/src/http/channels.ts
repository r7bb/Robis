import { z } from 'zod';
import { BROADCAST_ROOMS_MAX, MESSAGE_REACTIONS, SAVED_MESSAGES_MAX } from '../limits.ts';
import {
  broadcastMessageSchema,
  createChannelSchema,
  createMessageSchema,
  listMessagesQuerySchema,
  updateChannelSchema,
  uuid,
} from '../schemas.ts';
import { askWire } from './asks.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { roomPollWire } from './room-polls.ts';

/** Ids stay plain strings: one that is not a channel is a 404, not a 400. */
const channelParams = workspaceParams.extend({ channelId: z.string() });

const channel = z.object({
  id: uuid,
  name: z.string(),
  topic: z.string().nullable(),
  createdAt: timestamp,
});

export const messageReactionSummary = z.object({
  reaction: z.enum(MESSAGE_REACTIONS),
  count: z.number().int().positive(),
  mine: z.boolean(),
});

/** A message as the API shows it; never its search vector. */
/** A picture posted to a room (B2); `url` is the members-only route that serves it. */
export const messageImage = z.object({
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
});

/** The message a reply answers, as quoted above it: who said it and the start of it. */
export const replyQuote = z.object({
  id: uuid,
  authorName: z.string(),
  /**
   * Its words to the first line, at most REPLY_EXCERPT_MAX characters as a
   * reader counts them (an emoji is one, however many code units), with "…"
   * when there is more; empty for a picture. Written by the server, so not
   * bounded here: a length check in code units would refuse a line of emoji.
   */
  excerpt: z.string(),
  /** Whether it is a picture, so an empty excerpt can say so. */
  picture: z.boolean(),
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
  /** The message this one answers, quoted above it; null when it answers none (or it was deleted). */
  replyTo: replyQuote.nullable().default(null),
  /** Asked of someone (asks from chat): who, by when, and whether it still waits; null when never asked. */
  ask: askWire.nullable().default(null),
  /** Its poll, when the message asks one: the question is its words. Null for any other message. */
  poll: roomPollWire.nullable().default(null),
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
    summary:
      'Post a message to a channel, optionally as a reply to one of its messages, which is quoted above it.',
    params: channelParams,
    body: createMessageSchema.extend({ replyToId: uuid.optional() }),
    status: 201,
    response: z.object({ message }),
  }),
  'messages.broadcast': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/messages/broadcast',
    summary: `Post the same words to several rooms at once, at most ${BROADCAST_ROOMS_MAX}, each as a message of its own: all of them land, or none does. Words only; a room outside the workspace refuses the lot.`,
    params: workspaceParams,
    body: broadcastMessageSchema,
    status: 201,
    response: z.object({ messages: z.array(message) }),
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
  'channels.insights': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/channels/:channelId/insights',
    summary:
      'How a room has been going: messages each of the last 14 days (UTC, oldest first), and over the last 30 days its most-reacted messages and who wrote most. Anyone who may read the room.',
    params: channelParams,
    response: z.object({
      days: z.array(z.object({ day: z.string(), count: z.number().int().nonnegative() })),
      top: z.array(
        z.object({
          messageId: uuid,
          authorName: z.string(),
          /** The message's opening words, for the list. */
          excerpt: z.string(),
          reactions: z.number().int().positive(),
          createdAt: timestamp,
        }),
      ),
      people: z.array(
        z.object({ userId: uuid, name: z.string(), messages: z.number().int().positive() }),
      ),
    }),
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
