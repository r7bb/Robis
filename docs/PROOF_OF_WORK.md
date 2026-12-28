# Proof of work pages

A person can publish a signed summary of their own contribution record for
one workspace as a public page they own, to use as a link on a CV or an
application. This page says what the page shows, how its signature works,
how anyone can check it, and how to run it.

## What a page shows

- The person's name and username, the workspace's name and the period.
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
  never later work.
- **One page per person per workspace**: publishing again takes the old page
  down and puts up a new one at a new address.
- **Take down**: at any time, from the same place. The address then answers
  410 Gone (the web page answers not found), and the summary and signature
  are deleted; only a tombstone (address, period, dates) is kept.
- **Leaving the workspace, or being removed**, takes the page down the same way.
- **Deleting the account** deletes every page the person published,
  tombstones included. **Removing the workspace** deletes its pages.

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
{"categories":[{"category":"finished","count":12,"minutes":null,"source":"audit_trail"}],"format":"robis-proof","issuer":"https://robis.me","period":{"from":"2026-11-01","timeZone":"Europe/London","to":"2026-11-30"},"person":{"name":"Ada Lovelace","username":"ada"},"publishedAt":"2026-12-01T09:00:00.000Z","slug":"AAAAAAAAAAAAAAAAAAAAAA","version":1,"workspace":{"name":"Course team 4"}}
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
      "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n...", "current": true }
  ]
}
```

A key id is the first 16 hex digits of SHA-256 over the key's 32 raw bytes.
`current` marks the key new pages are signed with; the others are retired
keys still listed so pages signed with them keep checking.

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
  base64url), made with `bun run proof:key`, kept in a secret store. Unset,
  publishing is off: the Contribution page says it is not set up, and
  `POST /workspaces/:id/proof` answers 503 `proof_signing_off`. Pages
  already published still show and check. A malformed value stops the API
  at start-up.
- `PROOF_RETIRED_KEYS` on the API: the public keys of earlier signing keys,
  32 raw bytes in base64 each, comma separated. To rotate: run
  `bun run proof:key`, set the new seed as `PROOF_SIGNING_KEY`, and add the
  old key's public half (printed when it was made, or the `publicKey` in the
  key list) to `PROOF_RETIRED_KEYS`. A malformed value stops the API at
  start-up. If a seed may have leaked, rotate and leave its public key out
  of the list: pages signed with it then no longer check.

Rate limits: publishing, 10 an hour per person; reading a page, 600 a
minute per page (misses share one bucket); checking a file, 30 a minute per
network; the key list, 120 a minute per network.
