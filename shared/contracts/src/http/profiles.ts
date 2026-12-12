import { z } from 'zod';
import { USER_KINDS } from '../domain.ts';
import {
  PROFILE_BIO_MAX_LENGTH,
  PROFILE_INTRO_MAX_LENGTH,
  PROFILE_LINKS_MAX,
  PROFILE_PLACE_MAX_LENGTH,
  PROFILE_PRONOUNS_MAX_LENGTH,
  PROFILE_TITLE_MAX_LENGTH,
  PROFILE_WEBSITE_MAX_LENGTH,
  WORKING_ON_MAX_LENGTH,
} from '../limits.ts';
import { ROLES } from '../rbac.ts';
import { uuid } from '../schemas.ts';
import { avatar, userStatus, workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { activityEvent } from './workspaces.ts';

/**
 * Profiles (B2), inside a workspace only: a person as this team knows them.
 * Anyone who is not a member of the workspace, or asks after someone who
 * is not, gets 404. Activity is only what the viewer's role may read.
 */

const personParams = workspaceParams.extend({ userId: z.string() });

/** Empty means none: a cleared field is stored as nothing, not as "". */
const optionalLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable();

/** One line: line breaks and runs of spaces become single spaces. */
const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .transform((value) => (value === '' ? null : value))
    .nullable();

/**
 * "robis.me" or "https://robis.me": stored with its scheme. A colon before
 * digits is a port ("example.com:8080"), not a scheme, so that gets https too.
 */
function withScheme(address: string): string {
  return /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(address) ? address : `https://${address}`;
}

/** A web page someone can be found at: http or https, a host with a dot in it. */
function isWebAddress(address: string): boolean {
  try {
    const url = new URL(address);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname.includes('.') &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** A website: a web address only, so a profile never links anywhere but a web page. */
const website = z
  .string()
  .trim()
  .max(PROFILE_WEBSITE_MAX_LENGTH)
  .transform((value) => (value === '' ? null : withScheme(value)))
  .refine((value) => value === null || isWebAddress(value), {
    message: 'A website is a web address, such as https://example.com',
  })
  // Kept as the parser reads it, so what is stored is what was checked.
  .transform((value) => (value === null ? null : new URL(value).href))
  .nullable();

/**
 * More places to find someone (their GitHub, LinkedIn, a portfolio), up to
 * four: each a web address as the website is, blanks dropped, the same one
 * kept once.
 */
const links = z
  .array(z.string().trim().max(PROFILE_WEBSITE_MAX_LENGTH))
  .max(PROFILE_LINKS_MAX)
  .transform((list) => list.filter((value) => value !== '').map(withScheme))
  .refine((list) => list.every(isWebAddress), {
    message: 'Each link is a web address, such as https://github.com/you',
  })
  .transform((list) => [...new Set(list.map((value) => new URL(value).href))]);

/** The intro: its own line breaks kept, plain text read as a README is. */
const intro = z
  .string()
  .max(PROFILE_INTRO_MAX_LENGTH)
  .transform((value) => value.replace(/\r\n?/g, '\n').trim())
  .transform((value) => (value === '' ? null : value))
  .nullable();

const profile = z.object({
  userId: uuid,
  name: z.string(),
  username: z.string(),
  kind: z.enum(USER_KINDS),
  role: z.enum(ROLES),
  avatar,
  title: z.string().nullable(),
  workingOn: z.string().nullable(),
  /** A line about them, under their name. */
  bio: z.string().nullable().default(null),
  /** Their pronouns, as they wrote them, beside their name. */
  pronouns: z.string().nullable().default(null),
  /** Where they work, where they study or studied, and where they are. */
  company: z.string().nullable().default(null),
  school: z.string().nullable().default(null),
  location: z.string().nullable().default(null),
  /** A web address of theirs: http or https only. */
  website: z.string().nullable().default(null),
  /** More web addresses of theirs, up to four: http or https only. */
  links: z.array(z.string()).default([]),
  /** A longer intro, as a README is on GitHub: plain text, its line breaks kept. */
  intro: z.string().nullable().default(null),
  /** The members-only cover route, or null for the generated band. */
  cover: z.string().nullable(),
  joinedAt: timestamp,
  /** The time zone they chose to share, for their local time; null when they share none. */
  localTimeZone: z.string().nullable().default(null),
  /** Their status beside their name; null for none or one past its time. */
  status: userStatus,
  /** Whether the Feed may celebrate them (Phase 2c): shown to them alone, null to anyone else. */
  celebrate: z.boolean().nullable(),
});

/** An image they added to an issue, or a picture they posted in chat, for the profile's grid. */
const sharedImage = z.object({
  id: uuid,
  /** Where it was shared: an issue, or a chat room. One of the two is set. */
  issueId: uuid.nullable(),
  channelId: uuid.nullable(),
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  createdAt: timestamp,
});

export const profileContracts = {
  'profiles.activityDays': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/people/:userId/activity-days',
    summary:
      'How much someone did here each day of the last year, of the kinds the viewer may read, on the viewer’s calendar (an IANA time zone, UTC if left out). Only days with something in them.',
    params: workspaceParams.extend({ userId: z.string() }),
    query: z.object({ tz: z.string().max(64).optional() }),
    response: z.object({
      days: z.array(z.object({ day: z.string(), count: z.number().int().positive() })),
    }),
  }),
  'profiles.activityOn': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/people/:userId/activity-on',
    summary:
      'What someone did here on one day, of the kinds the viewer may read, newest first: the day picked on their year, on the viewer’s calendar (an IANA time zone, UTC if left out).',
    params: workspaceParams.extend({ userId: z.string() }),
    query: z.object({
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A day is YYYY-MM-DD'),
      tz: z.string().max(64).optional(),
    }),
    response: z.object({ activity: z.array(activityEvent) }),
  }),
  'profiles.myYear': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/my-year',
    summary:
      'Your own year here, for the year in review: each day with something done, issues finished and opened, comments, messages, documents and posts, and the projects you finished most in. Your calendar (an IANA time zone, UTC if left out); this year if no year is given. Only ever your own.',
    params: workspaceParams,
    query: z.object({
      year: z.coerce.number().int().min(2000).max(2100).optional(),
      tz: z.string().max(64).optional(),
    }),
    response: z.object({
      year: z.number().int(),
      days: z.array(z.object({ day: z.string(), count: z.number().int().positive() })),
      finished: z.number().int().nonnegative(),
      opened: z.number().int().nonnegative(),
      comments: z.number().int().nonnegative(),
      messages: z.number().int().nonnegative(),
      documents: z.number().int().nonnegative(),
      posts: z.number().int().nonnegative(),
      projects: z.array(
        z.object({ id: uuid, name: z.string(), finished: z.number().int().positive() }),
      ),
    }),
  }),
  'profiles.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/people/:userId',
    summary:
      "A member's profile here: title, what they are working on, recent activity the viewer may read, and the images they shared.",
    params: personParams,
    response: z.object({
      profile,
      activity: z.array(activityEvent),
      shared: z.array(sharedImage),
    }),
  }),
  'profiles.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/people/me',
    summary:
      'Change your title, what you are working on, your bio, where you work, study and are, your website and intro, or whether the Feed may celebrate you, in this workspace.',
    params: workspaceParams,
    body: z
      .object({
        title: optionalLine(PROFILE_TITLE_MAX_LENGTH).optional(),
        workingOn: optionalLine(WORKING_ON_MAX_LENGTH).optional(),
        bio: oneLine(PROFILE_BIO_MAX_LENGTH).optional(),
        pronouns: oneLine(PROFILE_PRONOUNS_MAX_LENGTH).optional(),
        company: oneLine(PROFILE_PLACE_MAX_LENGTH).optional(),
        school: oneLine(PROFILE_PLACE_MAX_LENGTH).optional(),
        location: oneLine(PROFILE_PLACE_MAX_LENGTH).optional(),
        website: website.optional(),
        links: links.optional(),
        intro: intro.optional(),
        /** Off, and the Feed never celebrates you here. */
        celebrate: z.boolean().optional(),
      })
      .refine((body) => Object.values(body).some((value) => value !== undefined), {
        message: 'Change at least one field',
      }),
    response: z.object({ profile }),
  }),
  'profiles.setCover': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/people/me/cover',
    summary: 'Set the cover photo on your profile here; re-encoded and stripped of metadata.',
    params: workspaceParams,
    rawBody: 'image/*',
    response: z.object({ profile }),
  }),
  'profiles.removeCover': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/people/me/cover',
    summary: 'Remove the cover photo from your profile here.',
    params: workspaceParams,
    status: 204,
    response: null,
  }),
} as const;
