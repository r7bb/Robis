import { createHash } from 'node:crypto';
import { type MinutesSigned, minutesStatement } from '@robis/shared';
import {
  checkProofText,
  type ProofCheck,
  type ProofKeys,
  signProofText,
} from '../proofs/signing.ts';

/**
 * Hashing and signing approved minutes (O5), with the keys proof of work
 * pages use: Ed25519 over `minutesStatement`, so anyone with the text and
 * the listed public keys can check it without asking Robis. With no
 * signing key set, minutes are still approved and hashed, and say they
 * are unsigned.
 */

/** SHA-256, in hex, of the exact text. */
export function minutesContentHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The signature and the key that made it, or null when no key is set. */
export function signMinutes(
  keys: ProofKeys,
  signed: MinutesSigned,
): { signature: string; keyId: string } | null {
  if (!keys.signer) return null;
  return {
    signature: signProofText(keys.signer.key, minutesStatement(signed)),
    keyId: keys.signer.keyId,
  };
}

/** Whether a signature holds for what it says it signed, and why not when it does not. */
export function minutesSignatureCheck(
  keys: ProofKeys,
  signed: MinutesSigned,
  signature: { signature: string; keyId: string },
): ProofCheck {
  return checkProofText(
    keys,
    minutesStatement(signed),
    signature.keyId,
    signature.signature,
    signed.approvedAt,
  );
}
