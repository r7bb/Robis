/**
 * Keep the demo workspace lively: `bun run demo:life` against a running
 * development stack, until stopped.
 *
 * The seeded teammates (not the owner, whose account is yours) sign in
 * with the demo password and stay present over live sockets, so they show
 * as here. Two agents join them: Scout, the workspace's triage agent, and
 * Sapha, its Different shots agent. Every so often one of them does
 * something a teammate would: says a line in a channel, posts to the Feed,
 * reacts or comments, comments on an issue, moves one along, or files one.
 * The words are written lines picked at random (scripts/demo/content.ts);
 * no model writes them and nothing leaves the stack. Everything goes
 * through the API, so it is audited, rate-limited and arrives live.
 *
 * Development only: the demo password is refused anywhere else, and the
 * runner refuses an address that is not this machine or the compose
 * network unless LIFE_ALLOW_REMOTE=1. Stopping it (Ctrl+C) revokes the
 * agents' tokens and closes the sockets.
 */

import { boardOf, type World } from './actions.ts';
import { type Actor, type Stack, signIn, stayPresent } from './client.ts';
import {
  act,
  bringAgents,
  PEOPLE,
  refuseRemote,
  revokeAgents,
  roleIn,
  type Signed,
} from './crew.ts';
import { pause } from './plan.ts';
import { agentWriter, personWriter, type Writer, writeTogether } from './write-together.ts';

const stack: Stack = {
  web: process.env.LIFE_WEB_URL ?? 'http://127.0.0.1:3000',
  origin: process.env.LIFE_WEB_ORIGIN ?? 'http://localhost:3000',
};
const WORKSPACE_SLUG = process.env.LIFE_WORKSPACE ?? 'engineering';
const MIN_PAUSE_MS = Number(process.env.LIFE_MIN_SECONDS ?? 20) * 1000;
const MAX_PAUSE_MS = Number(process.env.LIFE_MAX_SECONDS ?? 60) * 1000;
/** After a refusal for too many requests, a longer rest. */
const REST_AFTER_LIMIT_MS = 120_000;

const log = (line: string) =>
  process.stdout.write(`${new Date().toISOString().slice(11, 19)} ${line}\n`);

async function findWorkspace(person: Signed): Promise<string> {
  const { workspaces } = await person.call<{ workspaces: { id: string; slug: string }[] }>(
    'GET',
    '/workspaces',
  );
  const found = workspaces.find((workspace) => workspace.slug === WORKSPACE_SLUG);
  if (!found) throw new Error(`no workspace "${WORKSPACE_SLUG}": run the seed with --team first`);
  return found.id;
}

/** One action by someone, given how many issues are open; false after too many requests. */
async function actOnce(actors: readonly Actor[], world: World): Promise<boolean> {
  const openIssues = (await boardOf(actors[0]!, world).catch(() => [])).flatMap(({ issues }) =>
    issues.filter((issue) => issue.status !== 'DONE' && issue.status !== 'CANCELED'),
  ).length;
  const { outcome } = await act(actors, world, openIssues, log);
  return outcome !== 'limited';
}

/** How long between two people writing together: every few minutes. */
const MIN_WRITE_GAP_MS = 90_000;
const MAX_WRITE_GAP_MS = 240_000;

async function main() {
  refuseRemote(stack, 'demo:life', process.env.LIFE_ALLOW_REMOTE === '1');
  log(`demo:life against ${stack.web}, workspace ${WORKSPACE_SLUG}`);
  const people = await Promise.all(PEOPLE.map((p) => signIn(stack, p.email, p.name)));
  const workspaceId = await findWorkspace(people[0]!);
  const roles = await Promise.all(people.map((person) => roleIn(person, workspaceId)));
  const leaving = people.map((person) => stayPresent(stack, person.cookie, workspaceId));
  log(`present: ${people.map((p) => p.name).join(', ')}`);

  const adminIndex = roles.indexOf('ADMIN');
  const agents =
    adminIndex === -1
      ? []
      : await bringAgents(stack, people[adminIndex]!, workspaceId, 'demo:life', log);
  log(`agents at work: ${agents.map((held) => held.actor.name).join(', ') || 'none'}`);

  const actors: Actor[] = [
    ...people.map((person, i) => ({ ...person, role: roles[i]! })),
    ...agents.map((held) => held.actor),
  ];
  const world: World = { workspaceId, random: Math.random, recent: [] };

  let running = true;
  // Now and then two of the people write in the same document at once.
  // The people who may edit, and the ideas agent, which drafts beside them.
  const writers: Writer[] = [
    ...people.filter((_, i) => roles[i] !== 'GUEST').map((person) => personWriter(stack, person)),
    ...agents.filter((held) => held.writes).map((held) => agentWriter(held.actor, held.secret)),
  ];
  void (async () => {
    while (running) {
      await Bun.sleep(pause(MIN_WRITE_GAP_MS, MAX_WRITE_GAP_MS, world.random));
      if (!running) break;
      try {
        const said = await writeTogether(stack, writers, workspaceId, world.random, world.recent);
        if (said) log(said);
      } catch (error) {
        log(`writing together did not happen: ${error instanceof Error ? error.message : error}`);
      }
    }
  })();
  const stop = async () => {
    if (!running) return;
    running = false;
    log('stopping: revoking the agents’ tokens and closing the sockets');
    for (const leave of leaving) leave();
    await revokeAgents(people[adminIndex], workspaceId, agents);
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());

  while (running) {
    const fine = await actOnce(actors, world);
    await Bun.sleep(fine ? pause(MIN_PAUSE_MS, MAX_PAUSE_MS, world.random) : REST_AFTER_LIMIT_MS);
  }
}

await main();
