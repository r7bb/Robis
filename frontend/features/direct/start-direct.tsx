'use client';

import { can, DIRECT_GROUP_MAX } from '@robis/shared';
import { useId, useMemo, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { pickedFromLink } from './direct-model.ts';
import { useStartDirect } from './use-direct.ts';

/** People shown before a search narrows them. */
const SHOWN = 8;
/** The most people one may pick: everyone in a group but its starter. */
const PICKED_MAX = DIRECT_GROUP_MAX - 1;

/**
 * Pick someone, or up to seven people, to write to. People only: agents
 * take no part in direct messages. Said once, above the list, what a
 * direct message is and is not, so nobody starts one thinking it is more
 * private than it is, and that a group is new each time.
 */
export function StartDirect({
  workspaceId,
  startWith = null,
  onStarted,
  onCancel,
}: {
  workspaceId: string;
  /** Someone to have picked already: Message on their profile. */
  startWith?: string | null;
  onStarted: (conversationId: string) => void;
  onCancel: () => void;
}) {
  const { list } = usePeople(workspaceId);
  const me = useMyId();
  const start = useStartDirect(workspaceId);
  const [query, setQuery] = useState('');
  // Untouched, the pick is whoever the link named, once the people load;
  // the first tap makes it the person's own.
  const [chosen, setChosen] = useState<readonly string[] | null>(null);
  const picked = chosen ?? pickedFromLink(startWith, list, me);
  const fieldId = useId();
  const full = picked.length >= PICKED_MAX;

  // Whoever is picked stays in view, first, whatever the search says.
  const people = useMemo(() => {
    const words = query.trim().toLowerCase();
    const humans = list.filter((member) => member.kind === 'human' && member.userId !== me);
    const chosen = humans.filter((member) => picked.includes(member.userId));
    const found = humans
      .filter((member) => !picked.includes(member.userId))
      .filter(
        (member) =>
          !words ||
          member.name.toLowerCase().includes(words) ||
          member.username.toLowerCase().includes(words),
      )
      .slice(0, SHOWN);
    return [...chosen, ...found];
  }, [list, me, query, picked]);

  const toggle = (userId: string) =>
    setChosen(picked.includes(userId) ? picked.filter((id) => id !== userId) : [...picked, userId]);
  const begin = () =>
    start.mutate([...picked], { onSuccess: (answer) => onStarted(answer.conversation.id) });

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
        on this workspace&rsquo;s server and its backups, as everything in Robis is. Pick up to{' '}
        {PICKED_MAX} people; a group is new each time, so nobody reads what was said before they
        were in it.
      </p>
      <ul className="space-y-px">
        {people.map((member) => {
          const on = picked.includes(member.userId);
          return (
            <li key={member.userId}>
              <button
                type="button"
                aria-pressed={on}
                disabled={start.isPending || (full && !on)}
                onClick={() => toggle(member.userId)}
                className={`flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${
                  on ? 'bg-raised text-content' : 'text-muted'
                }`}
              >
                <Avatar name={member.name} seed={member.userId} avatar={member.avatar} size="sm" />
                <span className="min-w-0 flex-1 truncate text-content">{member.name}</span>
                <span className="truncate text-xs text-faint">@{member.username}</span>
                <span
                  aria-hidden="true"
                  className={`grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] transition-colors ${
                    on ? 'border-accent bg-accent text-accent-contrast' : 'border-line'
                  }`}
                >
                  {on ? '✓' : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {people.length === 0 ? (
        <p className="px-2 text-xs text-faint">Nobody here by that name.</p>
      ) : null}
      <Button size="sm" onClick={begin} disabled={picked.length === 0 || start.isPending}>
        {startLabel(picked.length)}
      </Button>
      {start.error ? (
        <InlineError>
          {start.error instanceof ApiError ? start.error.message : 'That did not start. Try again.'}
        </InlineError>
      ) : null}
    </div>
  );
}

/** What the button says for how many are picked. */
function startLabel(count: number): string {
  if (count === 0) return 'Pick someone';
  if (count === 1) return 'Message them';
  return `Start a group of ${count + 1}`;
}

/** Whether this role may start a conversation: members and up; a guest answers. */
export function mayStart(role: Parameters<typeof can>[0] | undefined): boolean {
  return role !== undefined && can(role, 'direct:create');
}
