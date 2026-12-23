'use client';

import Link from 'next/link';
import { directSwitchHref } from './direct-off.ts';

/**
 * Direct messages are off in this workspace: said plainly, with the way to
 * the switch for whoever may turn them on.
 */
export function DirectOffNote({
  workspaceId,
  mayTurnOn,
}: {
  workspaceId: string;
  mayTurnOn: boolean;
}) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-base font-semibold text-content">Direct messages are off</h1>
        <p className="mt-2 text-sm text-muted">
          {mayTurnOn
            ? 'This workspace has not turned on private messages between members. You can turn them on with the switch under the workspace settings.'
            : 'This workspace has not turned on private messages between members. An owner can turn them on.'}
        </p>
        {mayTurnOn ? (
          <Link
            href={directSwitchHref(workspaceId)}
            className="mt-4 inline-flex rounded-md px-1 text-sm font-medium text-content underline decoration-line underline-offset-4 transition-colors hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Go to the switch
          </Link>
        ) : null}
      </div>
    </div>
  );
}
