import { z } from 'zod';
import { DOCUMENT_KINDS } from '../domain.ts';
import { DOCUMENT_DEPTH_MAX } from '../limits.ts';
import {
  createDocumentSchema,
  moveDocumentSchema,
  updateDocumentSchema,
  uuid,
} from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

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
  createdAt: timestamp,
  updatedAt: timestamp,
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
    response: z.object({ document: documentShape.extend({ text: z.string() }) }),
  }),
  'documents.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/documents/:documentId',
    summary: 'Rename a document.',
    params: documentParams,
    body: updateDocumentSchema,
    response: z.object({ document: documentShape }),
  }),
  'documents.move': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/parent',
    summary: `Put a document inside another one in the workspace, or back at the top level with null. Never inside itself or one of its own pages, and at most ${DOCUMENT_DEPTH_MAX} levels deep counting the pages it brings.`,
    params: documentParams,
    body: moveDocumentSchema,
    response: z.object({ document: documentShape }),
  }),
  'documents.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/documents/:documentId',
    summary:
      'Delete a document and its history. The pages inside it are kept, moved up to the top level.',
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
} as const;
