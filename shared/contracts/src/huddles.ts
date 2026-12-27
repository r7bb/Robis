import { z } from 'zod';

/**
 * Voice huddles: a quick call in a chat room or a direct conversation.
 *
 * The sound goes straight between the browsers in it (a WebRTC mesh); the
 * gateway only passes the handshake between them, and keeps in memory who
 * is in which huddle, nothing else. Nothing is recorded or stored. These are
 * the shapes on the wire, checked on both sides of it.
 */

/** Everyone in a mesh sends to everyone else, so it stays small. */
export const HUDDLE_MAX_PEOPLE = 6;
/** A session description's text: an audio offer is a few kilobytes, a screen adds some more. */
export const HUDDLE_SDP_MAX_CHARS = 12_000;
/** One network candidate line, which is a couple of hundred characters. */
export const HUDDLE_CANDIDATE_MAX_CHARS = 1_000;

export const HUDDLE_PLACE_KINDS = ['room', 'direct'] as const;
export type HuddlePlaceKind = (typeof HUDDLE_PLACE_KINDS)[number];

/** Where a huddle is: a chat room (a channel) or a direct conversation. */
export type HuddlePlace = { kind: HuddlePlaceKind; id: string };

/** One place as a single string, within a workspace. */
export function huddleKey(workspaceId: string, place: HuddlePlace): string {
  return `${workspaceId}:${place.kind}:${place.id.toLowerCase()}`;
}

export function samePlace(a: HuddlePlace, b: HuddlePlace): boolean {
  return a.kind === b.kind && a.id.toLowerCase() === b.id.toLowerCase();
}

const placeSchema = z
  .object({ kind: z.enum(HUDDLE_PLACE_KINDS), id: z.uuid() })
  .strict()
  .transform((place) => ({ kind: place.kind, id: place.id.toLowerCase() }));

const descriptionSchema = z
  .object({
    type: z.enum(['offer', 'answer']),
    sdp: z.string().min(1).max(HUDDLE_SDP_MAX_CHARS),
  })
  .strict();

const candidateSchema = z
  .object({
    candidate: z.string().max(HUDDLE_CANDIDATE_MAX_CHARS),
    sdpMid: z.string().max(64).nullable(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable(),
    usernameFragment: z.string().max(256).nullable().optional(),
  })
  .strict();

/** What one browser tells another to connect: a session description or a network candidate. */
export const huddleSignalSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('description'), description: descriptionSchema }).strict(),
  z.object({ kind: z.literal('candidate'), candidate: candidateSchema }).strict(),
]);
export type HuddleSignal = z.infer<typeof huddleSignalSchema>;

const peerId = z.uuid();

const huddleClientSchema = z.discriminatedUnion('type', [
  /** Join (or start) the huddle in a place; you leave any other first. */
  z.object({ type: z.literal('huddle.join'), place: placeSchema }).strict(),
  z.object({ type: z.literal('huddle.leave') }).strict(),
  /** Who is in a place's huddle now, without joining it. */
  z.object({ type: z.literal('huddle.look'), place: placeSchema }).strict(),
  /** Muted or not, and sharing a screen or not, for the others to see. */
  z
    .object({
      type: z.literal('huddle.update'),
      muted: z.boolean().optional(),
      sharing: z.boolean().optional(),
    })
    .strict(),
  /** A handshake message for one other person in the same huddle. */
  z.object({ type: z.literal('huddle.signal'), to: peerId, signal: huddleSignalSchema }).strict(),
]);

export type HuddleClientMessage =
  | { type: 'huddle.join'; place: HuddlePlace }
  | { type: 'huddle.leave' }
  | { type: 'huddle.look'; place: HuddlePlace }
  | { type: 'huddle.update'; muted?: boolean; sharing?: boolean }
  | { type: 'huddle.signal'; to: string; signal: HuddleSignal };

export const HUDDLE_CLIENT_TYPES: readonly HuddleClientMessage['type'][] = [
  'huddle.join',
  'huddle.leave',
  'huddle.look',
  'huddle.update',
  'huddle.signal',
];

/** A huddle message off the wire, checked, or null for anything else. */
export function parseHuddleMessage(raw: unknown): HuddleClientMessage | null {
  const parsed = huddleClientSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** A handshake message passed between gateways, checked again on arrival. */
export function parseHuddleSignal(raw: unknown): HuddleSignal | null {
  const parsed = huddleSignalSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** One person in a huddle, as the others see them. `peerId` is their connection's. */
export type HuddlePerson = {
  peerId: string;
  userId: string;
  name: string;
  muted: boolean;
  sharing: boolean;
};

/** A relay server's address and the words to use it, as a browser's RTCIceServer. */
export type HuddleIceServer = { urls: string[]; username?: string; credential?: string };

/** Why the gateway would not let you in, or would not do what you asked. */
export type HuddleRefusal = 'full' | 'not_allowed' | 'sharing_taken' | 'not_in' | 'too_fast';

/** Why you are no longer in a huddle when you did not leave it yourself. */
export type HuddleEnd = 'elsewhere' | 'removed';

export type HuddleServerMessage =
  /** Who is in a place's huddle; an empty list once nobody is. */
  | {
      type: 'huddle.state';
      workspaceId: string;
      place: HuddlePlace;
      people: HuddlePerson[];
    }
  /** You are in: who else is, your own peer id, and how to reach them. */
  | {
      type: 'huddle.joined';
      workspaceId: string;
      place: HuddlePlace;
      you: string;
      people: HuddlePerson[];
      iceServers: HuddleIceServer[];
    }
  | { type: 'huddle.ended'; workspaceId: string; place: HuddlePlace; reason: HuddleEnd }
  | { type: 'huddle.refused'; workspaceId: string; reason: HuddleRefusal }
  | { type: 'huddle.signal'; workspaceId: string; from: string; signal: HuddleSignal };
