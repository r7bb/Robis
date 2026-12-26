import { PUBLIC_PAGE_TOKEN } from './releases.ts';

/**
 * Sharing a document by link, and keeping a draft to yourself: the rules
 * both the API and the web app read, kept here so they cannot drift.
 */

/** The web page a shared document is read at, for its link's token. */
export const documentLinkPath = (token: string): string => `/d/${token}`;

/** A link's token has one shape (256 random bits, base64url): anything else is not found, unasked. */
export const isDocumentLinkToken = (token: string): boolean => PUBLIC_PAGE_TOKEN.test(token);

/** Why a document cannot be shared by link. */
export type ShareRefusal = 'draft' | 'whiteboard';

/**
 * Why this document cannot go on a link, or null when it can. A draft is
 * its writer's alone, so it is published to the workspace before anyone
 * outside it reads it; a whiteboard has no text to show.
 */
export function shareRefusal(document: { kind: string; draft: boolean }): ShareRefusal | null {
  if (document.draft) return 'draft';
  if (document.kind !== 'text') return 'whiteboard';
  return null;
}

/**
 * Whether a document may sit inside a parent, as far as drafts go: a page
 * inside a draft is a draft too, since nobody else can see where it sits.
 * A draft may sit inside a published document.
 */
export function draftNestingAllowed(
  child: { draft: boolean },
  parent: { draft: boolean },
): boolean {
  return child.draft || !parent.draft;
}

/**
 * Where a draft goes when its writer publishes it: where it is, unless it
 * sits inside another of their drafts, which nobody else can see; then the
 * top level.
 */
export function parentOnPublish(parent: { id: string; draft: boolean } | null): string | null {
  return parent && !parent.draft ? parent.id : null;
}
