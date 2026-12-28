import { z } from 'zod';
import { CONTRIBUTION_CATEGORIES } from '../contribution.ts';
import {
  PROOF_ALGORITHM,
  PROOF_FILE_FORMAT,
  PROOF_FORMAT,
  PROOF_KEY_ID,
  PROOF_SLUG,
  PROOF_VERSION,
} from '../proofs.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Proof of work pages: publish a signed summary of your own contribution
 * record for one workspace as a public page, take it down, read it without
 * an account, list the keys that check it, and check a downloaded file.
 */

const day = z.iso.date();

/** The longest signed summary a file may carry: a real one is well under 2,000 characters. */
const PROOF_SUMMARY_MAX = 8000;

/** The summary that is signed, as `ProofSummary` describes it. */
const proofSummarySchema = z.strictObject({
  format: z.literal(PROOF_FORMAT),
  version: z.literal(PROOF_VERSION),
  issuer: z.string().max(200),
  slug: z.string().regex(PROOF_SLUG),
  person: z.strictObject({ name: z.string().max(200), username: z.string().max(64).nullable() }),
  workspace: z.strictObject({
    name: z.string().max(200),
    members: z.number().int().nonnegative(),
  }),
  period: z.strictObject({ from: day, to: day, timeZone: z.string().max(64) }),
  categories: z
    .array(
      z.strictObject({
        category: z.enum(CONTRIBUTION_CATEGORIES),
        count: z.number().int().nonnegative(),
        minutes: z.number().int().nonnegative().nullable(),
        source: z.enum(['audit_trail', 'editable']),
      }),
    )
    .max(CONTRIBUTION_CATEGORIES.length),
  publishedAt: z.iso.datetime({ offset: true }),
});

/** The file a page offers: the signed text, its signature and the key list's address. */
const proofFileSchema = z.object({
  format: z.literal(PROOF_FILE_FORMAT),
  version: z.literal(PROOF_VERSION),
  summary: z.string().min(2).max(PROOF_SUMMARY_MAX),
  signature: z.object({
    algorithm: z.literal(PROOF_ALGORITHM),
    keyId: z.string().regex(PROOF_KEY_ID),
    /** 64 bytes, standard base64. */
    value: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
  }),
  keys: z.string().max(300),
});

/** Your page in this workspace, while it is up. */
const mine = z.object({
  slug: z.string(),
  path: z.string(),
  from: day,
  to: day,
  listed: z.boolean(),
  publishedAt: timestamp,
});

const keyEntry = z.object({
  keyId: z.string().regex(PROOF_KEY_ID),
  algorithm: z.literal(PROOF_ALGORITHM),
  /** The 32 raw bytes of the public key, standard base64. */
  publicKey: z.string(),
  /** The same key as SPKI PEM, for `openssl`. */
  publicKeyPem: z.string(),
  /** Whether new pages are signed with it; retired keys are listed so older pages still check. */
  current: z.boolean(),
  /** A retired key checks only files published up to this instant; null for no end. */
  notAfter: z.string().nullable(),
});

export const proofContracts = {
  'proofs.mine': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/proof',
    summary:
      'Your own proof of work page in this workspace while it is up, or null; and whether this server can sign one (publishing is off until it has a signing key).',
    params: workspaceParams,
    response: z.object({
      page: mine.nullable(),
      signing: z.boolean(),
      /** Whether this workspace lets members publish pages (its admins decide). */
      allowed: z.boolean(),
    }),
  }),
  'proofs.publish': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/proof',
    summary:
      'Publish a signed summary of your own contribution record for a period as a public page: your name and handle, the workspace’s name, the period and each category’s count, never a title or a teammate. Stored as it is now, so the page never shows later work. Publishing again replaces your page, at a new address. 503 proof_signing_off without a signing key; 403 proof_off_here where the workspace has turned pages off; 422 proof_not_valid when the summary would not read back (a name too long).',
    params: workspaceParams,
    body: z.strictObject({
      from: day,
      to: day,
      timeZone: z.string().max(64),
      /** Whether search engines may list the page. Off unless ticked. */
      listed: z.boolean().default(false),
    }),
    status: 201,
    response: z.object({ page: mine }),
  }),
  'proofs.unpublish': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/proof',
    summary:
      'Take your page down: its address answers 410 from then on, and the summary and signature are deleted.',
    params: workspaceParams,
    response: null,
    status: 204,
  }),
  'proofs.public': contract({
    method: 'GET',
    path: '/public/proofs/:slug',
    summary:
      'A published proof of work page, for anyone with the address: the summary as it was signed, and the file to download. 404 for an address that never was a page, 410 for one taken down.',
    params: z.object({ slug: z.string() }),
    response: z.object({
      summary: proofSummarySchema,
      file: proofFileSchema,
      listed: z.boolean(),
    }),
  }),
  'proofs.keys': contract({
    method: 'GET',
    path: '/public/proof-keys',
    summary:
      'The public keys that check proof of work files, by key id: the one new pages are signed with and any retired ones still listed. Also served at /.well-known/robis-proof-keys.json.',
    response: z.object({ issuer: z.string(), keys: z.array(keyEntry) }),
  }),
  'proofs.check': contract({
    method: 'POST',
    path: '/public/proofs/check',
    summary:
      'Check a downloaded proof of work file: whether its summary is exactly what one of this server’s keys signed. Says nothing about the work beyond what the summary says. key_retired: signed by a retired key after its notAfter.',
    body: z.object({ file: z.unknown() }),
    response: z.discriminatedUnion('ok', [
      z.object({ ok: z.literal(true), keyId: z.string(), summary: proofSummarySchema }),
      z.object({
        ok: z.literal(false),
        reason: z.enum([
          'not_file',
          'not_canonical',
          'not_summary',
          'unknown_key',
          'bad_signature',
          'key_retired',
        ]),
      }),
    ]),
  }),
  'workspaces.setProofPagesEnabled': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/proof-pages-enabled',
    summary:
      'Let members publish proof of work pages naming this workspace, or not; admins and owners. Off takes every page here down (they answer 410) and refuses new ones.',
    params: workspaceParams,
    body: z.object({ enabled: z.boolean() }),
    response: z.object({ proofPagesEnabled: z.boolean() }),
  }),
} as const;
