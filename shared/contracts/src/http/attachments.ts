import { z } from 'zod';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** Ids stay plain strings: one that is not an attachment is a 404, not a 400. */
const issueParams = workspaceParams.extend({ issueId: z.string() });

/**
 * An image, a PDF, a text file or a voice note on an issue or a comment;
 * `url` is the members-only route that serves it. An image has its size in
 * pixels; any other file has the name it downloads under instead.
 */
const attachment = z.object({
  id: uuid,
  issueId: uuid,
  commentId: uuid.nullable(),
  uploaderId: uuid.nullable(),
  contentType: z.string(),
  bytes: z.number().int(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  name: z.string().nullable(),
  createdAt: timestamp,
  url: z.string(),
});

export const attachmentContracts = {
  'attachments.upload': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/attachments',
    summary:
      "Add an image, a PDF, a text file (.txt, .log, .csv, .md) or a voice note (WebM, MP4 or Ogg sound, up to 8 MB) to an issue, or to one of its comments, within the workspace's storage limit. An image is re-encoded and a PDF rewritten, both without their metadata; a PDF also loses its scripts, actions other than links, and embedded files; a text file is kept as it came once it is shown to be UTF-8 text; a voice note is kept as it came once its first bytes show it is sound. `name` is the file name a PDF, text file or voice note downloads under.",
    params: issueParams,
    query: z.object({ commentId: z.string().optional(), name: z.string().max(500).optional() }),
    rawBody:
      'image/*, application/pdf, text/plain, text/csv, text/markdown, audio/webm, audio/mp4 or audio/ogg',
    status: 201,
    response: z.object({ attachment }),
  }),
  'attachments.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/attachments',
    summary: "An issue's images and PDFs, its comments' included.",
    params: issueParams,
    response: z.object({ attachments: z.array(attachment) }),
  }),
  'attachments.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/attachments/:attachmentId',
    summary: 'Remove an image or PDF you added, or as an admin, any.',
    params: workspaceParams.extend({ attachmentId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
