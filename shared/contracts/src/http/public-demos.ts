import { z } from 'zod';
import { DEMO_WORKSPACE } from '../demo-workspace.ts';
import { contract } from './contract.ts';
import { planDraftSchema } from './plans.ts';

/**
 * Two models a visitor can try from the landing page without an account:
 * the duplicate finder, over a fixed sample of issues, and the project
 * planner, from a short description. Both read only what is sent and the
 * sample below, never a workspace, and neither keeps anything. Both are
 * advisory, like every answer from the ML service.
 */

/** The longest title a visitor may try: a little under a real title's 200. */
export const DEMO_TITLE_MAX = 140;
/** The longest description a visitor may plan from. */
export const DEMO_DESCRIPTION_MAX = 600;
/** At most this many possible duplicates come back, as the composer shows. */
export const PUBLIC_SIMILAR_SHOWN = 3;

/** Which representation answered: sentence embeddings, or word TF-IDF where those are missing. */
export const PUBLIC_SIMILAR_MODELS = ['embeddings', 'words'] as const;
export type PublicSimilarModel = (typeof PUBLIC_SIMILAR_MODELS)[number];

export type PublicSampleIssue = { id: string; title: string; board: string };

/** The ten titles `scripts/db/seed.ts` gives the seeded engineering board. */
const SEEDED_TITLES = [
  'Fix OAuth refresh-token bug',
  'Reproduce Safari authentication issue',
  'Search across issues and documents',
  'Keyboard shortcuts for the board',
  'Billing settings page',
  'Dark mode',
  'Rate limit the auth endpoints',
  'Audit log retention policy',
  'Cursor pagination for issue lists',
  'Session cleanup job',
] as const;

/**
 * The fixed sample the public duplicate finder searches: the demo
 * workspace's board and the seeded engineering board, titles only. Made up
 * for demos, so nothing in it is anyone's, and the same for every visitor.
 */
export const PUBLIC_SAMPLE_ISSUES: readonly PublicSampleIssue[] = [
  ...DEMO_WORKSPACE.issues.map((issue) => ({ title: issue.title, board: DEMO_WORKSPACE.project })),
  ...SEEDED_TITLES.map((title) => ({ title, board: 'Engineering' })),
].map((issue, index) => ({ id: `sample-${String(index + 1).padStart(2, '0')}`, ...issue }));

/**
 * No control or formatting characters (a reversed direction, a zero width
 * space), no line or paragraph separators and no lone half of a surrogate
 * pair: what a visitor types may come back on the page, and must read as
 * what it is.
 */
const ONE_LINE = /^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*$/u;
/** The same, but line breaks and tabs are allowed in a description. */
const PLAIN_TEXT = /^(?:[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]|[\n\r\t])*$/u;

const similarBody = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(DEMO_TITLE_MAX)
    .regex(ONE_LINE, 'a title is one line of text'),
});

const similarAnswer = z.object({
  /** At most three, best first, each with its cosine score from 0 to 1. */
  similar: z
    .array(z.object({ id: z.string(), title: z.string(), score: z.number().min(0).max(1) }))
    .max(PUBLIC_SIMILAR_SHOWN),
  /** The score a match must reach to be shown, as the composer uses it. */
  threshold: z.number().min(0).max(1),
  model: z.enum(PUBLIC_SIMILAR_MODELS),
  /** How many sample issues were searched. */
  sampleSize: z.number().int().nonnegative(),
});

const planBody = z.strictObject({
  description: z
    .string()
    .trim()
    .min(1)
    .max(DEMO_DESCRIPTION_MAX)
    .regex(PLAIN_TEXT, 'a description is plain text'),
});

const draftTask = planDraftSchema.shape.tasks.element;

/** A draft as the signed-in planner gives it, with nobody assigned and nothing added by hand. */
const publicPlan = planDraftSchema.extend({
  tasks: z.array(draftTask.omit({ assigneeId: true, extra: true })),
});

export type PublicSimilarAnswer = z.infer<typeof similarAnswer>;
export type PublicPlan = z.infer<typeof publicPlan>;

export const publicDemoContracts = {
  'public.similar': contract({
    method: 'POST',
    path: '/public/similar',
    summary:
      'Try the duplicate finder without an account: the issues from a fixed public sample that a title may repeat, with their scores and the threshold. Reads no workspace and keeps nothing; 503 when the model is not answering.',
    body: similarBody,
    response: similarAnswer,
  }),
  'public.plan': contract({
    method: 'POST',
    path: '/public/plan',
    summary:
      'Try the project planner without an account: a draft plan from a short description, with its tasks, what waits for what, the critical path and the questions it would ask. Files nothing and keeps nothing; 503 when the model is not answering.',
    body: planBody,
    response: publicPlan,
  }),
} as const;
