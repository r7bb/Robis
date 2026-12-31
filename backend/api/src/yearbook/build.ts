import type { Database } from '@robis/database';
import { writeZip } from '@robis/storage';
import type { ProofKeys } from '../proofs/signing.ts';
import { assembleYearbook } from './assemble.ts';
import { readYearbook } from './read.ts';

/**
 * One yearbook (X4) as zip bytes: read for the admin who asked, written
 * out as pages, listed, signed and zipped flat, so unzipping gives the
 * folder verify.html checks.
 */

/** Signing and where its keys are listed, as the API has them. */
export type YearbookSigning = { keys: ProofKeys; issuer: string };

/** Whatever a yearbook counts, it is text: past this it is refused rather than held in memory. */
const MAX_YEARBOOK_BYTES = 64 * 1024 * 1024;

export class YearbookTooLarge extends Error {}

export async function buildYearbook(
  db: Database,
  workspaceId: string,
  viewerId: string,
  signing: YearbookSigning,
  now = new Date(),
) {
  const content = await readYearbook(db, workspaceId, viewerId, now);
  const entries = assembleYearbook(content, signing);
  const total = entries.reduce((sum, entry) => sum + entry.data.byteLength, 0);
  if (total > MAX_YEARBOOK_BYTES) {
    throw new YearbookTooLarge(
      `The annual archive passed ${MAX_YEARBOOK_BYTES / 1024 / 1024} MB, the most one can hold.`,
    );
  }
  const counts = {
    boards: content.boards.length,
    decisions: content.decisions.length,
    minutes: content.minutes.length,
    events: content.events.length,
    proofs: content.proofs.length,
    contributions: content.contributions.length,
  };
  return { bytes: writeZip(entries, now), counts };
}
