'use client';

import { contracts, type WorkflowView } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AgentBadge, Button, InlineError } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { call } from '../../lib/api.ts';
import { BoardApprovers } from './board-approvers.tsx';

/**
 * Agent workflows on the Automations page: the fixed catalogue, each as a
 * sentence anyone here can read. Admins turn one on (which adds its own
 * agent member), pause it or all of them, and may let the triage workflow
 * set priority or labels without asking, and the weekly update be reworded
 * by a language model. What it proposed over the month, and any calls to
 * that model, show beside it, so a workflow mostly declined is plain to see.
 */

const KEY = (workspaceId: string) => ['workflows', workspaceId] as const;

type Change = Partial<
  Pick<WorkflowView, 'enabled' | 'directPriority' | 'directLabels' | 'reword'>
> & {
  paused?: boolean;
  zone?: string;
};

/** This browser's zone: the weekly update keeps the clock of whoever turns it on. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** "On", "Off" or "Paused", as a small pill beside its name. */
function StateMark({ workflow, allPaused }: { workflow: WorkflowView; allPaused: boolean }) {
  const paused = workflow.enabled && (workflow.pausedAt !== null || allPaused);
  const [text, tone] = !workflow.enabled
    ? ['Off', 'border-line text-faint']
    : paused
      ? ['Paused', 'border-line bg-surface text-muted']
      : ['On', 'border-accent-soft/40 bg-accent/10 text-accent-soft'];
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${tone}`}>
      {text}
    </span>
  );
}

/** "3 language model calls this month": shown for the one workflow that can make any. */
function callsLine({ rewordable, providerCallsThisMonth: calls }: WorkflowView): string | null {
  if (!rewordable) return null;
  return `${calls} language model ${calls === 1 ? 'call' : 'calls'} this month`;
}

/** "Last 30 days: 4 approved, 1 declined, 2 lapsed · 9 runs this month", or nothing yet. */
function tallyLine(workflow: WorkflowView): string | null {
  const { proposals, runsThisMonth } = workflow;
  const answered = [
    proposals.approved ? `${proposals.approved} approved` : null,
    proposals.declined ? `${proposals.declined} declined` : null,
    proposals.expired ? `${proposals.expired} lapsed` : null,
    proposals.pending ? `${proposals.pending} waiting` : null,
  ].filter(Boolean);
  const runs = runsThisMonth
    ? `${runsThisMonth} ${runsThisMonth === 1 ? 'run' : 'runs'} this month`
    : null;
  const parts = [
    answered.length ? `Proposals in 30 days: ${answered.join(', ')}` : null,
    runs,
    callsLine(workflow),
  ];
  const said = parts.filter(Boolean).join(' · ');
  return said || null;
}

function DirectWrites({
  workflow,
  pending,
  onChange,
}: {
  workflow: WorkflowView;
  pending: boolean;
  onChange: (change: Change) => void;
}) {
  const id = `direct-${workflow.key}`;
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <p className="text-xs text-faint">
        Without asking first, it may set these. An assignee always waits for a yes.
      </p>
      <div className="flex items-start justify-between gap-3">
        <span id={`${id}-priority`} className="text-xs text-content">
          The priority
        </span>
        <Switch
          checked={workflow.directPriority}
          disabled={pending}
          labelledBy={`${id}-priority`}
          onChange={(next) => onChange({ directPriority: next })}
        />
      </div>
      <div className="flex items-start justify-between gap-3">
        <span id={`${id}-labels`} className="text-xs text-content">
          Labels
        </span>
        <Switch
          checked={workflow.directLabels}
          disabled={pending}
          labelledBy={`${id}-labels`}
          onChange={(next) => onChange({ directLabels: next })}
        />
      </div>
    </div>
  );
}

/**
 * The weekly update's rewording, for admins: off by default. Its text goes
 * to the language model this server's operator set up; the template stays
 * whatever happens, and the approver chooses which to post.
 */
function Rewording({
  workflow,
  providerReady,
  pending,
  onChange,
}: {
  workflow: WorkflowView;
  providerReady: boolean;
  pending: boolean;
  onChange: (change: Change) => void;
}) {
  const id = `reword-${workflow.key}`;
  return (
    <div className="mt-3 space-y-1.5 border-t border-line pt-3">
      <div className="flex items-start justify-between gap-3">
        <span id={id} className="text-xs text-content">
          Let a language model reword the draft
        </span>
        <Switch
          checked={workflow.reword}
          disabled={pending}
          labelledBy={id}
          onChange={(next) => onChange({ reword: next })}
        />
      </div>
      <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-faint">
        Each draft’s text is sent to the language model this server’s operator set up, a third
        party, within the day’s limit on such calls. The reworded text shows beside the template,
        marked as generated, and the approver chooses which to post.
        {providerReady
          ? null
          : ' This server has no language model set up, so the template text is used either way.'}
      </p>
    </div>
  );
}

/** Its name, state, sentence, agent, any pause note and its month in numbers. */
function WorkflowFacts({ workflow, allPaused }: { workflow: WorkflowView; allPaused: boolean }) {
  const tally = tallyLine(workflow);
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-content">{workflow.name}</span>
        <StateMark workflow={workflow} allPaused={allPaused} />
      </p>
      <p className="mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {workflow.sentence}
      </p>
      {workflow.agent ? (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-faint">
          Runs as <span className="text-muted">{workflow.agent.name}</span> <AgentBadge />
        </p>
      ) : null}
      {workflow.key === 'weekly_update' && workflow.enabled ? (
        <p className="mt-1 text-xs text-faint">
          Fridays from 15:00, {(workflow.zone ?? 'UTC').replace(/_/g, ' ')} time.
          {workflow.reword ? ' Each draft is also reworded by a language model.' : null}
        </p>
      ) : null}
      {workflow.pausedAt !== null && workflow.pauseNote ? (
        <p className="mt-2 text-xs text-content">{workflow.pauseNote}</p>
      ) : null}
      {tally ? <p className="mt-1 text-xs tabular-nums text-faint">{tally}</p> : null}
    </div>
  );
}

function WorkflowControls({
  workflow,
  pending,
  onChange,
}: {
  workflow: WorkflowView;
  pending: boolean;
  onChange: (change: Change) => void;
}) {
  const paused = workflow.pausedAt !== null;
  const keepsClock = workflow.key === 'weekly_update';
  const mine = keepsClock && workflow.enabled ? browserZone() : null;
  return (
    <div className="flex shrink-0 flex-wrap gap-1.5">
      {mine && mine !== (workflow.zone ?? 'UTC') ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => onChange({ zone: mine })}
        >
          Use my time zone
        </Button>
      ) : null}
      {workflow.enabled ? (
        <Button size="sm" disabled={pending} onClick={() => onChange({ paused: !paused })}>
          {paused ? 'Resume' : 'Pause'}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant={workflow.enabled ? 'secondary' : 'primary'}
        disabled={pending}
        onClick={() =>
          onChange({
            enabled: !workflow.enabled,
            // Turned on the first time: Friday afternoons on this person's clock.
            ...(keepsClock && !workflow.enabled && !workflow.zone ? { zone: browserZone() } : {}),
          })
        }
      >
        {workflow.enabled ? 'Turn off' : 'Turn on'}
      </Button>
    </div>
  );
}

function WorkflowCard({
  workspaceId,
  workflow,
  allPaused,
  providerReady,
  canManage,
}: {
  workspaceId: string;
  workflow: WorkflowView;
  allPaused: boolean;
  providerReady: boolean;
  canManage: boolean;
}) {
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: (body: Change) =>
      call(contracts['workflows.update'], { params: { workspaceId, key: workflow.key }, body }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY(workspaceId) }),
  });
  const onChange = (body: Change) => change.mutate(body);

  return (
    <li className="rounded-xl border border-line bg-raised p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <WorkflowFacts workflow={workflow} allPaused={allPaused} />
        {canManage ? (
          <WorkflowControls workflow={workflow} pending={change.isPending} onChange={onChange} />
        ) : null}
      </div>
      {canManage && workflow.directWrites && workflow.enabled ? (
        <DirectWrites workflow={workflow} pending={change.isPending} onChange={onChange} />
      ) : null}
      {canManage && workflow.rewordable && workflow.enabled ? (
        <Rewording
          workflow={workflow}
          providerReady={providerReady}
          pending={change.isPending}
          onChange={onChange}
        />
      ) : null}
      {change.isError ? (
        <div className="mt-2">
          <InlineError>{(change.error as Error).message}</InlineError>
        </div>
      ) : null}
    </li>
  );
}

export function WorkflowsPanel({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  const client = useQueryClient();
  const list = useQuery({
    queryKey: KEY(workspaceId),
    queryFn: () => call(contracts['workflows.list'], { params: { workspaceId } }),
  });
  const pauseAll = useMutation({
    mutationFn: (paused: boolean) =>
      call(contracts['workflows.pauseAll'], { params: { workspaceId }, body: { paused } }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY(workspaceId) }),
  });
  const data = list.data;

  return (
    <section aria-labelledby="workflows-heading" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="workflows-heading" className="text-sm font-semibold text-content">
            Workflows
          </h2>
          <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">
            Agents that follow a fixed set of steps, each as a member of its own. Comments and
            nudges go straight out; a change waits for a person to approve it, unless an admin let
            it set priority or labels.
          </p>
        </div>
        {canManage && data ? (
          <div className="flex items-center gap-2">
            <span id="pause-all" className="text-xs text-muted">
              Pause all
            </span>
            <Switch
              checked={data.allPaused}
              disabled={pauseAll.isPending}
              labelledBy="pause-all"
              onChange={(next) => pauseAll.mutate(next)}
            />
          </div>
        ) : null}
      </div>
      {list.isError ? (
        <p role="alert" className="text-sm text-muted">
          The workflows could not be loaded. Try again in a moment.
        </p>
      ) : !data ? (
        <p className="text-sm text-faint">Loading…</p>
      ) : (
        <ul className="space-y-2.5">
          {data.workflows.map((workflow) => (
            <WorkflowCard
              key={workflow.key}
              workspaceId={workspaceId}
              workflow={workflow}
              allPaused={data.allPaused}
              providerReady={data.providerReady}
              canManage={canManage}
            />
          ))}
        </ul>
      )}
      <BoardApprovers workspaceId={workspaceId} canManage={canManage} />
    </section>
  );
}
