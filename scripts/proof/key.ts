/**
 * A new key for proof of work pages: `bun run proof:key`.
 *
 * Prints the variable to set on the API (a 32 byte Ed25519 seed) and,
 * for the record, its public half and key id. Keep the seed in a secret
 * store and never in the repository. When it is replaced, add the old
 * public key to `PROOF_RETIRED_KEYS`, so pages signed with it still check.
 */
import { randomBytes } from 'node:crypto';
import { proofKeysFrom } from '@robis/api/proof-signing';

const seed = randomBytes(32).toString('base64');
const [key] = proofKeysFrom(seed, '').known;
process.stdout.write(`PROOF_SIGNING_KEY=${seed}\n`);
process.stdout.write(`# public key ${key!.raw.toString('base64')}, key id ${key!.keyId}\n`);
