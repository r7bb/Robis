import { z } from 'zod';
import {
  DOCUMENT_TEMPLATE_DESCRIPTION_MAX,
  DOCUMENT_TEMPLATE_NAME_MAX,
} from '../document-templates.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { documentParams, documentShape } from './documents.ts';

/**
 * Document templates: the words a new text document starts with (headings
 * to fill in, questions to answer), kept for the workspace under a name.
 * Whoever may start documents makes and uses them; whoever made one, or an
 * admin, changes or removes it. Text documents only: a whiteboard is shapes,
 * not words.
 */

/** Templates a workspace keeps at most. */
export const DOCUMENT_TEMPLATES_MAX = 50;
/** The most text a template holds, in characters. */
export const DOCUMENT_TEMPLATE_TEXT_MAX = 50_000;

const templateParams = workspaceParams.extend({ templateId: z.string() });

const name = z.string().trim().min(1).max(DOCUMENT_TEMPLATE_NAME_MAX);
const description = z.string().trim().max(DOCUMENT_TEMPLATE_DESCRIPTION_MAX).nullable();

const template = z.object({
  id: uuid,
  name: z.string(),
  description: z.string().nullable(),
  /** The text a document made from it starts with. */
  content: z.string(),
  createdBy: uuid.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const documentTemplateContracts = {
  'documentTemplates.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/document-templates',
    summary: 'The workspace’s document templates, by name.',
    params: workspaceParams,
    response: z.object({ templates: z.array(template) }),
  }),
  'documentTemplates.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/document-templates',
    summary: 'Keep a template: a name, a line on what it is for, and the text to start from.',
    params: workspaceParams,
    body: z.object({
      name,
      description: description.optional(),
      content: z.string().max(DOCUMENT_TEMPLATE_TEXT_MAX).default(''),
    }),
    status: 201,
    response: z.object({ template }),
  }),
  'documentTemplates.save': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/documents/:documentId/template',
    summary: 'Keep a text document’s words as they read now as a template, under a name.',
    params: documentParams,
    body: z.object({ name, description: description.optional() }),
    status: 201,
    response: z.object({ template }),
  }),
  'documentTemplates.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/document-templates/:templateId',
    summary:
      'Change a template’s name, line or text; documents already made from it stay as they are.',
    params: templateParams,
    body: z
      .object({
        name,
        description,
        content: z.string().max(DOCUMENT_TEMPLATE_TEXT_MAX),
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' }),
    response: z.object({ template }),
  }),
  'documentTemplates.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/document-templates/:templateId',
    summary: 'Remove a template; documents made from it stay as they are.',
    params: templateParams,
    status: 204,
    response: null,
  }),
  'documentTemplates.start': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/document-templates/:templateId/documents',
    summary:
      'Start a text document from a template, with its words already in it: titled as the template unless a title is given, and inside another document if a parent is given.',
    params: templateParams,
    body: z.object({
      title: z.string().trim().min(1).max(200).optional(),
      parentId: uuid.nullable().optional(),
      /** "Only me": a draft, seen by its writer alone until they publish it. */
      draft: z.boolean().optional(),
    }),
    status: 201,
    response: z.object({ document: documentShape }),
  }),
} as const;
