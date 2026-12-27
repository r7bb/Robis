import { createHmac } from 'node:crypto';
import type { HuddleIceServer } from '@robis/shared';

/**
 * How browsers in a huddle find a way to each other.
 *
 * By default, public STUN servers only: they tell a browser its own public
 * address, and see that address, but carry no sound. Two people on strict
 * networks (some offices, schools, mobile carriers) may then not connect at
 * all. An operator can add a relay (TURN) server of their own:
 *
 *   HUDDLE_STUN_URLS        comma-separated stun: or stuns: addresses, in place
 *                           of the defaults; `none` for no STUN at all
 *   HUDDLE_TURN_URLS        comma-separated turn: or turns: addresses (off unless set)
 *   HUDDLE_TURN_SECRET      a shared secret, as coturn's `static-auth-secret`:
 *                           each person gets a name and password that lapse
 *   HUDDLE_TURN_USERNAME    or, without a secret, a fixed name and password
 *   HUDDLE_TURN_CREDENTIAL
 *
 * Anything malformed stops the gateway at start-up rather than leaving
 * huddles quietly unable to connect.
 */

export const DEFAULT_STUN_URLS: readonly string[] = [
  'stun:stun.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
];

/** How long relay credentials made from the shared secret last. */
export const TURN_CREDENTIAL_SECONDS = 6 * 60 * 60;

type TurnAuth =
  | { kind: 'secret'; secret: string }
  | { kind: 'fixed'; username: string; credential: string };

export type HuddleIceConfig = {
  stun: readonly string[];
  turn: { urls: readonly string[]; auth: TurnAuth } | null;
};

const STUN_URL = /^stuns?:[^\s,]+$/;
const TURN_URL = /^turns?:[^\s,]+$/;

function listOf(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function checked(urls: string[], pattern: RegExp, name: string): string[] {
  const bad = urls.find((url) => !pattern.test(url));
  if (bad !== undefined) throw new Error(`${name}: "${bad}" is not a valid address`);
  return urls;
}

function turnAuthFrom(env: Record<string, string | undefined>): TurnAuth {
  const secret = env.HUDDLE_TURN_SECRET?.trim();
  if (secret) return { kind: 'secret', secret };
  const username = env.HUDDLE_TURN_USERNAME?.trim();
  const credential = env.HUDDLE_TURN_CREDENTIAL?.trim();
  if (username && credential) return { kind: 'fixed', username, credential };
  throw new Error(
    'HUDDLE_TURN_URLS is set without HUDDLE_TURN_SECRET, or HUDDLE_TURN_USERNAME and HUDDLE_TURN_CREDENTIAL',
  );
}

/** The huddle network settings from the environment; throws on anything malformed. */
export function huddleIceFrom(env: Record<string, string | undefined>): HuddleIceConfig {
  const stunSetting = env.HUDDLE_STUN_URLS?.trim();
  const stun =
    stunSetting === undefined || stunSetting === ''
      ? DEFAULT_STUN_URLS
      : stunSetting.toLowerCase() === 'none'
        ? []
        : checked(listOf(stunSetting), STUN_URL, 'HUDDLE_STUN_URLS');
  const turnUrls = checked(listOf(env.HUDDLE_TURN_URLS), TURN_URL, 'HUDDLE_TURN_URLS');
  if (turnUrls.length === 0) return { stun, turn: null };
  return { stun, turn: { urls: turnUrls, auth: turnAuthFrom(env) } };
}

/**
 * The servers one browser is given on joining. With a shared secret, the
 * relay name is an expiry time and the password an HMAC of it (the "TURN
 * REST API" coturn understands): nothing about the person is in either.
 */
export function iceServersFor(config: HuddleIceConfig, nowMs: number): HuddleIceServer[] {
  const servers: HuddleIceServer[] = config.stun.length > 0 ? [{ urls: [...config.stun] }] : [];
  if (!config.turn) return servers;
  const { urls, auth } = config.turn;
  if (auth.kind === 'fixed') {
    return [...servers, { urls: [...urls], username: auth.username, credential: auth.credential }];
  }
  const username = `${Math.floor(nowMs / 1000) + TURN_CREDENTIAL_SECONDS}:huddle`;
  const credential = createHmac('sha1', auth.secret).update(username).digest('base64');
  return [...servers, { urls: [...urls], username, credential }];
}
