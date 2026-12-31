import { createHash } from 'node:crypto';
import { PROOF_ALGORITHM, PROOF_KEYS_PATH } from '@robis/shared';
import type { ZipEntry } from '@robis/storage';
import { type ProofKeys, signProofText } from '../proofs/signing.ts';
import type { YearbookContent } from './content.ts';
import { readingPages } from './pages.ts';
import { verifyPage } from './verify-page.ts';

/**
 * A yearbook's files (X4), from what was read: the reading pages,
 * verify.html, README.txt and yearbook.json (the same content as data),
 * then manifest.json listing each with its SHA-256, and signature.json
 * holding the Ed25519 signature over manifest.json's exact bytes, with the
 * key id and the public key that checks it. With no signing key set the
 * yearbook is still made, and signature.json says it is unsigned.
 */

export const YEARBOOK_FORMAT = 'robis-yearbook';
const SIGNATURE_FORMAT = 'robis-yearbook-signature';
const VERSION = 1;

const encoder = new TextEncoder();
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const readme = (content: YearbookContent, keys: string) => `${content.workspace.name} annual archive

Made on ${content.madeAt} (UTC) with Robis. Open index.html in any browser:
nothing here needs a network or a server.

  index.html           contents
  boards.html          every board as it ended, its columns and issues
  decisions.html       decisions, with the objections and concerns on them
  minutes.html         approved minutes, every version, hashed and signed
  events.html          sign-up events held, places taken and hours credited
  proofs.html          proof of work pages members published as listed
  contributions.html   each member's contribution record, as counts
  yearbook.json        all of the above as data
  verify.html          checks this folder, on this computer

manifest.json lists every other file with its SHA-256. signature.json
holds an Ed25519 signature over manifest.json's exact bytes, the key id
and the public key. Changing, adding or removing any file makes the check
in verify.html fail.

To check by hand:

  1. Each file's hash:   shasum -a 256 index.html   (or sha256sum)
     and compare it with that file's line in manifest.json.
  2. The signature, with OpenSSL 3: save signature.json's publicKeyPem as
     key.pem and its signature, base64 decoded, as manifest.sig, then
       openssl pkeyutl -verify -pubin -inkey key.pem -rawin \\
         -in manifest.json -sigfile manifest.sig
  3. That the key is the site's: compare the key id with the list at
     ${keys}

A yearbook carries its own public key, so the checks show its files are
as they were signed; step 3 is what shows who signed them.

Not here: direct messages, chat channels, email addresses, usernames,
private boards the person who made it was not on, who signed up for an
event, and proof of work pages their makers kept unlisted.
`;

type Signer = {
  keyId: string;
  publicKey: string;
  publicKeyPem: string;
  sign: (text: string) => string;
};

function signerOf(keys: ProofKeys): Signer | null {
  const signer = keys.signer;
  const current = keys.known.find((key) => key.current);
  if (!signer || !current) return null;
  return {
    keyId: signer.keyId,
    publicKey: current.raw.toString('base64'),
    publicKeyPem: current.key.export({ type: 'spki', format: 'pem' }).toString(),
    sign: (text) => signProofText(signer.key, text),
  };
}

/** Every file of the yearbook, in the order the zip holds them. */
export function assembleYearbook(
  content: YearbookContent,
  options: { keys: ProofKeys; issuer: string },
): ZipEntry[] {
  const keysAt = `${options.issuer}${PROOF_KEYS_PATH}`;
  const texts: Record<string, string> = {
    'README.txt': readme(content, keysAt),
    ...readingPages(content),
    'verify.html': verifyPage(content.workspace.name, options.issuer),
    'yearbook.json': `${JSON.stringify({ format: YEARBOOK_FORMAT, version: VERSION, ...content }, null, 2)}\n`,
  };
  const files = Object.keys(texts)
    .sort()
    .map((name) => ({ name, data: encoder.encode(texts[name]) }));
  const manifestText = `${JSON.stringify(
    {
      format: YEARBOOK_FORMAT,
      version: VERSION,
      workspace: content.workspace,
      madeAt: content.madeAt,
      issuer: options.issuer,
      keys: keysAt,
      files: files.map((file) => ({
        path: file.name,
        bytes: file.data.byteLength,
        sha256: sha256(file.data),
      })),
    },
    null,
    2,
  )}\n`;
  const signer = signerOf(options.keys);
  const signature = {
    format: SIGNATURE_FORMAT,
    version: VERSION,
    signs: 'manifest.json',
    algorithm: PROOF_ALGORITHM,
    keyId: signer?.keyId ?? null,
    publicKey: signer?.publicKey ?? null,
    publicKeyPem: signer?.publicKeyPem ?? null,
    signature: signer ? signer.sign(manifestText) : null,
    keys: keysAt,
  };
  return [
    { name: 'manifest.json', data: encoder.encode(manifestText) },
    { name: 'signature.json', data: encoder.encode(`${JSON.stringify(signature, null, 2)}\n`) },
    ...files,
  ];
}
