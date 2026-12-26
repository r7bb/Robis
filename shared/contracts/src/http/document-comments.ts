import { z } from 'zod';
import { USER_KINDS } from '../domain.ts';
import { createCommentSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Ids stay plain strings: one that is not a document or a comment is a 404, not a 400. */
const documentParams = workspaceParams.extend({ documentId: z.string() });
const commentParams = workspaceParams.extend({ commentId: z.string() });

/** A comment at the foot of a document, as the thread shows it. */
const documentComment = z.object({
  id: uuid,
  documentId: uuid,
  body: z.string(),
  createdAt: timestamp,
  /** When its author last changed its words, or null. */
  editedAt: timestamp.nullable(),
  authorId: uuid,
  authorName: z.string(),
  authorKind: z.enum(USER_KINDS),
  /** Who each `@handle` in it means among the workspace's members, by their username now. */
  mentions: z.array(z.object({ handle: z.string(), userId: uuid, username: z.string() })),
});

const following = z.object({ following: z.boolean() });

/** Comments on a document, a thread at its foot, and following one to hear of them. */
export const documentCommentContracts = {
  'documentComments.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/comments',
    summary: "A document's comments, oldest first.",
    params: documentParams,
    response: z.object({ comments: z.array(documentComment) }),
  }),
  'documentComments.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/comments',
    summary:
      'Comment on a document; you follow it from then on. Its followers and anyone it @mentions are told.',
    params: documentParams,
    body: createCommentSchema,
    status: 201,
    response: z.object({ comment: documentComment }),
  }),
  'documentComments.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/document-comments/:commentId',
    summary:
      'Change the words of your own comment on a document; it is marked as edited. Anyone it newly @mentions is told; only its author may, admins included.',
    params: commentParams,
    body: createCommentSchema,
    response: z.object({ comment: documentComment }),
  }),
  'documentComments.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/document-comments/:commentId',
    summary: "Delete your own comment on a document, or as an admin, anyone's.",
    params: commentParams,
    status: 204,
    response: null,
  }),
  'documents.following': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/documents/:documentId/follow',
    summary: 'Whether you follow this document: told of each new comment on it.',
    params: documentParams,
    response: following,
  }),
  'documents.follow': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/documents/:documentId/follow',
    summary: 'Follow a document: be told of each new comment on it.',
    params: documentParams,
    response: following,
  }),
  'documents.unfollow': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/documents/:documentId/follow',
    summary: 'Stop following a document.',
    params: documentParams,
    response: following,
  }),
} as const;
