import { issuerKey, usableEndpoint } from '@robis/auth';
import type { SignInProvider } from '@robis/shared';

/**
 * The providers a person may sign in with, as the operator configured
 * them through the environment. Each is off unless its client id and
 * secret are both set; half of a pair, or a generic provider without an
 * HTTPS issuer or a name for its button, stops the API at start-up rather
 * than showing a button that cannot work.
 */

export type ProviderConfig = {
  id: SignInProvider;
  /** What the button says after "Continue with". */
  label: string;
  /** OpenID Connect with discovery, or GitHub's OAuth with its own API. */
  kind: 'oidc' | 'github';
  /** The issuer: discovered from for OpenID Connect, a fixed name for GitHub. */
  issuer: string;
  /** Other spellings of the issuer an ID token may carry (Google's older one). */
  alsoIssuers: readonly string[];
  clientId: string;
  clientSecret: string;
  scope: string;
};

type ProviderEnv = {
  NODE_ENV: string;
  SIGN_IN_GOOGLE_CLIENT_ID: string;
  SIGN_IN_GOOGLE_CLIENT_SECRET: string;
  SIGN_IN_GITHUB_CLIENT_ID: string;
  SIGN_IN_GITHUB_CLIENT_SECRET: string;
  SIGN_IN_OIDC_ISSUER: string;
  SIGN_IN_OIDC_CLIENT_ID: string;
  SIGN_IN_OIDC_CLIENT_SECRET: string;
  SIGN_IN_OIDC_NAME: string;
};

export const GOOGLE_ISSUER = 'https://accounts.google.com';
/** Not an OpenID issuer: the name GitHub links are kept under. */
export const GITHUB_ISSUER = 'https://github.com';
const OIDC_SCOPE = 'openid email profile';
/** Long enough for a company's name; a button is not a paragraph. */
const LABEL_MAX = 40;

/** Both halves of a client, or neither; one alone is a mistake worth stopping for. */
function pair(name: string, id: string, secret: string): { id: string; secret: string } | null {
  const clientId = id.trim();
  const clientSecret = secret.trim();
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret) {
    throw new Error(`${name}_CLIENT_ID and ${name}_CLIENT_SECRET must be set together.`);
  }
  return { id: clientId, secret: clientSecret };
}

function genericProvider(env: ProviderEnv): ProviderConfig | null {
  const client = pair('SIGN_IN_OIDC', env.SIGN_IN_OIDC_CLIENT_ID, env.SIGN_IN_OIDC_CLIENT_SECRET);
  const issuer = env.SIGN_IN_OIDC_ISSUER.trim();
  const label = env.SIGN_IN_OIDC_NAME.trim();
  if (!client && !issuer && !label) return null;
  if (!client || !issuer || !label) {
    throw new Error(
      'SIGN_IN_OIDC_ISSUER, SIGN_IN_OIDC_CLIENT_ID, SIGN_IN_OIDC_CLIENT_SECRET and SIGN_IN_OIDC_NAME must be set together.',
    );
  }
  if (label.length > LABEL_MAX) {
    throw new Error(`SIGN_IN_OIDC_NAME must be ${LABEL_MAX} characters at most.`);
  }
  const usable = usableEndpoint(issuer, env.NODE_ENV !== 'production');
  if (!usable || new URL(issuer).search || new URL(issuer).hash) {
    throw new Error('SIGN_IN_OIDC_ISSUER must be an https:// address with no query or fragment.');
  }
  return {
    id: 'oidc',
    label,
    kind: 'oidc',
    issuer: issuerKey(issuer),
    alsoIssuers: [],
    clientId: client.id,
    clientSecret: client.secret,
    scope: OIDC_SCOPE,
  };
}

/** The configured providers, in the order their buttons are shown. */
export function signInProvidersFrom(env: ProviderEnv): readonly ProviderConfig[] {
  const providers: ProviderConfig[] = [];
  const google = pair(
    'SIGN_IN_GOOGLE',
    env.SIGN_IN_GOOGLE_CLIENT_ID,
    env.SIGN_IN_GOOGLE_CLIENT_SECRET,
  );
  if (google) {
    providers.push({
      id: 'google',
      label: 'Google',
      kind: 'oidc',
      issuer: GOOGLE_ISSUER,
      // Google's ID tokens may name it without the scheme.
      alsoIssuers: ['accounts.google.com'],
      clientId: google.id,
      clientSecret: google.secret,
      scope: OIDC_SCOPE,
    });
  }
  const github = pair(
    'SIGN_IN_GITHUB',
    env.SIGN_IN_GITHUB_CLIENT_ID,
    env.SIGN_IN_GITHUB_CLIENT_SECRET,
  );
  if (github) {
    providers.push({
      id: 'github',
      label: 'GitHub',
      kind: 'github',
      issuer: GITHUB_ISSUER,
      alsoIssuers: [],
      clientId: github.id,
      clientSecret: github.secret,
      // The profile, and the addresses with which is primary and verified.
      scope: 'read:user user:email',
    });
  }
  const generic = genericProvider(env);
  if (generic) providers.push(generic);
  return providers;
}

/**
 * Where a provider sends the browser back, exactly as the operator
 * registers it there: the API behind the web origin, at `/api`.
 */
export function redirectUriFor(webOrigin: string, provider: SignInProvider): string {
  return `${webOrigin}/api/auth/providers/${provider}/callback`;
}
