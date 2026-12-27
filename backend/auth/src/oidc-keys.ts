import { createPublicKey, type JsonWebKeyInput, type KeyObject } from 'node:crypto';
import { type IdTokenAlgorithm, keyFits } from './oidc.ts';

/**
 * A provider's published signing keys (its JWKS), and its discovery
 * document, fetched over HTTPS and kept a while. A token naming a key not
 * held yet fetches the set again, as providers rotate keys, but not more
 * than once a minute per set: a stream of made-up key ids cannot turn this
 * server into a way to flood the provider.
 */

/** Reads a URL as JSON; the API passes one with a timeout, the tests a stand-in. */
export type FetchJson = (url: string) => Promise<unknown>;

type HeldKey = { kid: string | undefined; alg: string | undefined; key: KeyObject };
type HeldSet = { keys: HeldKey[]; fetchedAt: number };

/** How long a key set is used before it is fetched again anyway. */
export const JWKS_TTL_MS = 60 * 60_000;
/** The least time between two fetches of one set for keys it did not have. */
export const JWKS_REFETCH_MS = 60_000;

/** One JWKS entry as a held key, or null when it is not a public signing key Node can read. */
function heldKeyOf(entry: unknown): HeldKey | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const jwk = entry as Record<string, unknown>;
  if (jwk.kty !== 'RSA' && jwk.kty !== 'EC') return null;
  if (jwk.use !== undefined && jwk.use !== 'sig') return null;
  // A private key published by mistake is not used, and never echoed.
  if ('d' in jwk) return null;
  try {
    const key = createPublicKey({ key: jwk as JsonWebKeyInput['key'], format: 'jwk' });
    return {
      kid: typeof jwk.kid === 'string' ? jwk.kid : undefined,
      alg: typeof jwk.alg === 'string' ? jwk.alg : undefined,
      key,
    };
  } catch {
    // Not a key Node can read: left out, not fatal to the rest.
    return null;
  }
}

/** The usable signing keys in a JWKS: public RSA or EC keys, not marked for encryption. */
export function keysOf(document: unknown): HeldKey[] {
  const list = (document as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(list)) return [];
  return list.map(heldKeyOf).filter((held): held is HeldKey => held !== null);
}

/**
 * The key a token asks for. By its `kid` when it names one; a token that
 * names none is matched only when one key in the set could have signed it,
 * so there is never a guess between several.
 */
export function pickKey(
  keys: readonly HeldKey[],
  kid: string | undefined,
  alg: IdTokenAlgorithm,
): KeyObject | null {
  const usable = keys.filter(
    (held) => (held.alg === undefined || held.alg === alg) && keyFits(held.key, alg),
  );
  if (kid !== undefined) return usable.find((held) => held.kid === kid)?.key ?? null;
  return usable.length === 1 ? usable[0]!.key : null;
}

export class JwksCache {
  private readonly sets = new Map<string, HeldSet>();
  private readonly loading = new Map<string, Promise<HeldSet>>();

  constructor(
    private readonly fetchJson: FetchJson,
    private readonly clock: () => number = Date.now,
  ) {}

  private load(uri: string): Promise<HeldSet> {
    // One fetch at a time per set, however many sign-ins are waiting on it.
    const waiting = this.loading.get(uri);
    if (waiting) return waiting;
    const loading = this.fetchJson(uri)
      .then((document) => {
        const set = { keys: keysOf(document), fetchedAt: this.clock() };
        this.sets.set(uri, set);
        return set;
      })
      .finally(() => this.loading.delete(uri));
    this.loading.set(uri, loading);
    return loading;
  }

  /** The key for a token from the set at `uri`, fetching the set when it is old or lacks the key. */
  async keyFor(
    uri: string,
    kid: string | undefined,
    alg: IdTokenAlgorithm,
  ): Promise<KeyObject | null> {
    const now = this.clock();
    let set = this.sets.get(uri);
    if (!set || now - set.fetchedAt >= JWKS_TTL_MS) set = await this.load(uri);
    const found = pickKey(set.keys, kid, alg);
    if (found || now - set.fetchedAt < JWKS_REFETCH_MS) return found;
    // Not held, and the set is over a minute old: the provider may have
    // rotated its keys since.
    return pickKey((await this.load(uri)).keys, kid, alg);
  }
}

/** What Robis reads from an OpenID provider's discovery document. */
export type Discovery = {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  userinfoEndpoint: string | null;
  /**
   * How the client secret goes to the token endpoint: in a Basic header,
   * the default the specification gives, or in the form body when the
   * provider lists only that.
   */
  tokenAuth: 'basic' | 'post';
};

export class DiscoveryRefused extends Error {
  constructor(readonly reason: string) {
    super(`OpenID discovery refused: ${reason}`);
    this.name = 'DiscoveryRefused';
  }
}

/** An issuer written without a trailing slash, as both sides are compared. */
export function issuerKey(issuer: string): string {
  return issuer.replace(/\/+$/, '');
}

/**
 * Whether an endpoint may be used: HTTPS, or plain HTTP to this machine
 * only where `allowLocalHttp` says so (development against a local
 * provider). Never a URL with a user name or password in it.
 */
export function usableEndpoint(value: unknown, allowLocalHttp: boolean): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const inside = isInsideHost(url.hostname);
  // Discovery names these endpoints, and the client secret goes to one of
  // them: an address on this machine or the private network is refused in
  // production, so a changed document cannot point the API inward.
  if (inside && !allowLocalHttp) return null;
  if (url.protocol === 'https:') return url.toString();
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  return url.protocol === 'http:' && local && allowLocalHttp ? url.toString() : null;
}

const INSIDE_NAMES = /(^|\.)(localhost|internal|local|lan|home\.arpa)$/i;
const INSIDE_IPV4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

/** A host name or literal address that means this machine or a private network. */
export function isInsideHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (INSIDE_NAMES.test(host)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return INSIDE_IPV4.some((range) => range.test(host));
  if (host.startsWith('[')) {
    const bare = host.slice(1, -1);
    return (
      bare === '::' ||
      bare === '::1' ||
      /^f[cd]/.test(bare) ||
      /^fe[89ab]/.test(bare) ||
      bare.startsWith('::ffff:')
    );
  }
  return false;
}

/**
 * Read a discovery document and hold it to the issuer it was fetched for
 * (OpenID Connect Discovery, section 4.3): a document naming another
 * issuer is refused, as are endpoints that are not HTTPS, and a provider
 * that says it cannot do S256 PKCE.
 */
export function readDiscovery(
  configuredIssuer: string,
  document: unknown,
  allowLocalHttp = false,
): Discovery {
  const doc = (document ?? {}) as Record<string, unknown>;
  if (typeof doc.issuer !== 'string' || issuerKey(doc.issuer) !== issuerKey(configuredIssuer)) {
    throw new DiscoveryRefused('issuer does not match');
  }
  const authorizationEndpoint = usableEndpoint(doc.authorization_endpoint, allowLocalHttp);
  const tokenEndpoint = usableEndpoint(doc.token_endpoint, allowLocalHttp);
  const jwksUri = usableEndpoint(doc.jwks_uri, allowLocalHttp);
  if (!authorizationEndpoint || !tokenEndpoint || !jwksUri) {
    throw new DiscoveryRefused('an endpoint is missing or not HTTPS');
  }
  const methods = doc.code_challenge_methods_supported;
  if (Array.isArray(methods) && !methods.includes('S256')) {
    throw new DiscoveryRefused('S256 PKCE is not supported');
  }
  const auth = doc.token_endpoint_auth_methods_supported;
  const authList: unknown[] = Array.isArray(auth) ? auth : ['client_secret_basic'];
  const tokenAuth = authList.includes('client_secret_basic')
    ? 'basic'
    : authList.includes('client_secret_post')
      ? 'post'
      : null;
  if (!tokenAuth) throw new DiscoveryRefused('no client secret method this server can use');
  return {
    issuer: doc.issuer,
    authorizationEndpoint,
    tokenEndpoint,
    jwksUri,
    userinfoEndpoint: usableEndpoint(doc.userinfo_endpoint, allowLocalHttp),
    tokenAuth,
  };
}

/** How long a discovery document is used before it is read again. */
export const DISCOVERY_TTL_MS = 60 * 60_000;

/** Discovery documents by issuer, each read at most once an hour. */
export class DiscoveryCache {
  private readonly held = new Map<string, { discovery: Discovery; fetchedAt: number }>();

  constructor(
    private readonly fetchJson: FetchJson,
    private readonly allowLocalHttp = false,
    private readonly clock: () => number = Date.now,
  ) {}

  async discover(issuer: string): Promise<Discovery> {
    const now = this.clock();
    const held = this.held.get(issuer);
    if (held && now - held.fetchedAt < DISCOVERY_TTL_MS) return held.discovery;
    const url = `${issuerKey(issuer)}/.well-known/openid-configuration`;
    const discovery = readDiscovery(issuer, await this.fetchJson(url), this.allowLocalHttp);
    this.held.set(issuer, { discovery, fetchedAt: now });
    return discovery;
  }
}
