import { z } from 'zod';
import { cleanPublicText } from '../releases.ts';
import {
  REQUEST_DETAILS_MAX,
  REQUEST_EMAIL_MAX,
  REQUEST_FORM_INTRO_MAX,
  REQUEST_FORM_TITLE_MAX,
  REQUEST_TITLE_MAX,
} from '../request-forms.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A project's public request form (see `request-forms.ts`). Its admins turn
 * it on, word it, take a new link or turn it off; anyone with the link reads
 * its words and sends a request, which waits in the project's triage. Ids in
 * paths stay plain strings: one that is not here is a 404.
 */

const projectParams = workspaceParams.extend({ projectId: z.string() });
const tokenParams = z.object({ token: z.string() });

/** The form as its admins see it: its words, whether it is on, and its address. */
const adminForm = z.object({
  enabled: z.boolean(),
  title: z.string(),
  intro: z.string(),
  /** The page on the web app, `/r/<token>`: the token is the secret. */
  path: z.string(),
  createdAt: timestamp,
});

const formAnswer = z.object({ form: adminForm });

/** Text a person typed on one line, without hidden characters. */
const oneLine = (text: string) => cleanPublicText(text).replace(/\s*\n+\s*/g, ' ');

const requestBody = z.object({
  title: z
    .string()
    .transform(oneLine)
    .pipe(
      z
        .string()
        .min(1, 'Give your request a title')
        .max(REQUEST_TITLE_MAX, `Keep the title to ${REQUEST_TITLE_MAX} characters`),
    ),
  details: z
    .string()
    .transform(cleanPublicText)
    .pipe(
      z.string().max(REQUEST_DETAILS_MAX, `Keep the details to ${REQUEST_DETAILS_MAX} characters`),
    )
    .optional(),
  /** Only to reply to: kept in the issue's description, nowhere else. */
  email: z.string().trim().pipe(z.email().max(REQUEST_EMAIL_MAX)).optional(),
  /**
   * Left empty by people: the page hides it from them and from screen
   * readers. A script that fills every field fills it too, and its request
   * is answered as usual and not kept. No length limit of its own (the body
   * limit still applies).
   */
  website: z.string().optional(),
  /** When the page was loaded, in milliseconds since 1970, as the server gave it. */
  startedAt: z.number().int(),
});

export const requestFormContracts = {
  'requestForms.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/request-form',
    summary:
      "A project's public request form, for its admins: its words, whether it is on and its address, or null before it was first turned on. While the project's triage is off or it is archived, the form is closed whatever this says.",
    params: projectParams,
    response: z.object({ form: adminForm.nullable() }),
  }),
  'requestForms.enable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/request-form/enable',
    summary:
      'Turn the request form on. The first time makes its address; after that, the address it had works again.',
    params: projectParams,
    body: z.object({}),
    response: formAnswer,
  }),
  'requestForms.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/projects/:projectId/request-form',
    summary:
      "Change the form's title or the few lines above it: plain text, no web or mail addresses.",
    params: projectParams,
    body: z
      .object({
        title: z.string().max(REQUEST_FORM_TITLE_MAX * 2),
        intro: z.string().max(REQUEST_FORM_INTRO_MAX * 2),
      })
      .partial()
      .refine((body) => body.title !== undefined || body.intro !== undefined, {
        message: 'Change the title or the intro',
      }),
    response: formAnswer,
  }),
  'requestForms.disable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/request-form/disable',
    summary: 'Turn the request form off: its address answers not found until it is on again.',
    params: projectParams,
    body: z.object({}),
    response: formAnswer,
  }),
  'requestForms.rotate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/request-form/rotate',
    summary: 'Give the form a new address. The old one stops working at once.',
    params: projectParams,
    body: z.object({}),
    response: formAnswer,
  }),
  'requestForms.public': contract({
    method: 'GET',
    path: '/public/request-forms/:token',
    summary:
      'A request form, for anyone with its address: its title and intro, and the names of its project and workspace, nothing more. Not found for any address that is not a form that is on.',
    params: tokenParams,
    response: z.object({
      title: z.string(),
      intro: z.string(),
      projectName: z.string(),
      workspaceName: z.string(),
    }),
  }),
  'requestForms.send': contract({
    method: 'POST',
    path: '/public/request-forms/:token',
    summary:
      "Send a request through a form, without an account: it waits in the project's triage. Always 201 with the same answer once accepted, even for a request taken for a script's, which is not kept. 404 for any address that is not a form that is on; 429 past the limits.",
    params: tokenParams,
    body: requestBody,
    status: 201,
    response: z.object({ ok: z.literal(true) }),
  }),
} as const;
