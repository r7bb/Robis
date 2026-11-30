'use client';

import { contracts, TRIAGE_ROTA_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { usePeople } from '../../lib/use-people.ts';

const SMALL =
  'min-h-6 rounded px-1.5 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/**
 * Whose week it is on the board's triage rota, and for those who may set up
 * triage, the rota itself: people take a week each, in the order ticked,
 * starting this week, and whoever's week it is hears of each arrival.
 */
export function TriageRota({
  workspaceId,
  projectId,
  rota,
  watcher,
  canSet,
}: {
  workspaceId: string;
  projectId: string;
  rota: readonly string[];
  watcher: { id: string; name: string } | null;
  canSet: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setEditing(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span>{watcher ? `Watching this week: ${watcher.name}` : 'Nobody watches triage yet'}</span>
      {canSet && !editing ? (
        <button ref={opener} type="button" onClick={() => setEditing(true)} className={SMALL}>
          {rota.length > 0 ? 'Change the rota' : 'Set up a rota'}
        </button>
      ) : null}
      {editing ? (
        <RotaForm workspaceId={workspaceId} projectId={projectId} rota={rota} onDone={close} />
      ) : null}
    </div>
  );
}

function RotaForm({
  workspaceId,
  projectId,
  rota,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  rota: readonly string[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { list } = usePeople(workspaceId);
  const people = list.filter((member) => member.kind === 'human');
  const [chosen, setChosen] = useState<string[]>([...rota]);
  const box = useRef<HTMLFieldSetElement>(null);
  useEffect(() => box.current?.querySelector<HTMLInputElement>('input')?.focus(), []);
  const save = useMutation({
    mutationFn: () =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { triageRota: chosen },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['triage', workspaceId, projectId] }),
      ]);
      onDone();
    },
  });

  function toggle(userId: string) {
    setChosen((now) =>
      now.includes(userId) ? now.filter((id) => id !== userId) : [...now, userId],
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  }

  return (
    <form
      onSubmit={submit}
      className="basis-full space-y-2 rounded-md border border-line bg-raised px-3 py-2"
    >
      <fieldset ref={box} className="space-y-1">
        <legend className="mb-1 text-xs text-content">
          Who watches triage, a week each in the order ticked, from this week
        </legend>
        {people.map((member) => {
          const turn = chosen.indexOf(member.userId);
          return (
            <label key={member.userId} className="flex min-h-6 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={turn >= 0}
                disabled={turn < 0 && chosen.length >= TRIAGE_ROTA_MAX}
                onChange={() => toggle(member.userId)}
                className="accent-accent"
              />
              <span className="text-content">{member.name}</span>
              {turn >= 0 ? (
                <span className="text-xs text-faint">
                  {turn === 0 ? 'this week' : `week ${turn + 1}`}
                </span>
              ) : null}
            </label>
          );
        })}
      </fieldset>
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className={SMALL}>
          Not now
        </button>
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : chosen.length === 0 ? 'Clear the rota' : 'Save the rota'}
        </button>
      </div>
    </form>
  );
}
