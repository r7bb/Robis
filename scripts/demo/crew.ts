/**
 * Who the demo's runners bring (demo:life and demo:day): the seeded
 * teammates, signed in with the demo password, and the two agents, Scout
 * and Sapha, each given a fresh token for the run and revoked at its end.
 * Also the guard both runners start with: a local stack only.
 */

import { DO, type World } from './actions.ts';
import { type Actor, asAgent, RefusedError, type Stack, type signIn } from './client.ts';
import { type Action, type ActorRole, mayDo, nextAction, pickOne } from './plan.ts';

export type Log = (line: string) => void;

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', 'edge', 'web']);

/** Refuse any address that is not this machine or the compose network, unless `allowRemote`. */
export function refuseRemote(stack: Stack, runner: string, allowRemote: boolean) {
  const host = new URL(stack.web).hostname;
  if (!LOCAL_HOSTS.has(host) && !allowRemote) {
    throw new Error(`${runner} runs against a local stack only, not ${host}`);
  }
}

/** The seeded teammates; the owner's account is the person watching. */
export const PEOPLE = [
  { email: 'alex@robis.test', name: 'Alex' },
  { email: 'john@robis.test', name: 'John' },
  { email: 'mia@robis.test', name: 'Mia' },
];

/** `formerly`: names it went by, so a renamed agent is found and renamed, not made twice. */
const AGENTS: { name: string; triage: boolean; shots: boolean; formerly?: string[] }[] = [
  { name: 'Scout', triage: true, shots: false },
  { name: 'Sapha', triage: false, shots: true, formerly: ['Muse', 'RoRo', 'Wren', 'Saphi'] },
];

export type Signed = Awaited<ReturnType<typeof signIn>>;

/** This person's role in a workspace, the owner counted as an admin. */
export async function roleIn(person: Signed, workspaceId: string): Promise<ActorRole> {
  const { workspace } = await person.call<{ workspace: { role: string } }>(
    'GET',
    `/workspaces/${workspaceId}`,
  );
  return workspace.role === 'OWNER' ? 'ADMIN' : (workspace.role as ActorRole);
}

/** An agent at work: who it is, its token (to revoke on leaving), and whether it drafts in documents. */
export type Held = {
  actor: Actor;
  agentId: string;
  tokenId: string;
  secret: string;
  writes: boolean;
};

type AgentRow = { id: string; name: string };

/** One of the demo's agents, renamed if it went by an older name, with a fresh token. */
async function bringAgent(
  stack: Stack,
  admin: Signed,
  path: string,
  spec: (typeof AGENTS)[number],
  existing: AgentRow | undefined,
  label: string,
  log: Log,
): Promise<Held> {
  if (existing && existing.name !== spec.name) {
    await admin.call('PATCH', `${path}/${existing.id}`, { name: spec.name });
    log(`renamed ${existing.name} to ${spec.name}`);
  }
  const made = existing
    ? {
        agent: { id: existing.id },
        ...(await admin.call<{ token: { id: string; secret: string } }>(
          'POST',
          `${path}/${existing.id}/tokens`,
          { label },
        )),
      }
    : await admin.call<{ agent: { id: string }; token: { id: string; secret: string } }>(
        'POST',
        path,
        {
          name: spec.name,
          role: 'MEMBER',
          tokenLabel: label,
          triage: spec.triage,
          shots: spec.shots,
        },
      );
  return {
    actor: asAgent(stack, spec.name, made.agent.id, made.token.secret),
    secret: made.token.secret,
    writes: spec.shots,
    agentId: made.agent.id,
    tokenId: made.token.id,
  };
}

/** The demo's agents, made by an admin if missing, each with a fresh token. */
export async function bringAgents(
  stack: Stack,
  admin: Signed,
  workspaceId: string,
  runner: string,
  log: Log,
): Promise<Held[]> {
  const path = `/workspaces/${workspaceId}/agents`;
  const { agents } = await admin.call<{ agents: AgentRow[] }>('GET', path);
  const label = `${runner} ${new Date().toISOString().slice(0, 16)}`;
  return Promise.all(
    AGENTS.map((spec) => {
      const existing = agents.find(
        (agent) => agent.name === spec.name || spec.formerly?.includes(agent.name),
      );
      return bringAgent(stack, admin, path, spec, existing, label, log);
    }),
  );
}

/** Revoke the tokens the agents were given for this run; one already gone is fine. */
export async function revokeAgents(
  admin: Signed | undefined,
  workspaceId: string,
  agents: readonly Held[],
) {
  await Promise.all(
    agents.map((held) =>
      admin
        ?.call('DELETE', `/workspaces/${workspaceId}/agents/${held.agentId}/tokens/${held.tokenId}`)
        .catch(() => undefined),
    ),
  );
}

/** How one action went: done, nothing to do, refused, or refused for too many requests. */
export type Outcome = 'done' | 'idle' | 'failed' | 'limited';

/** `actor` does `action`, said in the log; a refusal is logged, not fatal. */
export async function actAs(
  actor: Actor,
  action: Action,
  world: World,
  log: Log,
): Promise<Outcome> {
  try {
    const said = await DO[action](actor, world);
    if (!said) return 'idle';
    log(`${actor.name} ${said}`);
    return 'done';
  } catch (error) {
    log(`${actor.name} could not ${action}: ${error instanceof Error ? error.message : error}`);
    return error instanceof RefusedError && error.status === 429 ? 'limited' : 'failed';
  }
}

/** Someone at random does whatever their role picks next, given how full the boards are. */
export async function act(
  actors: readonly Actor[],
  world: World,
  openIssues: number,
  log: Log,
): Promise<{ action: Action | null; outcome: Outcome }> {
  const actor = pickOne(actors, world.random)!;
  const action = nextAction(actor.role, openIssues, world.random);
  if (!action) return { action, outcome: 'idle' };
  return { action, outcome: await actAs(actor, action, world, log) };
}

/** Someone who may do `action`, at random; null when nobody here may. */
export function someoneWhoMay(actors: readonly Actor[], action: Action, world: World) {
  return pickOne(
    actors.filter((actor) => mayDo(actor.role, action)),
    world.random,
  );
}
