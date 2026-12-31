import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { uuid } from '../schemas.ts';
import {
  SKILL_BOARDS,
  SKILL_DESCRIPTION_MAX,
  SKILL_LEVELS,
  SKILL_NAME_MAX,
  SKILLS_MAX,
} from '../skills-matrix.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * The board skills matrix (organization mode): the skills a board needs,
 * kept by owners and admins (`seat:manage`), and each member's rating of
 * themselves against each, read by every member (`reimbursement:file`),
 * never a guest or an agent. Nobody rates anyone else: a rating is always
 * the caller's own. Ids in paths stay plain strings: one that is not here
 * is a 404.
 */

const skillParams = workspaceParams.extend({ skillId: z.string() });

/** A name as written, on one line, trimmed and without hidden marks. */
const name = z
  .string()
  .trim()
  .min(1, 'Name the skill')
  .max(SKILL_NAME_MAX, `Keep it to ${SKILL_NAME_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, 'Name the skill'));

/** A short description, or null: blank reads as none. */
const description = z
  .string()
  .max(SKILL_DESCRIPTION_MAX, `Keep it to ${SKILL_DESCRIPTION_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).replace(/\s+/g, ' ').trim() || null)
  .nullable();

const level = z.literal([...SKILL_LEVELS]);

const cover = z.object({
  strong: z.number().int(),
  some: z.number().int(),
  none: z.number().int(),
  unrated: z.number().int(),
});

const skill = z.object({
  id: uuid,
  name: z.string(),
  description: z.string().nullable(),
});

const person = z.object({
  userId: uuid,
  name: z.string(),
  /** Whether they hold a voting seat today. */
  votingSeat: z.boolean(),
  /** Their own ratings; a skill they have not rated is left out. */
  ratings: z.array(z.object({ skillId: uuid, level })),
});

const newSkill = z.object({ name, description: description.optional() });

export const skillsMatrixContracts = {
  'skills.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/skills',
    summary:
      'The skills matrix: the list of skills in order, each with its cover, and every member today by name with their own ratings.',
    params: workspaceParams,
    response: z.object({
      skills: z.array(
        skill.extend({
          /** How the people `board` names rate themselves on it. */
          cover,
          /** Nobody `board` names rates themselves Strong. */
          thin: z.boolean(),
        }),
      ),
      people: z.array(person),
      /** Whom cover is counted among: voting seat holders today, or everyone when nobody holds one. */
      board: z.enum(SKILL_BOARDS),
      /** Your own user id, to find your line. */
      mine: uuid,
      /** Whether you may change the list of skills (owners and admins). */
      canManage: z.boolean(),
    }),
  }),
  'skills.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/skills',
    summary: `Add a skill to the list, with a short description if wanted. At most ${SKILLS_MAX}; a name already on it is refused.`,
    params: workspaceParams,
    body: newSkill,
    status: 201,
    response: z.object({ skill }),
  }),
  'skills.addMany': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/skills/batch',
    summary: `Add several skills at once, as from a template: those already on the list are passed over, and no more are added than the ${SKILLS_MAX} the list holds.`,
    params: workspaceParams,
    body: z.object({ skills: z.array(newSkill).min(1).max(SKILLS_MAX) }),
    response: z.object({ added: z.number().int() }),
  }),
  'skills.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/skills/:skillId',
    summary: 'Change a skill’s name or description; everyone’s ratings stay with it.',
    params: skillParams,
    body: z
      .object({ name, description })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: z.object({ skill }),
  }),
  'skills.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/skills/:skillId',
    summary: 'Take a skill off the list, and everyone’s ratings of it with it.',
    params: skillParams,
    response: null,
  }),
  'skills.rate': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/skills/:skillId/rating',
    summary:
      'Rate yourself on a skill: 0 None, 1 Some or 2 Strong, or null to take your rating off. Only ever your own.',
    params: skillParams,
    body: z.object({ level: level.nullable() }),
    response: z.object({ level: level.nullable() }),
  }),
} as const;
