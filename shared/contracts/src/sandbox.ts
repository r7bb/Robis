import { z } from 'zod';
import { consentSchema } from './consent.ts';
import type { contracts } from './http/index.ts';

/**
 * Visitors' sandboxes: an account made in one click to try Robis without
 * an invite code. It comes with the demo workspace already filled in, has
 * no address anyone reads, and is removed with everything in it after
 * `SANDBOX_HOURS`. Nothing it does reaches anyone outside it: the actions
 * below are refused for it, on the server, whatever the app shows.
 */

/** How long a sandbox lasts before it and everything in it is removed. */
export const SANDBOX_HOURS = 24;
/** Sandboxes one network may start in an hour. */
export const SANDBOX_PER_NETWORK_PER_HOUR = 3;
/** Sandboxes started in an hour across everyone, so a few networks cannot fill every place. */
export const SANDBOX_STARTS_PER_HOUR = 40;
/** Writes one sandbox may make in an hour: plenty to try things, too few to fill the database. */
export const SANDBOX_WRITES_PER_HOUR = 600;
/** Sandboxes alive at once, across everyone: past this, new visitors are asked to come back later. */
export const SANDBOX_LIVE_MAX = 200;

/** Starting a sandbox: the same age and terms question as signing up, and where the visitor is. */
export const sandboxStartSchema = consentSchema.extend({
  /** For the demo's meeting time; an unknown zone falls back to UTC. */
  timeZone: z.string().max(64).optional(),
});

type ContractKey = keyof typeof contracts;

/**
 * What a sandbox may not do, by contract: anything that reaches people
 * outside it (invitations, either way), sends to an address or a URL
 * (webhooks, automations, GitHub, push, Slack or Discord), receives from
 * outside (a board’s email address), makes something public (release
 * notes, the changelog, a proof of work page, a calendar feed, a request form, a document shared
 * by link, a feedback page), outlives it (tokens, agents,
 * passkeys, two-factor, more workspaces), stores a lot (exports, imports,
 * uploaded pictures of yourself) or costs money (assistance and Sapha). Each is answered 403 `sandbox_refused`; `tests/sandbox.test.ts`
 * checks every one. Its other writes are counted, `SANDBOX_WRITES_PER_HOUR`
 * an hour, so it cannot fill the database either.
 */
export const SANDBOX_REFUSED = [
  'courses.create',
  'courses.addInstructor',
  'courses.askTeam',
  'courses.invitation.accept',
  'members.invite',
  'invitations.accept',
  'webhooks.create',
  'webhooks.update',
  'automations.create',
  'automations.update',
  'automations.rotateHook',
  'github.connect',
  'github.update',
  'imports.github',
  'imports.robis',
  'imports.csv',
  'imports.linearTeams',
  'imports.linear',
  'imports.jiraPreview',
  'imports.jira',
  'calendar.createFeed',
  'releases.publish',
  'releases.publishChangelog',
  'proofs.publish',
  'documents.share',
  'ideas.enable',
  'ideas.rotate',
  'emailIn.enable',
  'emailIn.rotate',
  'emailIn.setDomain',
  'chat.connect',
  'chat.feeds.create',
  'chat.feeds.update',
  'requestForms.enable',
  'requestForms.rotate',
  'tokens.create',
  'account.export',
  'agents.create',
  'agents.issueToken',
  'passkeys.registerOptions',
  'passkeys.register',
  'signInMethods.link',
  'signInMethods.confirm',
  'twoFactor.setup',
  'twoFactor.enable',
  'pushSubscriptions.add',
  'exports.create',
  'exports.yearbook',
  'assist.configure',
  'assist.summary',
  'assist.agenda',
  'assist.issue',
  'assist.interpret',
  'sapha.start',
  'sapha.say',
  'workspaces.create',
  'workspaces.createDemo',
  'auth.updateMe',
  'auth.confirmUsername',
  'auth.uploadAvatar',
  'auth.setWeeklySummary',
  'auth.resendVerification',
  'auth.changePassword',
  'auth.changeEmail',
  'auth.deleteAccount',
  'profiles.setCover',
] as const satisfies readonly ContractKey[];

/** What a refused action says, so the app can offer signing up instead. */
export const SANDBOX_REFUSED_MESSAGE =
  'A sandbox cannot do this. Create an account to use it; your sandbox is removed either way.';
