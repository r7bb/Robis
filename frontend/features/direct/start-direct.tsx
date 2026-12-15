'use client';

import { can } from '@robis/shared';
import { useId, useMemo, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useStartDirect } from './use-direct.ts';

/** People shown before a search narrows them. */
const SHOWN = 8;

/**
 * Pick someone to write to. People only: agents take no part in direct
 * messages. Said once, above the list, what a direct message is and is
 * not, so nobody starts one thinking it is more private than it is.
 */
export function StartDirect({
  workspaceId,
  onStarted,
  onCancel,
}: {
  workspaceId: string;
  onStarted: (conversationId: string) => void;
  onCancel: () => void;
}) {
  const { list } = usePeople(workspaceId);
  const me = useMyId();
  const start = useStartDirect(workspaceId);
  const [query, setQuery] = useState('');
  const fieldId = useId();

  const people = useMemo(() => {
    const words = query.trim().toLowerCase();
    return list
      .filter((member) => member.kind === 'human' && member.userId !== me)
      .filter(
        (member) =>
          !words ||
          member.name.toLowerCase().includes(words) ||
          member.username.toLowerCase().includes(words),
      )
      .slice(0, SHOWN);
  }, [list, me, query]);

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={fieldId} className="text-sm font-semibold text-content">
          New message
        </label>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <input
        id={fieldId}
        // biome-ignore lint/a11y/noAutofocus: opened by New message, to type a name into
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Find someone by name…"
        autoComplete="off"
        name="direct-person"
        className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
      />
      <p className="text-xs leading-relaxed text-faint">
        Only the people in a conversation read it here; admins and owners cannot. The words are kept
        on this workspace&rsquo;s server and its backups, as everything in Robis is.
      </p>
      <ul className="space-y-px">
        {people.map((member) => (
          <li key={member.userId}>
            <button
              type="button"
              disabled={start.isPending}
              onClick={() =>
                start.mutate([member.userId], {
                  onSuccess: (answer) => onStarted(answer.conversation.id),
                })
              }
              className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              <Avatar name={member.name} seed={member.userId} avatar={member.avatar} size="sm" />
              <span className="min-w-0 flex-1 truncate text-content">{member.name}</span>
              <span className="truncate text-xs text-faint">@{member.username}</span>
            </button>
          </li>
        ))}
      </ul>
      {people.length === 0 ? (
        <p className="px-2 text-xs text-faint">Nobody here by that name.</p>
      ) : null}
      {start.error ? (
        <InlineError>
          {start.error instanceof ApiError ? start.error.message : 'That did not start. Try again.'}
        </InlineError>
      ) : null}
    </div>
  );
}

/** Whether this role may start a conversation: members and up; a guest answers. */
export function mayStart(role: Parameters<typeof can>[0] | undefined): boolean {
  return role !== undefined && can(role, 'direct:create');
}
