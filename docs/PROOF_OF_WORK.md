# Proof of work pages

A person can publish a signed summary of their own contribution record for
one workspace as a public page they own, to use as a link on a CV or an
application. This page says what the page shows, how its signature works,
how anyone can check it, and how to run it.

## What a page shows

- The person's name and username, the workspace's name and the period.
  Names are the ones the person and the workspace chose; the page, its link
  picture and the check all say "Names are chosen by the person and are not
  checked by Robis." Bidirectional control characters (U+202A to U+202E,
  U+2066 to U+2069, U+200E and U+200F) are removed before signing, so a name
  cannot reorder the text around it.
- How many members the workspace had when the page was published (guests
  and agents aside), as a number with no names, so a workspace of one is
  plain to see.
- Each category of the contribution record (issues finished, filed and
  reviewed, documents, decisions, answers, meetings, meeting notes, time
  logged and so on) as a count, with time logged as a duration.
- A badge on each: **Verifiable** when the count comes from the workspace's
  audit trail, which no member can edit; **Editable** when it comes from
  things members can edit (documents, time, meetings, answers, who was
  waiting on an issue).
- The date it was published.

Nothing else: no issue titles or keys, no document names, no decision
titles and no teammates' names, since those can be the team's or a
client's private information. A per-item list of the person's own issues
is not offered.

The page is personal data made public by its owner. The publish dialog says
so before anything is published. Publishing is opt in and off by default;
search engines are asked not to list a page (`noindex`) unless its owner
ticks "Let search engines list this page".

## Lifecycle

- **Publish**: from the Contribution page, on your own record only, with a
  preview first. Needs a confirmed email address; agents and sandbox
  accounts cannot publish. The summary is built from the record as it is at
  that moment, signed and stored; the page always shows what was stored,
  never later work. A summary that does not fit the summary's own limits
  (a name over 200 characters, say) is refused with 422 `proof_not_valid`.
- **The workspace's say**: owners and admins can turn "Members may publish
  proof of work pages" off in workspace settings (on by default). Off takes
  every page in that workspace down at once, as tombstones, and publishing
  there answers 403 `proof_off_here`. The change is in the audit trail as
  `workspace.proof_pages_enabled`, with how many pages it took down.
- **One page per person per workspace**: publishing again takes the old page
  down and puts up a new one at a new address.
- **Take down**: at any time, from the same place. The address then answers
  410 Gone (the web page answers not found), and the summary and signature
  are deleted; only a tombstone (address, period, dates) is kept.
- **Leaving the workspace, being removed, or being made a guest** (a role
  that may not read its own record) takes the page down the same way.
- **Deleting the account** waits for any publish under way (both take the
  same lock, and a publish reads the membership `FOR SHARE`), so a page is
  never left up by one that raced it. Whatever the rows say, the public read
  also answers 410 when the owner's account is deleted, they are no longer a
  member who may read their record, or the workspace has turned pages off.
- **Deleting the account** deletes every page the person published,
  tombstones included. **Removing the workspace** deletes its pages.
- **How long a tombstone is kept**: until the person deletes their account
  or the workspace is removed. It holds the address, the workspace, the
  period and the dates, no summary and no signature; it is kept so the
  address answers 410 and is never handed out again, and it is in the
  person's own account copy (Settings, then Download a copy) with each page
  they published, live or taken down.

Addresses are 128 random bits (`/proof/<22 characters>`), never the
person's id, and are kept out of the API's logs.

## The signature

The summary is signed with Ed25519 (RFC 8032) through `node:crypto`. What
is signed is the UTF-8 bytes of the summary's **canonical JSON**:

- every object's keys sorted by UTF-16 code units (JavaScript's `<` on
  strings), at every depth;
- no whitespace between tokens;
- strings, whole numbers, `true`, `false` and `null` written exactly as
  `JSON.stringify` writes them; fields whose value is `undefined` left out.

For the values a summary holds this is the same text RFC 8785 (JSON
Canonicalization Scheme) produces, so any JCS library gives the same
bytes. The function is `canonicalJson` in
`shared/contracts/src/contribution.ts`, with tests in
`tests/proof-signing.test.ts`.

A summary (version 1) looks like this:

```json
{"categories":[{"category":"finished","count":12,"minutes":null,"source":"audit_trail"}],"format":"robis-proof","issuer":"https://robis.me","period":{"from":"2026-11-01","timeZone":"Europe/London","to":"2026-11-30"},"person":{"name":"Ada Lovelace","username":"ada"},"publishedAt":"2026-12-01T09:00:00.000Z","slug":"AAAAAAAAAAAAAAAAAAAAAA","version":1,"workspace":{"members":5,"name":"Course team 4"}}
```

The downloadable file carries that exact text as a string, so checking it
needs no canonicalisation at all:

```json
{
  "format": "robis-proof-file",
  "version": 1,
  "summary": "{\"categories\":[...],...}",
  "signature": { "algorithm": "Ed25519", "keyId": "0a584bf8f8588b61", "value": "<64 bytes, base64>" },
  "keys": "https://robis.me/.well-known/robis-proof-keys.json"
}
```

What a matching signature shows: that the server holding that key issued
this summary, unchanged, on the date it names. It does not show more than
the summary says. Verifiable counts come from the audit trail; Editable
counts come from things members can edit, so the signature only shows what
they were when the page was published.

## Keys and rotation

The public keys are listed at `/.well-known/robis-proof-keys.json` on the
site (and at `/api/public/proof-keys`):

```json
{
  "issuer": "https://robis.me",
  "keys": [
    { "keyId": "0a584bf8f8588b61", "algorithm": "Ed25519", "publicKey": "<32 bytes, base64>",
      "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n...", "current": true, "notAfter": null }
  ]
}
```

A key id is the first 16 hex digits of SHA-256 over the key's 32 raw bytes.
`current` marks the key new pages are signed with; the others are retired
keys still listed so pages signed with them keep checking. A retired key may
carry `notAfter`, an ISO 8601 instant: a file signed with it that names a
later `publishedAt` fails the check with `key_retired`, so a leaked key
cannot vouch for summaries made after it was retired.

## Checking a file

On the site: `/proof/verify` takes a file (chosen or pasted) and says
whether its summary is exactly what one of the listed keys signed. It asks
the API (`POST /public/proofs/check`), which checks the signature with
`node:crypto` against the same key list.

Without Robis, in Node 18 or later (`node check.mjs proof.json`):

```js
import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
const file = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { keys } = await (await fetch(file.keys)).json();
const key = keys.find((k) => k.keyId === file.signature.keyId);
console.log(verify(null, Buffer.from(file.summary), createPublicKey(key.publicKeyPem),
  Buffer.from(file.signature.value, 'base64')) ? 'Signed by Robis' : 'No match');
```

With OpenSSL 3 (LibreSSL, as shipped with macOS, lacks `-rawin`) and `jq`:

```sh
jq -j .summary proof.json > summary.json
jq -r .signature.value proof.json | openssl base64 -d -A > summary.sig
curl -s https://robis.me/.well-known/robis-proof-keys.json \
  | jq -r '.keys[] | select(.keyId=="<keyId from the file>") | .publicKeyPem' > key.pem
openssl pkeyutl -verify -pubin -inkey key.pem -rawin -in summary.json -sigfile summary.sig
```

## Running it

- `PROOF_SIGNING_KEY` on the API: a 32 byte Ed25519 seed in base64 (or
  base64url), made with `bun run proof:key`, kept in a secret store. The
  deploy scripts write a fresh one into their env file when it has none
  (`add_missing_secrets` in `scripts/deploy/secrets.sh`). Unset,
  publishing is off: the Contribution page says it is not set up, and
  `POST /workspaces/:id/proof` answers 503 `proof_signing_off`. Pages
  already published still show and check. A malformed value stops the API
  at start-up.
- `PROOF_RETIRED_KEYS` on the API: the public keys of earlier signing keys,
  32 raw bytes in base64 each, comma separated. To rotate: run
  `bun run proof:key`, set the new seed as `PROOF_SIGNING_KEY`, and add the
  old key's public half (printed when it was made, or the `publicKey` in the
  key list) to `PROOF_RETIRED_KEYS`. An entry may end in `@` and an ISO 8601
  instant, `<key>@2027-03-01T00:00:00Z`, its `notAfter`: files naming a
  later publish time then fail. A malformed value stops the API at start-up.

### If a signing seed may have leaked

1. Make a new seed with `bun run proof:key` and set it as
   `PROOF_SIGNING_KEY`.
2. Work out the last moment the old seed was surely private (the earliest
   time it could have been copied). Add the old public key to
   `PROOF_RETIRED_KEYS` as `<key>@<that instant>`, so files it signed before
   then still check and any it might sign later, with a later date in them,
   do not. If there is no such moment, leave the old key out of the list:
   every file it signed then stops checking.
3. Deploy, and check the key list at `/.well-known/robis-proof-keys.json`
   shows the old key with its `notAfter` (or not at all).
4. Pages already published keep showing, and their downloaded files keep
   naming the old key. People who want a file under the new key publish
   again.

A forger holding a leaked seed can write any `publishedAt` they like, so
`notAfter` only helps when the leak is noticed: it limits what the key can
vouch for from then on, not what was already copied.

Rate limits: publishing, 10 an hour per person; reading a page, 120 a
minute per network before anything is looked up, then 600 a minute per page
(misses share one bucket); checking a file, 30 a minute per network; the
key list, 120 a minute per network. The web app's server reads pages for
readers, so it passes the reader's `X-Forwarded-For` on to the API, which
trusts it only from its own proxies (as for shared documents). The link
picture at `/proof/<slug>/opengraph-image` is always sent with
`X-Robots-Tag: noindex, nofollow`.
