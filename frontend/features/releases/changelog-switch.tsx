'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';

const QUIET =
  'min-h-6 whitespace-nowrap rounded-md px-2 py-1 text-xs text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';
const PRIMARY =
  'whitespace-nowrap rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/**
 * The workspace's public changelog: one page with every release whose notes
 * it published, newest first. Admins turn it on or off (asked twice); anyone
 * here can copy its address while it is on.
 */
export function ChangelogSwitch({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const key = ['changelog', workspaceId];
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['releases.changelog'], { params: { workspaceId } }),
  });
  const canPublish = role !== undefined && can(role, 'release:publish');
  const settled = () => queryClient.invalidateQueries({ queryKey: key });
  const turnOn = useMutation({
    mutationFn: () =>
      call(contracts['releases.publishChangelog'], { params: { workspaceId }, body: {} }),
    onSettled: settled,
  });
  const turnOff = useMutation({
    mutationFn: () => call(contracts['releases.unpublishChangelog'], { params: { workspaceId } }),
    onSettled: settled,
  });
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);

  if (!state.data) return null;
  const { path } = state.data;
  if (!path && !canPublish) return null;
  const failed = turnOn.error ?? turnOff.error;

  return (
    <section
      aria-label="Public changelog"
      className="rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-content">Public changelog</h2>
        {path ? (
          <>
            <a href={path} target="_blank" rel="noreferrer" className={QUIET}>
              Open it
            </a>
            <button
              type="button"
              className={QUIET}
              onClick={() => navigator.clipboard.writeText(`${window.location.origin}${path}`)}
            >
              Copy its address
            </button>
            {canPublish && !asking ? (
              <button
                type="button"
                className={`${QUIET} -mr-2 ml-auto`}
                onClick={() => setAsking(true)}
              >
                Turn off…
              </button>
            ) : null}
          </>
        ) : (
          <button
            type="button"
            className={`${PRIMARY} ml-auto`}
            disabled={turnOn.isPending}
            onClick={() => turnOn.mutate()}
          >
            {turnOn.isPending ? 'Turning on…' : 'Turn on'}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">
        {path
          ? 'Every release whose notes you published, newest first, on one page anyone with the address can read. It is not listed anywhere.'
          : 'One page with every release whose notes you published, for people outside the workspace. Only published notes appear on it.'}
      </p>
      {asking ? (
        <fieldset className="mt-2 flex flex-wrap items-center justify-end gap-2">
          <legend className="sr-only">Turn the public changelog off</legend>
          <span className="text-xs text-muted">
            Turn it off? Its address stops working at once.
          </span>
          <button ref={keep} type="button" className={QUIET} onClick={() => setAsking(false)}>
            Keep it on
          </button>
          <button
            type="button"
            className={PRIMARY}
            disabled={turnOff.isPending}
            onClick={() => turnOff.mutate(undefined, { onSettled: () => setAsking(false) })}
          >
            Turn it off
          </button>
        </fieldset>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(failed as Error).message}
        </p>
      ) : null}
    </section>
  );
}
