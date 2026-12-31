import { z } from 'zod';
import { documentReviewSchema } from '../document-review.ts';
import { DOCUMENT_KINDS } from '../domain.ts';
import { DOCUMENT_DEPTH_MAX } from '../limits.ts';
import { MINUTES_STATES } from '../minutes.ts';
import {
  createDocumentSchema,
  dueDateSchema,
  moveDocumentSchema,
  updateDocumentSchema,
  uuid,
} from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { seatOwnerShape } from './seats.ts';

/** The id stays a plain string: one that is not a document is a 404, not a 400. */
export const documentParams = workspaceParams.extend({ documentId: z.string() });

/**
 * A document as the API lists it. Never its stored editing state or its
 * search copy: the content travels over the live gateway, and as text on
 * `documents.get`.
 */
export const documentShape = z.object({
  id: uuid,
  title: z.string(),
  /** Words, or a whiteboard of shapes. */
  kind: z.enum(DOCUMENT_KINDS).default('text'),
  projectId: uuid.nullable(),
  /** The document this one sits inside, or null at the top level. */
  parentId: uuid.nullable(),
  /** "Only me": listed for its writer alone, until they publish it. */
  draft: z.boolean().default(false),
  /** The seat that owns it (O1), or null. */
  ownerSeatId: uuid.nullable().default(null),
  /** Months between reviews, or null when it is not reviewed. */
  reviewMonths: z.number().int().nullable().default(null),
  /** When the current review cycle started: set, or last reviewed. */
  reviewFrom: timestamp.nullable().default(null),
  /** When someone last marked it reviewed, kept when reviewing stops. */
  reviewedAt: timestamp.nullable().default(null),
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** A document's link, as its editors see it: the page's path holds the secret. */
const documentLink = z.object({
  /** `/d/<token>`, on the web app's own address. */
  path: z.string(),
  /** Whether the page names the workspace. */
  showWorkspace: z.boolean(),
  createdAt: timestamp,
});

export const documentContracts = {
  'documents.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents',
    summary: "A workspace's documents, most recently changed first.",
    params: workspaceParams,
    response: z.object({ documents: z.array(documentShape) }),
  }),
  'documents.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents',
    summary:
      'Start a document, in the workspace or under one of its projects, and inside another document if a parent is given.',
    params: workspaceParams,
    body: createDocumentSchema,
    status: 201,
    response: z.object({ document: documentShape }),
  }),
  'documents.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId',
    summary: 'One document, with its text as it stands.',
    params: documentParams,
    response: z.object({
      document: documentShape.extend({
        text: z.string(),
        /** Anyone with its link can read it, outside the workspace too. */
        sharedByLink: z.boolean().default(false),
        /** The seat that owns it and who holds that seat today. */
        ownerSeat: seatOwnerShape,
        /** Who last marked it reviewed, while their account lasts. */
        reviewedByName: z.string().nullable().default(null),
        /**
         * The minutes it holds (O5), or null. Approved, it is read only:
         * every write to it answers 409 minutes_approved.
         */
        minutes: z
          .object({ id: uuid, meetingId: uuid, state: z.enum(MINUTES_STATES) })
          .nullable()
          .default(null),
      }),
    }),
  }),
  'documents.publish': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/publish',
    summary:
      'Publish a draft to the workspace: everyone who can read documents sees it from now on. Its writer only; once published it stays published. A draft inside another draft moves to the top level.',
    params: documentParams,
    body: z.object({}),
    response: z.object({ document: documentShape }),
  }),
  'documents.link': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/link',
    summary:
      'Whether anyone with a link can read this document, and its address. For those who may edit documents.',
    params: documentParams,
    response: z.object({ link: documentLink.nullable() }),
  }),
  'documents.share': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/link',
    summary:
      'Let anyone with the link read this document, read only, or change whether its page names the workspace. Already on, the address stays. Never for a draft or a whiteboard.',
    params: documentParams,
    body: z.object({ showWorkspace: z.boolean().optional() }),
    response: z.object({ link: documentLink }),
  }),
  'documents.renewLink': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/link/renew',
    summary:
      'Make a new link for a document already shared: the old address stops working at once.',
    params: documentParams,
    body: z.object({}),
    response: z.object({ link: documentLink }),
  }),
  'documents.unshare': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/documents/:documentId/link',
    summary: 'Stop sharing a document by link: its address answers not found at once.',
    params: documentParams,
    status: 204,
    response: null,
  }),
  'documents.links': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/document-links',
    summary:
      'Every document in the workspace anyone with a link can read, newest link first, for admins to check and turn off.',
    params: workspaceParams,
    response: z.object({
      links: z.array(
        z.object({
          documentId: uuid,
          title: z.string(),
          path: z.string(),
          showWorkspace: z.boolean(),
          createdAt: timestamp,
          /** Who made it, while their account is there. */
          createdBy: z.string().nullable(),
        }),
      ),
    }),
  }),
  'publicDocuments.read': contract({
    method: 'GET',
    path: '/public/documents/:token',
    summary:
      'A document shared by link, for anyone with the address: its title, its text as it reads now, when it last changed, and the workspace’s name if its editors chose to show it. Nothing else. Not found for any address that is not a live link.',
    params: z.object({ token: z.string() }),
    response: z.object({
      title: z.string(),
      text: z.string(),
      updatedAt: timestamp,
      workspaceName: z.string().nullable(),
    }),
  }),
  'documents.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/documents/:documentId',
    summary: 'Rename a document. Approved minutes are refused (409 minutes_approved).',
    params: documentParams,
    body: updateDocumentSchema,
    response: z.object({ document: documentShape }),
  }),
  'documents.move': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/parent',
    summary: `Put a document inside another one in the workspace, or back at the top level with null. Never inside itself or one of its own pages, and at most ${DOCUMENT_DEPTH_MAX} levels deep counting the pages it brings. Approved minutes stay where they are (409 minutes_approved).`,
    params: documentParams,
    body: moveDocumentSchema,
    response: z.object({ document: documentShape }),
  }),
  'documents.review': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/review',
    summary:
      'How often a document is reviewed, in months, or null to stop. Setting it starts the cycle now unless one is running; changing the months keeps its start. Not for a draft (409 draft_not_reviewed).',
    params: documentParams,
    body: documentReviewSchema,
    response: z.object({ document: documentShape }),
  }),
  'documents.reviewed': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/reviewed',
    summary:
      'Mark a document reviewed today: it records who and when, and starts the next cycle. Only while it has a review cycle (409 no_review_cycle).',
    params: documentParams,
    body: z.object({}),
    response: z.object({ document: documentShape }),
  }),
  'documents.reviewsMine': contract({
    method: 'GET',
    path: '/me/document-reviews',
    summary:
      'Documents whose review is due or comes up within about two weeks of your day, in every workspace you are in, soonest first: those you started, last reviewed, or own through a seat you hold that day. Only where you may mark them reviewed. An agent has none.',
    // The day comes from the browser, which knows where its day begins.
    query: z.object({ on: dueDateSchema }),
    response: z.object({
      documents: z.array(
        z.object({
          id: uuid,
          title: z.string(),
          workspaceId: uuid,
          workspaceName: z.string(),
          reviewMonths: z.number().int(),
          reviewFrom: timestamp,
          reviewedAt: timestamp.nullable(),
        }),
      ),
    }),
  }),
  'documents.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/documents/:documentId',
    summary:
      'Delete a document and its history. The pages inside it are kept, moved up to the top level. Approved minutes are never deleted (409 minutes_approved).',
    params: documentParams,
    status: 204,
    response: null,
  }),
  'documents.versions': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/versions',
    summary:
      'How a document read at moments while it changed, newest first: at most one every ten minutes, the latest fifty.',
    params: documentParams,
    response: z.object({
      versions: z.array(
        z.object({
          id: uuid,
          createdAt: timestamp,
          /** The start of it, for the list. */
          preview: z.string(),
          length: z.number().int().nonnegative(),
        }),
      ),
    }),
  }),
  'documents.keepVersion': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/versions',
    summary:
      'Keep the document as it reads now as a version, before putting another back, so that can be undone too.',
    params: documentParams,
    response: z.object({ kept: z.boolean() }),
  }),
  'documents.version': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/versions/:versionId',
    summary: 'One version of a document, whole, to read or put back.',
    params: documentParams.extend({ versionId: z.string() }),
    response: z.object({ version: z.object({ id: uuid, createdAt: timestamp, text: z.string() }) }),
  }),
  'documents.restoreVersion': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/versions/:versionId/restore',
    summary:
      'Restore this version: its words go into the document as one edit, which everyone editing sees, and are kept as a new version, after the words they replace. No version is ever removed or changed. For whoever may edit the document; refused when the document already reads so, and with 409 minutes_approved when it is approved minutes.',
    params: documentParams.extend({ versionId: z.string() }),
    response: z.object({
      /** The new version, holding the restored words: the newest of all. */
      version: z.object({ id: uuid, createdAt: timestamp }),
      /** Whether the words it replaced were kept as a version first. */
      kept: z.boolean(),
    }),
  }),
} as const;
