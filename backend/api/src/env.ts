import { isAbsolute } from 'node:path';
import { parseSecretKey } from '@robis/auth';
import { NODE_ENVS } from '@robis/shared';
import { loadConfig } from '@robis/shared/config';
import { z } from 'zod';
import { proofKeysFrom } from './proofs/signing.ts';

/** The fixed key in deploy/compose.yaml, for the local stack only; refused in production. */
export const STACK_TWO_FACTOR_KEY = 'cm9iaXMtc3RhY2stMmZhLWtleS1ub3QtYS1zZWNyZXQ';

const envSchema = z.object({
  // Checked by `loadConfig` first, with its production rules; see below.
  DATABASE_URL: z.string().default(''),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  /** Where `/metrics` is served, apart from the public port; see `serveMetrics`. */
  METRICS_PORT: z.coerce.number().int().min(1).max(65535).default(9464),
  // Resolved by `loadConfig`, as for every service.
  METRICS_HOST: z.string().default(''),
  /**
   * Which proxies may set the client address through X-Forwarded-For.
   * Empty trusts none; a number trusts that many hops; otherwise addresses or
   * CIDRs, comma-separated. See `trustProxySetting`.
   */
  TRUST_PROXY: z.string().default(''),
  WEB_ORIGIN: z.string().default(''),
  /** Web push (C3): the public half of the VAPID pair; empty turns push off. */
  VAPID_PUBLIC_KEY: z.string().default(''),
  /**
   * Seals authenticator secrets at rest (C4): 32 bytes of base64, made with
   * `bun run two-factor:key`. Unset, two-factor sign-in cannot be set up, and
   * an account that has it is refused rather than let in on a password alone.
   */
  TWO_FACTOR_KEY: z.string().default(''),
  /**
   * Whether session cookies are HTTPS-only outside production. In production
   * they always are, whatever this says (see `auth.ts`); this only lets local
   * development over plain http keep a session.
   */
  COOKIE_SECURE: z
    .string()
    .default('0')
    .transform((v) => v === '1' || v.toLowerCase() === 'true'),
  // No default: see `requireNodeEnv`, which `loadEnv` calls first.
  NODE_ENV: z.enum(NODE_ENVS),
  /**
   * Postgres pool size. Every request resolves a session and checks
   * membership before its own query, so this bounds concurrency well below
   * what the connection count suggests.
   */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(200).default(10),
  /**
   * Per-request logging. On by default; the load harness turns it off so the
   * benchmark measures the server rather than the cost of serializing a log
   * line per request to a pipe.
   */
  /**
   * Reset links per hour per address. The default protects real mailboxes;
   * the screenshot and demo flows raise it because they drive the form
   * repeatedly against one seeded account.
   */
  AUTH_FORGOT_PER_HOUR: z.coerce.number().int().min(1).default(3),
  /**
   * Course invitation mails ("Form teams") sent per day across all
   * courses; the rest go on the following days. Keeps the mail provider's
   * daily quota for everything else.
   */
  COURSE_INVITES_PER_DAY: z.coerce.number().int().min(1).max(100_000).default(200),
  /**
   * Where rate counts live (A6): `postgres`, so every API instance shares
   * one budget, or `memory`, per instance, for tests and one instance in
   * development. Unset, production uses Postgres and everything else memory.
   */
  RATE_LIMIT_STORE: z.enum(['memory', 'postgres']).optional(),
  /**
   * Who sees the server's own health on the Insights page (Phase 6): its job
   * queue and timings cover every workspace on it, so they are for the people
   * who run it, not every workspace owner. Comma-separated verified addresses,
   * or `@domain` for every verified address there. Empty: nobody.
   */
  HEALTH_OPERATORS: z.string().max(2000).default(''),
  /**
   * Invite codes, comma-separated: while any are set, a sign-up link is only
   * sent to someone with one, or with a workspace's invitation waiting. For
   * running in public before the terms and privacy review is done. Empty:
   * anyone may sign up.
   */
  SIGNUP_INVITE_CODES: z.string().max(4000).default(''),
  /**
   * Whether a visitor may try Robis in a sandbox, without a code: an
   * account made in one click with the demo workspace in it, removed after
   * a day, refused anything that reaches outside it. Off unless `1`.
   */
  SANDBOX_ENABLED: z
    .string()
    .default('')
    .transform((v) => v === '1' || v.toLowerCase() === 'true'),
  /**
   * Signing in with Google, GitHub or one OpenID Connect provider of the
   * operator's choosing (a company's own sign-in). Each is off unless its
   * client id and secret are set; half of a pair stops the API at start-up.
   * See `signInProvidersFrom` and docs/DEPLOY.md.
   */
  SIGN_IN_GOOGLE_CLIENT_ID: z.string().max(512).default(''),
  SIGN_IN_GOOGLE_CLIENT_SECRET: z.string().max(512).default(''),
  SIGN_IN_GITHUB_CLIENT_ID: z.string().max(512).default(''),
  SIGN_IN_GITHUB_CLIENT_SECRET: z.string().max(512).default(''),
  /** The provider's issuer URL, from which its discovery document is read. */
  SIGN_IN_OIDC_ISSUER: z.string().max(512).default(''),
  SIGN_IN_OIDC_CLIENT_ID: z.string().max(512).default(''),
  SIGN_IN_OIDC_CLIENT_SECRET: z.string().max(512).default(''),
  /** What its button says after "Continue with", such as the company's name. */
  SIGN_IN_OIDC_NAME: z.string().max(512).default(''),
  API_LOG: z
    .string()
    .default('1')
    .transform((v) => v === '1' || v.toLowerCase() === 'true'),
  /**
   * The duplicate-suggestion service. Empty means the feature is off, which
   * is the default: Robis runs perfectly well without it, and a composer
   * that needs a Python process to accept a bug report would be a worse
   * product than one that simply has no hints.
   */
  ML_SERVICE_URL: z.string().default(''),
  /**
   * The optional language-model provider for assistance (D3), the same key
   * the worker's triage summary uses. Empty, the default: assistance is
   * off everywhere and nothing anyone wrote is sent anywhere.
   */
  SUMMARY_API_KEY: z.string().default(''),
  SUMMARY_MODEL: z.string().default(''),
  ML_SERVICE_TOKEN: z.string().default(''),
  /**
   * Where uploads are kept: `local` disk under MEDIA_DIR, or `s3` for any
   * S3-compatible store. See `@robis/storage`.
   */
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_DIR: z.string().default('.media'),
  S3_ENDPOINT: z.string().default(''),
  S3_BUCKET: z.string().default(''),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_REGION: z.string().default('us-east-1'),
  /**
   * The bearer token the mail provider's webhook (Brevo's) sends to
   * `POST /mail/events`, reporting bounces and complaints. Empty, the
   * default: the address is not served and no report is taken. Set, at
   * least 32 characters (`openssl rand -hex 32`). See docs/DEPLOY.md.
   */
  MAIL_EVENTS_TOKEN: z.string().trim().max(512).default(''),
  /**
   * Signs proof of work pages: a 32 byte Ed25519 seed in base64, made with
   * `bun run proof:key`. Empty, the default: publishing a page is off (the
   * app says so), and pages already published still show and check.
   */
  PROOF_SIGNING_KEY: z.string().max(200).default(''),
  /**
   * Public keys that signed earlier pages, still listed so those pages
   * check after the signing key changes: 32 raw bytes in base64 each,
   * comma separated, each optionally followed by `@` and an ISO 8601
   * instant after which files it signed no longer check. See
   * docs/PROOF_OF_WORK.md.
   */
  PROOF_RETIRED_KEYS: z.string().max(4000).default(''),
  /** Short: this sits between a keystroke and a hint. */
  ML_TIMEOUT_MS: z.coerce.number().int().min(50).max(5000).default(600),
  /**
   * For a project plan: someone pressed a button and waits for it, and the
   * service's first plan fits its model (about a second), so longer.
   */
  ML_PLAN_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(8000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // First, and failing closed: NODE_ENV, the database and the web origin,
  // with the rules every service shares (see `loadConfig`).
  const shared = loadConfig(source, { webOrigin: true });
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  // As the shared loader resolved them: its defaults apply only outside
  // production, and WEB_ORIGIN is spelled as a browser sends it and https
  // in production, since every mailed link is built from it.
  const env: Env = {
    ...parsed.data,
    DATABASE_URL: shared.databaseUrl,
    WEB_ORIGIN: shared.webOrigin,
    METRICS_HOST: shared.metricsHost,
  };

  // A key that is set but malformed would turn every code into a refusal;
  // saying so at start-up beats locking out everyone who turned it on.
  if (env.TWO_FACTOR_KEY && !parseSecretKey(env.TWO_FACTOR_KEY)) {
    throw new Error(
      'TWO_FACTOR_KEY must be 32 bytes of base64; make one with bun run two-factor:key.',
    );
  }
  // The compose stack's key is written in the repository: fine on a laptop,
  // never for real accounts.
  if (env.NODE_ENV === 'production' && env.TWO_FACTOR_KEY === STACK_TWO_FACTOR_KEY) {
    throw new Error(
      'TWO_FACTOR_KEY is the local stack key; make a real one with bun run two-factor:key.',
    );
  }

  // A malformed proof key would fail every publish; say so at start-up.
  proofKeysFrom(env.PROOF_SIGNING_KEY, env.PROOF_RETIRED_KEYS);

  // A short token is guessable; one with spaces cannot be sent as one.
  if (env.MAIL_EVENTS_TOKEN && !/^\S{32,}$/.test(env.MAIL_EVENTS_TOKEN)) {
    throw new Error(
      'MAIL_EVENTS_TOKEN must be at least 32 characters with no spaces; make one with openssl rand -hex 32.',
    );
  }

  // A half-configured object store would fail on the first upload, in front
  // of a user; refusing to start says so to whoever deployed it instead.
  if (env.STORAGE_DRIVER === 's3') {
    const missing = (
      ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const
    ).filter((name) => !env[name]);
    if (missing.length > 0) {
      throw new Error(`STORAGE_DRIVER=s3 needs ${missing.join(', ')}.`);
    }
  }

  // Relative, it would resolve against whatever directory the process was
  // started from, and pictures would land somewhere different on each deploy.
  if (
    env.NODE_ENV === 'production' &&
    env.STORAGE_DRIVER === 'local' &&
    !isAbsolute(env.MEDIA_DIR)
  ) {
    throw new Error(`MEDIA_DIR must be an absolute path in production; got "${env.MEDIA_DIR}".`);
  }

  return env;
}
