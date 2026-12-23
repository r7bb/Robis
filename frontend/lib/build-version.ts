/**
 * Which build of the app this page runs, and whether the server now serves
 * a newer one: an app left open (on a phone's home screen above all) keeps
 * the code it opened with until it is reloaded, so a fix shipped meanwhile
 * would not show. The deploy names each build (ROBIS_BUILD_ID, baked in at
 * build time); one built without a name is 'dev' and never asks.
 */

/** This page's build. */
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || 'dev';

const NO_NAME = 'dev';
/** What a build's name looks like: letters, digits, dots and dashes, briefly. */
const NAME = /^[\w.-]{1,64}$/;

/** Whether `served` is another build than `mine`, both named. */
export function isNewBuild(mine: string, served: string | null): boolean {
  if (!served || !NAME.test(served)) return false;
  if (mine === NO_NAME || served === NO_NAME) return false;
  return served !== mine;
}

/** The build named in the server's answer to /version, or null. */
export function servedBuild(answer: unknown): string | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const build = (answer as { build?: unknown }).build;
  return typeof build === 'string' ? build : null;
}

/**
 * The deployment Next is told it is, so a tab opened before a deploy
 * does not ask the new server for code that is no longer there. Next sends
 * it with every page fetch; when the server's differs, the next click loads
 * the whole page afresh instead of half-loading and breaking. Unnamed and
 * development builds have none, so CI and localhost behave as before.
 */
export function deploymentIdOf(name: string | undefined): string | undefined {
  if (!name || name === NO_NAME || !NAME.test(name)) return undefined;
  return name;
}
