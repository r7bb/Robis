import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import {
  IDEA_DETAILS_MAX,
  IDEA_EMAIL_IN_WORDS,
  IDEA_STATES,
  IDEA_TITLE_MAX,
  IDEA_VOTER_PASS,
} from '../ideas.ts';
import { cleanPublicText, hasMailAddress } from '../releases.ts';
import { REQUEST_EMAIL_MAX } from '../request-forms.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * A board's public feedback page (see `ideas.ts`). Its admins turn it
 * on, take a new link or turn it off; its members read the ideas sent,
 * show them on the page or hide them, and link them to issues. Anyone with
 * the link reads the ideas shown, posts one and votes. Ids in paths stay
 * plain strings: one that is not here is a 404.
 */

const projectParams = workspaceParams.extend({ projectId: z.string() });
const ideaParams = projectParams.extend({ ideaId: z.string() });
const tokenParams = z.object({ token: z.string() });
const publicIdeaParams = tokenParams.extend({ ideaId: z.string() });

/** The page as its admins see it: whether it is on, and its address. */
const adminPage = z.object({
  enabled: z.boolean(),
  /** The page on the web app, `/f/<token>`: the token is the secret. */
  path: z.string(),
  createdAt: timestamp,
});

const pageAnswer = z.object({ page: adminPage });

/** An idea as the team sees it. */
const memberIdea = z.object({
  id: uuid,
  title: z.string(),
  details: z.string(),
  /** The address the person left for updates: shown to the workspace's admins only, else null. */
  email: z.string().nullable(),
  /** Whether they left one, for everyone who reads the list. */
  hasEmail: z.boolean(),
  state: z.enum(IDEA_STATES),
  votes: z.number().int(),
  /** Votes it took in the last 24 hours, so a sudden rush stands out. */
  votesLastDay: z.number().int(),
  /** The issue it is linked to, while that issue is still on a board. */
  issue: z
    .object({ id: uuid, key: z.string(), title: z.string(), status: z.enum(ISSUE_STATUSES) })
    .nullable(),
  shipped: z.boolean(),
  createdAt: timestamp,
});
export type MemberIdea = z.infer<typeof memberIdea>;

/** An idea as anyone with the page's link sees it: only what its sender wrote, and its votes. */
const publicIdea = z.object({
  id: uuid,
  title: z.string(),
  details: z.string(),
  votes: z.number().int(),
  shipped: z.boolean(),
  createdAt: timestamp,
});

/** Text a person typed on one line, without hidden characters. */
const oneLine = (text: string) => cleanPublicText(text).replace(/\s*\n+\s*/g, ' ');

const ideaTitle = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(1, 'Give your idea a title')
      .max(IDEA_TITLE_MAX, `Keep the title to ${IDEA_TITLE_MAX} characters`),
  );

const ideaDetails = z
  .string()
  .transform(cleanPublicText)
  .pipe(z.string().max(IDEA_DETAILS_MAX, `Keep the details to ${IDEA_DETAILS_MAX} characters`));

const ideaBody = z
  .object({
    title: ideaTitle,
    details: ideaDetails.optional(),
    /** Only to tell them about it: kept with the idea, shown to the workspace's admins, nowhere else. */
    email: z.string().trim().pipe(z.email().max(REQUEST_EMAIL_MAX)).optional(),
    /** Left empty by people; a script that fills every field fills it too (see request forms). */
    website: z.string().max(500).optional(),
    /** When the page was loaded, in milliseconds since 1970, as the server gave it. */
    startedAt: z.number().int(),
  })
  // An address in the words would go on to the issue and, once shown, the
  // page: the email box keeps it with the idea alone.
  .superRefine((body, context) => {
    for (const field of ['title', 'details'] as const) {
      if (hasMailAddress(body[field] ?? '')) {
        context.addIssue({ code: 'custom', path: [field], message: IDEA_EMAIL_IN_WORDS });
      }
    }
  });

/** A page of the team's list: after the idea a cursor names, else from the newest. */
const listQuery = z.object({ cursor: z.string().max(100).optional() });

export const ideaContracts = {
  'ideas.page': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-page',
    summary:
      "A board's public feedback page, for its admins: whether it is on and its address, or null before it was first turned on; and the address of the workspace's What’s new widget, or null while its public changelog is off. While the board's triage is off or it is archived, the page is closed whatever this says.",
    params: projectParams,
    response: z.object({ page: adminPage.nullable(), widgetPath: z.string().nullable() }),
  }),
  'ideas.enable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-page/enable',
    summary:
      'Turn the feedback page on. The first time makes its address; after that, the address it had works again.',
    params: projectParams,
    body: z.object({}),
    response: pageAnswer,
  }),
  'ideas.disable': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-page/disable',
    summary: 'Turn the feedback page off: its address answers not found until it is on again.',
    params: projectParams,
    body: z.object({}),
    response: pageAnswer,
  }),
  'ideas.rotate': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-page/rotate',
    summary: 'Give the feedback page a new address. The old one stops working at once.',
    params: projectParams,
    body: z.object({}),
    response: pageAnswer,
  }),
  'ideas.ideas': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-ideas',
    summary:
      "The ideas sent through a board's feedback page, newest first whatever their votes, a page at a time with a cursor for the next, each with its votes (all, and in the last 24 hours) and the issue it is linked to. The address someone left is shown to the workspace's admins only.",
    params: projectParams,
    query: listQuery,
    response: z.object({ ideas: z.array(memberIdea), nextCursor: z.string().nullable() }),
  }),
  'ideas.updateIdea': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-ideas/:ideaId',
    summary:
      'Show an idea on the public page or hide it, change the words the page shows, or link it to an issue by its key (null unlinks). Shown only as plain text, without web or mail addresses; once its issue is done, the page says it has shipped.',
    params: ideaParams,
    body: z
      .object({
        state: z.enum(['public', 'hidden']),
        title: ideaTitle,
        details: ideaDetails,
        issueKey: z.string().max(30).nullable(),
      })
      .partial()
      .refine((body) => Object.keys(body).length > 0, { message: 'Change something' }),
    response: z.object({ idea: memberIdea }),
  }),
  'ideas.deleteIdea': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/projects/:projectId/feedback-ideas/:ideaId',
    summary:
      'Delete an idea for good, with its votes and the address left with it. The issue it filed stays.',
    params: ideaParams,
    response: null,
  }),
  'ideas.forgetEmail': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/feedback-emails/forget',
    summary:
      'Remove an email address from every idea in the workspace that has it, for someone who asks: the ideas stay, without it. Says how many had it.',
    params: workspaceParams,
    body: z.object({ email: z.string().trim().min(1).max(REQUEST_EMAIL_MAX) }),
    response: z.object({ cleared: z.number().int() }),
  }),
  'ideas.public': contract({
    method: 'GET',
    path: '/public/feedback/:token',
    summary:
      'A feedback page, for anyone with its address: the names of its board and workspace, and the ideas its team chose to show with their votes, nothing more. Not found for any address that is not a page that is on.',
    params: tokenParams,
    response: z.object({
      projectName: z.string(),
      workspaceName: z.string(),
      ideas: z.array(publicIdea),
    }),
  }),
  'ideas.post': contract({
    method: 'POST',
    path: '/public/feedback/:token/ideas',
    summary:
      "Post an idea, without an account: it waits in the board's triage and is not shown on the page until a member shows it. Always 201 with the same answer once accepted, even for one taken for a script's, which is not kept. 404 for any address that is not a page that is on; 429 past the limits.",
    params: tokenParams,
    body: ideaBody,
    status: 201,
    response: z.object({ ok: z.literal(true) }),
  }),
  'ideas.pass': contract({
    method: 'POST',
    path: '/public/feedback/:token/voter-pass',
    summary:
      "A voting pass for this browser: signed by the API, naming the page, good for votes from a few seconds after it is made until a day after. Send the last pass this browser had to keep its voter, so it stays one voter. 404 for any address that is not a page that is on; 429 past one network's limit.",
    params: tokenParams,
    body: z.object({ previous: z.string().max(100).optional() }),
    response: z.object({ pass: z.string() }),
  }),
  'ideas.vote': contract({
    method: 'POST',
    path: '/public/feedback/:token/ideas/:ideaId/vote',
    summary:
      "Vote for an idea on the page, or take the vote back, with a pass from this page (`ideas.pass`). One vote per pass's voter, kept only as a salted hash. Says the idea's votes now and whether this browser's is among them. 403 for a pass that is not this page's, too new or over a day old; 404, the same for a page and an idea that are not there; 429 once an idea or the page has had many new votes in the hour.",
    params: publicIdeaParams,
    body: z.object({
      pass: z.string().regex(IDEA_VOTER_PASS, 'Not a voting pass'),
      vote: z.boolean(),
    }),
    response: z.object({ votes: z.number().int(), voted: z.boolean() }),
  }),
} as const;
