'use client';

import {
  contracts,
  RESOLVE_PRIORITIES,
  RESOLVE_TARGET_CHOICES,
  type ResolveTargets,
  targetSpan,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, call } from '../../lib/api.ts';
import { useResolveTargets } from '../../lib/use-resolve-targets.ts';
import { workspaceKey } from './use-days-off.ts';

const PRIORITY_NAMES = { URGENT: 'Urgent', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' } as const;

/**
 * An admin's targets for how long open issues of each priority may take to
 * resolve. A card near its target says so in amber, one past it in red, and
 * the issue page says when it should be resolved by. None until set.
 */
export function ResolveTargetsSetting({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const targets = useResolveTargets(workspaceId);
  const set = useMutation({
    mutationFn: (next: ResolveTargets) =>
      call(contracts['workspaces.setResolveTargets'], {
        params: { workspaceId },
        body: { targets: next },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workspaceKey(workspaceId) }),
  });

  function choose(priority: (typeof RESOLVE_PRIORITIES)[number], value: string) {
    const { [priority]: _dropped, ...rest } = targets;
    set.mutate(value ? { ...rest, [priority]: Number(value) } : rest);
  }

  return (
    <section
      aria-labelledby="workspace-resolve-targets"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <h2 id="workspace-resolve-targets" className="text-sm font-medium text-content">
        Resolve targets
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted">
        How long an open issue of each priority may take, counted from when its priority was set.
        Cards show when one is close to its target or past it.
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {RESOLVE_PRIORITIES.map((priority) => {
          const current = targets[priority];
          // A target set some other way than this list still shows as itself.
          const choices: readonly number[] =
            current && !(RESOLVE_TARGET_CHOICES as readonly number[]).includes(current)
              ? [...RESOLVE_TARGET_CHOICES, current].sort((a, b) => a - b)
              : RESOLVE_TARGET_CHOICES;
          return (
            <label key={priority} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-content">{PRIORITY_NAMES[priority]}</span>
              <select
                value={current ?? ''}
                disabled={set.isPending}
                onChange={(event) => choose(priority, event.target.value)}
                className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60"
              >
                <option value="">No target</option>
                {choices.map((hours) => (
                  <option key={hours} value={hours}>
                    Within {targetSpan(hours)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : 'That did not change.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
