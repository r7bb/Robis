# Deploying Robis

What a deployment looks like, and what it needs. How to run it locally is in
[GETTING_STARTED.md](GETTING_STARTED.md). Robis is live at
[robis.me](https://robis.me), run from one computer through a Cloudflare
tunnel (see [From your own computer](#from-your-own-computer) below); this is the shape the container stack in
[deploy/compose.yaml](../deploy/compose.yaml) runs there and CI drives on
every push.

## One origin

Everything is served from one address, through an edge proxy
([deploy/Caddyfile](../deploy/Caddyfile)):

```text
                    https://robis.example
                            |
                      edge proxy (Caddy)
          +-----------------+------------------+-----------------+
          |                 |                  |                 |
          /               /api/*              /ws             /mcp/*
          |                 |                  |                 |
       web app      API (prefix removed)   realtime gateway   MCP server
       :3000             :4000                :4001             :4002
                            |                  |
                            +------ Postgres ---+------ worker
                            |                          |
                       object storage              mail (SMTP)
                            |
                       ML service :8000 (API only)
```

- **The web image holds no addresses.** It calls the API at `/api` and opens
  the gateway at `/ws` on whatever origin served it
  ([frontend/lib/endpoints.ts](../frontend/lib/endpoints.ts)), so one built
  image runs at any address. A production build that bakes in a localhost
  address is refused at build time.
- **No CORS.** The API answers only its own origin; no response tells
  another site it may read it.
- **Health and version through the proxy.** The API's health is at
  `/api/health` (the edge's own health check reads it); the gateway's
  `/health` is not routed. `/version` on the web app answers
  `{"build": ...}`, the `ROBIS_BUILD_ID` build argument the web image was
  made with, so a page left open on an older build offers to reload. An
  image built without one answers `dev` and never asks.
- **Only the proxy is published.** The API, gateway, worker, ML service,
  database and storage are reachable only on the private network.
- **The proxy is the one trusted hop.** Set `TRUST_PROXY=1` on the API (the
  stack does), so rate limits key on the client's address from
  `X-Forwarded-For`, not the proxy's.
- **Two supported layouts for client addresses.** Either Caddy faces
  clients directly (it replaces any `X-Forwarded-For` it receives, and
  `TRUST_PROXY=1` trusts exactly that one hop), or a load balancer sits in
  front: then list the load balancer's own address range in Caddy's
  `trusted_proxies` and set `TRUST_PROXY=2`. Never trust `0.0.0.0/0`: any
  client could then name its own address and slip its rate limits.
- **Rate limits are shared in Postgres** (A6) once `NODE_ENV=production`,
  so any number of API instances enforce one budget. `RATE_LIMIT_STORE=memory`
  keeps them per instance, for one instance only. The counts need Postgres
  18 (they use `RETURNING old`).
- **Who sees the server's health** (Phase 6): `HEALTH_OPERATORS` on the
  API, comma-separated verified addresses or `@domain`. They see the job
  queue and a day of sync lag and live-update timings on Insights, which
  cover every workspace on the server. Empty, the default in production,
  shows them to nobody; workspace admins still see their own hint
  acceptance. The local stack names `@robis.test`, the demo domain.
  The same people read the invite requests on Account, under Invite
  requests: the addresses that asked for a code on the sign-up page while
  `SIGNUP_INVITE_CODES` is set. Asking is limited to 5 an hour per network
  and 100 an hour in all, with at most 5000 kept; a request clears itself
  after 90 days.
- **Traces** (A5): set `OTEL_EXPORTER_OTLP_ENDPOINT` on the API, worker,
  gateway and MCP server to an OpenTelemetry collector's OTLP/HTTP address
  (for example `http://collector:4318`; spans go to its `/v1/traces`).
  Unset, nothing is sent. Spans hold ids, routes, job kinds and status
  codes, not what people wrote.
- **TLS** terminates at the proxy or in front of it. The stack's Caddyfile
  serves plain HTTP on `:8080` with `auto_https off`, for 127.0.0.1 only; a
  deployment replaces `:8080` with its hostname and removes `auto_https off`
  (or terminates TLS at the load balancer). Only over HTTPS does the web app
  send HSTS for its host, session cookies become `__Host-` and Secure, and
  the gateway is reached over `wss:`.
- **Open it at exactly `WEB_ORIGIN`.** Writes and sockets are accepted only
  from that origin, compared exactly, so the same stack opened at
  `127.0.0.1` instead of `localhost` refuses them. A deployment should
  redirect any other hostname to the canonical one at the proxy.
- **`WEB_ORIGIN`** is that one https origin, on the API, gateway and worker:
  writes and sockets from any other origin are refused, and every mailed
  link is built from it. Production refuses to start without it, or with
  plain http.

Metrics are on internal ports (API 9464, gateway 9465, MCP server 9466,
worker 9467) for a scraper on the private network, never through the proxy.
Alert rules for Prometheus are in `deploy/prometheus/alerts.yml`, tested in
CI with promtool, with what each means and what to check first in
[RUNBOOK.md](RUNBOOK.md) (A5). They read metric names only, so any scrape
job names work.

## Tested as production runs it

[deploy/compose.production.yaml](../deploy/compose.production.yaml) layers
production onto the stack: `NODE_ENV=production` everywhere, the proxy
serving HTTPS ([deploy/Caddyfile.production](../deploy/Caddyfile.production))
with a throwaway certificate from `scripts/smoke/throwaway-tls.ts`, mail
over STARTTLS to the sink (which the worker trusts through
`NODE_EXTRA_CA_CERTS`), a fresh audit key and two-factor key (the overlay
refuses to start without either) and no demo data. CI brings it up
after the development stack and runs the same smoke tests over HTTPS. To
run it locally:

```bash
bun run scripts/smoke/throwaway-tls.ts
CI_AUDIT_HMAC_KEYS="ci:$(openssl rand -base64 32)" \
CI_TWO_FACTOR_KEY="$(openssl rand -base64 32)" \
  docker compose -f deploy/compose.yaml -f deploy/compose.production.yaml up -d --wait
NODE_EXTRA_CA_CERTS=deploy/.tls/ca.pem SMOKE_WEB_URL=https://127.0.0.1:8443 \
  SMOKE_WEB_ORIGIN=https://localhost:8443 bun run smoke:stack
```

## Database connections

Each service keeps its own pool; together they must fit under Postgres's
`max_connections` (100 by default), with room for the migrator, an
operator's session and a deploy that briefly runs old and new side by side.

| Service | Connections each | Notes |
| --- | --- | --- |
| API | `DB_POOL_MAX` (default 10) + 4 | every request resolves a session, then its own queries; the 4 are the rate-limit counts' own pool (A6), used once the counts are in Postgres |
| Gateway | 5 + 1 | the extra one is held open for `LISTEN`; as `robis_gateway` |
| Worker | 5 + 1 | jobs, mail and the audit stream share the 5; the extra one is held open for `LISTEN` on new jobs; as `robis_worker` |
| ML service | 1 per request in flight | opened and closed per request; as `robis_ml`, which reads only the `ml_issues` view |
| Migrator, roles CLI | 1 | one-shot, before the services start |

One of each at the defaults is **27**. A budget for N replicas of the API,
M of the gateway and W of the worker:

```text
14N + 6M + 6W + (ML requests in flight) + 1 (migrator) + 5 (operators and slack) <= max_connections
```

So 3 API, 2 gateway and 1 worker replicas need about 70, and doubling the
API to 6 needs about 110, past the default of 100, which is where a
connection pooler (PgBouncer in transaction mode) or a larger
`max_connections` should come first. The gateway's and the worker's
`LISTEN` connections cannot go through a transaction-mode pooler: point
them at Postgres directly.

## Migrations that build indexes

The migrator runs each migration in one transaction, so a `CREATE INDEX`
holds writes to its table until it is built. On a small database that is a
moment. On a large one, build the index first by hand, without holding
writes, and the migration then finds it there. Migration 0063 (Insights)
is written for that, on `audit_events`, which every audited write appends
to:

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_events_status_moves_idx
  ON audit_events (workspace_id, entity_id, seq)
  WHERE event_type = 'issue.status_changed';
CREATE INDEX CONCURRENTLY IF NOT EXISTS issues_workspace_completed_idx
  ON issues (workspace_id, completed_at) WHERE status = 'DONE';
```

Earlier migrations build theirs inside the transaction; on a large table,
run those in a window with writers stopped.

## What else a deployment needs

- The database owner for migrations and roles (`MIGRATION_DATABASE_URL`),
  the runtime role for the services (`DATABASE_URL`, `APP_DB_PASSWORD`), and
  a role per service: `ML_DB_PASSWORD`, `GATEWAY_DB_PASSWORD` and
  `WORKER_DB_PASSWORD` when running `db:roles` make `robis_ml`,
  `robis_gateway` and `robis_worker`, each granted only what its code needs
  (`GATEWAY_GRANTS` and `WORKER_GRANTS` in `backend/database/src/roles.ts`),
  and each service's `DATABASE_URL` names its own. `ERASER_DB_PASSWORD`
  makes `robis_eraser`, the only role that may erase; `audit:erase`
  connects as it through `ERASER_DATABASE_URL`.
- `AUDIT_HMAC_KEYS` on the API and worker, kept outside the database.
- A mail driver (`SMTP_*`, `MAIL_FROM`): the API and worker refuse to start
  in production without one.
- Optionally `MAIL_EVENTS_TOKEN` on the API, so bounces and complaints
  reported by Brevo stop mail to an address: see
  [Bounces and complaints](#bounces-and-complaints).
- Object storage (`STORAGE_DRIVER=s3` and its `S3_*` settings), or local
  disk at an absolute `MEDIA_DIR`.
- `NODE_ENV=production` on every service; nothing guesses it.
- For agents (B5): `MCP_API_URL` on the MCP server (where the API answers
  inside the network) and `MCP_URL` on the worker (where the MCP server
  answers), both on the private network only, since tokens cross them in
  plain HTTP there. Without `MCP_URL` new issues are not triaged.
- Optionally `SUMMARY_API_KEY` on the worker (and `SUMMARY_MODEL` to choose
  the model): the triage agent may then add a one-line summary to its
  comment, in workspaces whose admin turned summaries on. Those workspaces
  send each new issue's title and description to the language-model
  provider, a paid third-party service; without the key nothing is sent.
  Whether that is acceptable for a given workspace's data is for whoever
  runs it to decide. The same key lets the weekly update workflow reword
  its Friday drafts, in workspaces whose admin turned rewording on: each
  draft's text (board name, issue keys and titles, counts) is sent too.
  Summaries and rewording share one bound of 200 calls per workspace a day,
  and the workflow's card counts its calls for the month.
- For the pictures agent (Phase 2c): `API_URL` on the worker, where the API
  answers inside the network, and outbound HTTPS from the worker to
  `images-api.nasa.gov`, `images-assets.nasa.gov`, `api.wikimedia.org`,
  `upload.wikimedia.org` and `api.openverse.org`, and nowhere else it needs.
  Optionally `PICTURES_USER_AGENT`, the name those libraries see; the
  default is generic. Nothing from a workspace is sent to them. It posts
  only where an admin chose a pictures agent. Not verified against the live
  libraries from this machine, which has no general internet access: the
  tests use canned answers shaped like each library's documented API.
- Two-factor sign-in: `TWO_FACTOR_KEY` on the API, 32 random bytes in
  base64, made with `bun run two-factor:key` and kept in a secret store. It
  seals each account's authenticator secret in the database (AES-256-GCM),
  so a copy of the database alone holds no usable secrets. Without it the
  account page cannot turn two-factor on, and an account that already has
  it is refused at sign-in rather than let in on its password alone, so set
  it before anyone turns two-factor on, and do not change or lose it
  afterwards: a new key cannot open the secrets sealed with the old one,
  and recovery codes do not help, as signing in with one also needs the key.
  There is no re-keying tool or admin reset yet; those accounts could not sign
  in until the old key is back. A production API refuses the compose stack's
  fixed key. A malformed key stops the
  API at start-up. The compose stack carries a fixed key for local use only.
  A workspace can require two-factor of everyone in it; its owners and
  admins cannot then turn their own off. If the only one who could change
  the setting loses both phone and recovery codes, there is no in-app way
  back yet: an operator with database access can set
  `workspaces.require_two_factor` to false for that workspace, after
  checking who is asking, and the change is not in the workspace's audit
  trail, so record it elsewhere.
- Optionally proof of work pages: `PROOF_SIGNING_KEY` on the API, a 32
  byte Ed25519 seed in base64 made with `bun run proof:key`, kept in a
  secret store. A new env file from `tunnel.sh` or `server-setup.sh` has
  one, and `tunnel.sh start` adds one to an older file that has none, never
  printing it. Without
  it publishing a page is off and the app says so;
  pages already published still show and check. After a rotation, list the
  old public keys in `PROOF_RETIRED_KEYS`. A malformed value of either stops
  the API at start-up. See [PROOF_OF_WORK.md](PROOF_OF_WORK.md).
- Optionally web push: `VAPID_PUBLIC_KEY` on the API and the worker, and
  `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (a `mailto:` or `https:` address
  the push services can reach you at) on the worker. Make a pair with
  `bun run push:keys`; keep the private key in a secret store. Without the
  keys the account page offers no push and none is sent. A push carries no
  content, only a prompt to open the app, so the browsers' push services
  (Google, Mozilla, Apple, Microsoft) see that something happened and when,
  never what. The worker sends only to those services' own hosts.

- Optionally a relay for voice huddles, on the realtime gateway. Huddles
  send sound straight between browsers and use public STUN servers (Google’s
  and Cloudflare’s) to find a way, which is free and needs nothing set; people
  on strict networks (some offices, schools and mobile carriers) may then not
  connect. To help them, run a TURN server such as coturn and set
  `HUDDLE_TURN_URLS` (comma-separated `turn:` or `turns:` addresses) with
  either `HUDDLE_TURN_SECRET` (coturn's `static-auth-secret`: each browser
  gets a name and password that lapse after six hours) or
  `HUDDLE_TURN_USERNAME` and `HUDDLE_TURN_CREDENTIAL`. A relay carries the
  sound of the people who use it and costs bandwidth. `HUDDLE_STUN_URLS`
  replaces the STUN list (`none` for none). Off unless set; a malformed value
  stops the gateway at start-up.
- `API_INTERNAL_URL` on the web app: where its server reaches the API inside
  the network (`http://api:4000` in the stack), for the pages it renders
  from public data, such as published release notes. Unset in production,
  those pages say they cannot be read rather than guess an address.
- Optionally `SIGNUP_INVITE_CODES` on the API, comma-separated: while any
  are set, a sign-up link is sent only to someone who gives one of them, or
  whose address a workspace has invited, and the sign-up form asks for a
  code. The answer is the same either way. Each code is 16 to 64
  characters (`openssl rand -base64 18` makes one); a shorter one stops the
  API at start-up. Twenty wrong codes in an hour from one network and none
  of its codes count for the rest of the hour. An invitation from any
  workspace, made in the last 30 days, also lets its address in, so the gate
  is as tight as who may invite. Use it to run in public before the terms,
  privacy, retention and minimum age review is done.
- Optionally the ML service: `ML_SERVICE_URL` and `ML_SERVICE_TOKEN` on the
  API, the same token as `ROBIS_ML_TOKEN` on the service, which refuses to
  start without one ([robis-ml/README.md](../robis-ml/README.md)). Without
  it the composer shows no duplicate or priority hints and drafting a
  project plan answers 503. `ML_TIMEOUT_MS` (default 600) bounds a hint,
  `ML_PLAN_TIMEOUT_MS` (default 8000) a plan.
- `SANDBOX_ENABLED` on the API: with `1`, a visitor can try Robis at `/try`
  without an invite code, in a throwaway account holding the demo
  workspace, refused anything that reaches outside it and removed after 24
  hours (at most 3 an hour from one network, 40 an hour in all and 200 alive
  at once). Off unless set. The compose stack sets it to `1` unless the
  environment says `SANDBOX_ENABLED=0`, so the server layer has it on too;
  the tunnel layer sets `1` outright.
- For a public release notes page reported as abuse:
  `bun run release-notes:take-down <its address>`, run with the database
  owner's connection, takes it down without the workspace and records that
  Robis did it on the workspace's trail.

The full list, and what each refuses without, is in
[GETTING_STARTED.md](GETTING_STARTED.md) and
[ARCHITECTURE.md](ARCHITECTURE.md).

## Bounces and complaints

Off unless you turn it on. When it is on, Brevo (the SMTP relay production
uses) tells Robis when mail to an address bounced for good, the address
does not exist, Brevo blocked it, or the person marked it as spam. Robis
then stops mailing that address: the worker skips it and logs the kind of
mail, never the address. The address is kept only as a keyed fingerprint
(an HMAC under a key made from `AUDIT_HMAC_KEYS`), with the reason and when
it was first and last reported. Its owner sees a notice on the account page
with a button to send mail again; opening a reset, confirmation or change
of address link mailed to it turns mail back on too, and deleting the
account removes the fingerprint. Soft bounces (a full mailbox, a server
down for a while) stop nothing.

1. Make a token and keep it in your secret store:

   ```sh
   openssl rand -hex 32
   ```

2. Set it as `MAIL_EVENTS_TOKEN` on the API (in `deploy/.env.server` or
   `deploy/.env.tunnel`, which `compose.server.yaml` passes through) and
   restart the API. Shorter than 32 characters, or with spaces, stops the
   API at start-up. Without it `POST /api/mail/events` answers 404.
3. In Brevo, create a transactional webhook to
   `https://<your host>/api/mail/events` (the edge passes `/api/*` to the
   API with the prefix taken off) for the events `hardBounce`, `invalid`,
   `blocked` and `spam`, with bearer authentication set to the token. Brevo
   sets bearer authentication through its API, with an API key from
   Brevo's settings (kept out of Robis; delete it after if you made one for
   this):

   ```sh
   curl -sS https://api.brevo.com/v3/webhooks \
     -H "api-key: $BREVO_API_KEY" -H 'content-type: application/json' \
     -d '{"type": "transactional", "description": "Robis bounces and complaints",
          "url": "https://<your host>/api/mail/events",
          "events": ["hardBounce", "invalid", "blocked", "spam"],
          "auth": {"type": "bearer", "token": "<MAIL_EVENTS_TOKEN>"}}'
   ```

   In the webhook's payloads these arrive as `hard_bounce`,
   `invalid_email`, `blocked` and `spam`. Other events are taken and
   ignored, so subscribing to more only costs requests. Batched webhooks
   (`"batched": true`) work too, up to 500 events a request.
4. If an access gate (Cloudflare Access, a firewall) sits in front of the
   host, let `POST /api/mail/events` through: the token is its lock.

A wrong or missing token gets a bare 401, checked before anything else, and
a caller with the token may call 120 times a minute from one network.
Retiring a key from `AUDIT_HMAC_KEYS` forgets the stops written under it,
so mail to those addresses would start again: keep an old key in the ring
for as long as its stops should hold. Not tried with Brevo calling it yet: the tests post events
shaped like Brevo's documented ones. A forged report could only stop mail
to an address, which its owner can turn back on; see
[THREAT_MODEL.md](THREAT_MODEL.md).

## Signing in with Google, GitHub or your company's own sign-in

Off unless you turn it on. Each provider below is free to set up and
needs no new software: the API speaks to the provider over HTTPS itself.
Set only the ones you want; each shows its own "Continue with" button on
the sign-in and sign-up pages, and in Account, Sign-in methods. Half of a
pair (an id without its secret) stops the API at start-up. The API needs
outbound HTTPS to the provider: `accounts.google.com` and the Google hosts
its discovery document names (`oauth2.googleapis.com`,
`www.googleapis.com`); `github.com` and `api.github.com`; or your own
provider's hosts.

**Steps for you (the operator).** In each, `<host>` is the address Robis
is served at (`ROBIS_HOST`, the host of `WEB_ORIGIN`). The return address
must be pasted exactly, `https://` and all, with no slash at the end.
Consoles move their menus around; if a name below is not where it says,
look for the same words nearby.

Google (`SIGN_IN_GOOGLE_CLIENT_ID`, `SIGN_IN_GOOGLE_CLIENT_SECRET`):

1. Open the Google Cloud console (`console.cloud.google.com`) and create
   a project, or pick one.
2. Set up the consent screen: APIs & Services, OAuth consent screen (in
   newer consoles, Google Auth Platform, Branding and Audience). Choose
   External, give the app a name and a support address, add your domain
   under authorised domains, and publish it, so anyone with a Google
   account can sign in (while it is in testing, only the test users you
   list can). Robis asks only for `openid`, `email` and `profile`.
3. Make the client: APIs & Services, Credentials, Create credentials,
   OAuth client ID (in newer consoles, Google Auth Platform, Clients),
   with application type Web application. Under Authorised redirect URIs
   add:

   ```text
   https://<host>/api/auth/providers/google/callback
   ```

4. Copy the client ID and the client secret into the API's environment
   as `SIGN_IN_GOOGLE_CLIENT_ID` and `SIGN_IN_GOOGLE_CLIENT_SECRET`.

GitHub (`SIGN_IN_GITHUB_CLIENT_ID`, `SIGN_IN_GITHUB_CLIENT_SECRET`):

1. On GitHub: Settings, Developer settings, OAuth Apps, New OAuth App
   (for an organisation, the same under the organisation's settings). An
   OAuth App, not a GitHub App.
2. Homepage URL `https://<host>`, and Authorization callback URL:

   ```text
   https://<host>/api/auth/providers/github/callback
   ```

   Leave Enable Device Flow off, and register the application.
3. Generate a new client secret, and copy the client ID and the secret
   into `SIGN_IN_GITHUB_CLIENT_ID` and `SIGN_IN_GITHUB_CLIENT_SECRET`.
   Robis asks for `read:user` and `user:email`, and uses only the
   person's primary address, and only when GitHub has verified it.

Your company's own sign-in, any OpenID Connect provider
(`SIGN_IN_OIDC_ISSUER`, `SIGN_IN_OIDC_CLIENT_ID`,
`SIGN_IN_OIDC_CLIENT_SECRET`, `SIGN_IN_OIDC_NAME`, all four or none):

1. In your identity provider, make a web application (a confidential
   client) that uses the authorization code flow, with PKCE allowed and
   the scopes `openid`, `email` and `profile`.
2. Its redirect (sign-in return) address:

   ```text
   https://<host>/api/auth/providers/oidc/callback
   ```

3. `SIGN_IN_OIDC_ISSUER` is the provider's issuer address, the part
   before `/.well-known/openid-configuration`; it must be `https://`.
   Robis reads that document when a sign-in starts, keeps it for an hour,
   and refuses one that names another issuer, an endpoint that is not
   HTTPS, or no S256 PKCE. `SIGN_IN_OIDC_NAME` is what the button says
   after "Continue with", 40 characters at most, such as your company's
   name. The client secret is sent the way the document says the
   provider takes it (a Basic header, or the form).
4. The provider must say the address is verified: `email_verified` true
   in the ID token, or from its userinfo endpoint. One that does not is
   refused, so nobody can type someone else's address at a provider and
   arrive in their account.

Then restart the API. With `deploy/compose.server.yaml`, put the values
in `deploy/.env.server`, which passes them through. Keep the secrets in
the same place as the other keys, never in the repository.

How accounts and providers meet: a provider account signs in only to the
account it was linked to. If its verified address already has an account,
it is not linked silently: the person signs in the usual way and links it
from Account, Sign-in methods, which asks for the password (and a code,
with two-factor on). Someone new answers the age and terms question on
the sign-up form before the account is made, and while
`SIGNUP_INVITE_CODES` is set, only an address a workspace has invited
can sign up this way. Such an account has no password until its owner
sets one with Forgot your password; until then, what asks for the
password (downloading a copy, deleting the account, adding a passkey,
linking another provider) says so. A provider is unlinked only while
another way in remains. Linking and unlinking are in the account's trail
and mailed to its owner. The provider's id for the person and the
address it gave are kept with the link, are in the account copy, and are
deleted with the account.

## Search engines

The public pages are open to crawlers and the rest is not: `robots.txt`
(`frontend/app/robots.ts`) keeps them out of `/api/`, `/workspaces/`,
`/account` and `/go/`, and points them at `sitemap.xml`
(`frontend/app/sitemap.ts`), which lists the public pages only. Each public
page names its one address as its canonical link and its share card's url,
and the home page carries schema.org data naming the site and the app
(`frontend/lib/seo.ts`). The share picture is `frontend/app/opengraph-image.tsx`.

To have Google and Bing list the site:

1. Open Google Search Console (search.google.com/search-console), add a
   URL-prefix property for the site's address, and choose the HTML tag
   way to verify. Copy only the code inside `content="…"`.
2. Put it in the server's env file as `GOOGLE_SITE_VERIFICATION=<code>`
   and deploy again; the tag appears in every page's head. Press Verify.
3. In Search Console, under Sitemaps, submit `sitemap.xml`.
4. Open Bing Webmaster Tools (bing.com/webmasters) and import the site
   from Google Search Console, which needs no second code. To verify on
   its own instead, set `BING_SITE_VERIFICATION=<code>` the same way.
5. Under URL Inspection (Google) and URL Submission (Bing), ask for the
   home page to be crawled first.

A code that is not plain letters, digits, dashes and underscores is
ignored, and both codes are public once set: they are in every page.
Listing takes days to weeks and is up to each search engine.


A way to put Robis online without paying anything, for a portfolio or a
small invited group. It has not been tried end to end; free tiers change,
so check each one's current terms before relying on it.

1. **One machine.** A free virtual machine big enough for the stack, such
   as Oracle Cloud's Always Free Arm instance (2 cores and 12 GB from
   18 August 2026; free Arm capacity is often sold out, so retrying later
   is normal). Open ports 80 and 443 to it. Copy the repository there and
   run `scripts/deploy/server-setup.sh` with the address, a contact email
   and the mail provider's settings: it installs Docker if needed, writes
   `deploy/.env.server` with fresh random passwords and keys (git ignores
   it), and starts `deploy/compose.yaml` with `deploy/compose.server.yaml`,
   which runs everything in production mode with HTTPS on 80 and 443, the
   database and uploads in volumes, no demo data, and sign-up by invite
   code. Without a domain, `1-2-3-4.sslip.io` (the machine's address with
   dashes) is a name that works and gets a certificate.
   Without a free machine, the same stack runs on your own computer behind
   a Cloudflare quick tunnel: see "From your own computer" below.
2. **The address.** A domain you already have, or a free subdomain, pointed
   at the machine; the edge proxy (Caddy) gets its HTTPS certificate on its
   own.
3. **Mail.** A provider's free tier behind the SMTP driver: Brevo sends 300
   a day (with its name in each mail), Resend 100 a day. Add the SPF and DKIM
   records it gives you to the domain.
4. **Sign-up by invitation.** Set `SIGNUP_INVITE_CODES` until the legal
   review is done, and share codes with the people you invite.
5. **Assistance off.** Leave `SUMMARY_API_KEY` unset: the palette's Sapha
   reads requests in the browser at no cost; only the panel's free-form
   answers need a paid provider.
6. **Backups.** A nightly `pg_dump` from the machine, kept off it (Oracle's
   free object storage, for one), and one restore tried and timed.
7. **Watching it.** The Prometheus rules and runbook already in the
   repository; a free uptime check on `/api/health` for when the machine is
   down.

### From your own computer

When there is no free machine to be had, Robis can go online from the
computer it is built on, through a Cloudflare quick tunnel. No Cloudflare
account and no domain are needed, and nothing is paid for.

```sh
SMTP_HOST=smtp-relay.brevo.com SMTP_USER=... SMTP_PASS=... \
MAIL_FROM='Robis <you@example.com>' sh scripts/deploy/tunnel.sh start
sh scripts/deploy/tunnel.sh address   # the address and the invite code again
sh scripts/deploy/tunnel.sh stop      # offline; the data stays
```

What it sets up (`deploy/compose.tunnel.yaml`, on top of the server layer):

- **The server's settings, unchanged.** Production mode everywhere, fresh
  random passwords and keys in `deploy/.env.tunnel` (git ignores it, and
  only its owner can read it; it is written whole or not at all, and what
  you type for mail is kept literally), no demo data, and sign-up by
  invite code.
- **A separate copy.** Its own compose project, `robis-public`, with its own
  database and uploads. The demo stack's accounts and data are never behind
  the tunnel, and both can run at once.
- **Nothing published on the computer.** No port on any interface, loopback
  included. `cloudflared` opens the tunnel outwards to Cloudflare, which
  holds the HTTPS certificate and passes requests to the edge proxy on the
  stack's private network. Its remote diagnostics are off, it never updates
  itself, and its image is pinned by digest.
- **The visitor's own address for rate limits.** Cloudflare appends it to
  `X-Forwarded-For`. The edge keeps that header only from an `ingress`
  network that holds nothing but the tunnel and the edge, and the API
  trusts exactly two hops (`TRUST_PROXY=2`), so a header a visitor writes
  cannot move them past a limit, and neither can a request another of the
  stack's services makes to the edge.
- **A visitor sandbox.** The tunnel layer turns `SANDBOX_ENABLED` on, so
  anyone who reaches the address can try Robis at `/try` without an invite
  code (see the sandbox entry above).
- **Each start names its build.** `start` builds the images with
  `ROBIS_BUILD_ID` set to the time in UTC (`20261223031835`, say) unless
  it is already set (letters, digits, dots, dashes and underscores only),
  so `/version` names it and pages left open on the old build offer to
  reload. Once everything is up it waits up to a minute for
  `https://<address>/api/health` to answer before saying Robis is online.
- **Optionally, a lock in front of it.** With `TUNNEL_ALLOWED_MAIL` set on
  the first start (addresses or `*@domain`, comma-separated), Cloudflare
  sends each visitor a one-time code and lets only those addresses reach
  Robis at all; tried, a visitor without one is sent to Cloudflare's
  sign-in page and Robis never sees the request. The addresses go to
  Cloudflare. Live updates once a visitor is through the lock have not been
  tried yet. To change the list later, edit it in `deploy/.env.tunnel` and
  start again.

What it does not do, so plan for it:

- **It is online only while the computer is awake** and Docker is running.
  After a sleep, cloudflared can stay up holding no connection and never
  retry, which Cloudflare's dashboard shows as the tunnel being down. Its
  health check notices, and `sh scripts/deploy/tunnel.sh watch` restarts
  it whenever that happens, looking once a minute. While charging it keeps
  the Mac awake, lid closed included; on the battery it lets the Mac sleep
  as usual, so Robis is offline until it wakes rather than the battery
  draining to keep it up (`ROBIS_AWAKE_ON_BATTERY=1` keeps it awake on the
  battery too, lid open). `install-watch` runs the same from login as a
  launchd item, its log in `~/Library/Logs/robis-tunnel-watch.log`, and
  `uninstall-watch` removes it. Tried: a tunnel that could not connect
  turned unhealthy and the watch restarted it.
- **The address changes** whenever the tunnel restarts, the computer's own
  restarts included. Run `tunnel.sh start` again afterwards: it reads the
  new address and restarts the services with it. Passkeys and sessions
  belong to an address, so people sign in again with their password after
  a change. A permanent address needs a domain and a named tunnel on a free
  Cloudflare account: see "A fixed address" below.
- **Quick tunnels are meant for testing:** Cloudflare gives no uptime
  guarantee and allows 200 requests in flight at once (more get a 429).
  Fine for a portfolio and a few invited people, not for a launch. It also
  limits how often new ones are made; the tunnel container retries by
  itself when it is told to wait.
- **Mail needs a real provider.** Production refuses to send mail without
  TLS, so the start asks for one (Brevo's free tier sends 300 a day).

#### A fixed address

With a domain of your own (a student pack's free first year of one, for
instance), the same copy can keep one address through every restart,
through a named tunnel on a free Cloudflare account.

1. Add the domain to a free Cloudflare account and set its nameservers to
   the two Cloudflare names it shows.
2. In Cloudflare's dashboard, open Zero Trust, then Networks, then Tunnels,
   and create a tunnel of the cloudflared kind. Skip its install steps,
   and copy the token it shows.
3. Give the tunnel a public hostname: the domain (or a name under it), with
   the service `http://edge:8080`.
4. From the repository's root:

   ```sh
   sh scripts/deploy/tunnel.sh use-domain robis.example.org
   ```

   It asks for the token without showing it (or reads `TUNNEL_TOKEN`; never
   the arguments), checks the domain and the token's shape, writes both
   into `deploy/.env.tunnel` and restarts the copy at the new address. Every
   password, key, account and upload stays as it was; people sign in again
   once, as sessions and passkeys belong to an address. With no copy yet,
   the same command starts one, given the mail settings. If the tunnel does
   not connect within 90 seconds (a token Cloudflare refuses, say), it
   stops and shows cloudflared's last words rather than saying it is
   online, and if the address does not answer within a minute once
   everything is up, it says so rather than claiming it is online.

What changes and what does not:

- **The token is the tunnel's only credential.** It stays in
  `deploy/.env.tunnel`, readable only by your user account while the file
  keeps its mode, and reaches cloudflared through its environment, not its
  command line; anyone who can run Docker commands on this computer can
  still read it there. Anyone holding it can run the tunnel, so treat it
  like a password: Cloudflare's dashboard can replace it.
- **Where requests go is set in Cloudflare, not here.** Whoever can change
  the tunnel's public hostname in the dashboard can point it at something
  else this computer runs, beyond Robis, so turn on two-factor sign-in for
  the Cloudflare account.
- **The lock moves to Cloudflare Access.** `TUNNEL_ALLOWED_MAIL` belongs to
  quick tunnels and does nothing here; an Access application on the
  hostname, free for a small team, should do the same with one-time codes;
  that has not been tried with Robis yet.
- **Still online only while the computer is awake,** and the same layer
  underneath: production settings, no port published, the ingress network.
  `tunnel.sh` adds `deploy/compose.tunnel-named.yaml` on top whenever
  `deploy/.env.tunnel` holds a token; it runs the same cloudflared image
  with `tunnel run` and the token in its environment.
- **Tried and not tried.** The layer, the switch from a quick tunnel and
  the refusals of a bad domain or token were tried with a stand-in token,
  which cloudflared rejects, and then the real switch: a running copy moved
  from a quick tunnel to its own domain, keeping its data, and answered
  there over HTTPS once Cloudflare had issued the domain's certificate
  (which took a while on a domain added minutes before).
- **Plain http goes to https.** Cloudflare answers `http://` on the domain
  too; the edge sends any request that came that way to the same address
  over HTTPS before serving anything.
- **Pages reach visitors unchanged.** A domain on Cloudflare may have Web
  Analytics turned on, which adds Cloudflare's beacon script to every page
  and reports each visit to it. The edge marks every HTML page
  `Cache-Control: ... no-transform` (`deploy/caddy-routes`), so Cloudflare
  changes nothing and the beacon is never added. To use Cloudflare's
  analytics anyway, take that rule out and name the beacon in the privacy
  notice first, since the notice says visits are not sent to an analytics
  service.

#### Backups from your own computer

`scripts/deploy/backup.sh` copies the database (pg_dump's own format) and
the uploaded files into `~/Backups/Robis`, a folder only your user can
open, keeping the newest 14. `tunnel.sh watch` runs it once a day
(`backup.sh due`, which backs up only if there is none from the last 24
hours).

```sh
sh scripts/deploy/backup.sh          # back up now
sh scripts/deploy/backup.sh check    # restore the newest into a throwaway Postgres and count it
```

- **Restored, not only written.** `check` starts the same Postgres image the
  stack runs, restores the newest dump into it without roles or grants
  (those belong to the running copy), says how many accounts, workspaces,
  issues and tables came back, and removes it. Tried on robis.me's first
  backup: every table came back.
- **What is in them:** everything the copy holds, names, email addresses,
  password hashes, messages and files. Treat the folder like the database.
- **Kept on this computer by default,** which covers a mistake, a bad
  migration or a damaged volume, not losing the computer. Point
  `ROBIS_BACKUP_DIR` at a folder another service syncs elsewhere for that.
- **To restore for real:** stop the copy, then `pg_restore --clean` the dump
  into its database as the owner and untar the files into the store's
  volume. Not tried on the live copy yet.
