'use client';

import { can, contracts, type Role, TEMPLATE_DETAILS } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import {
  BOARD_STARTS,
  type BoardStart,
  boardStartLabel,
  savedStart,
  savedTemplateId,
} from '../../lib/new-board.ts';
import { useMyId } from '../../lib/use-people.ts';

const PILL =
  'cursor-pointer rounded-full border border-line px-2 py-1 text-[11px] text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

/** "3 starter issues", and whether triage comes on with it. */
function savedLine(template: Saved) {
  const issues = template.issueCount === 1 ? '1 issue' : `${template.issueCount} issues`;
  const parts = [
    template.description,
    `${issues} to start with`,
    template.triageEnabled ? 'triage on' : null,
  ];
  return `${parts.filter(Boolean).join('. ')}.`;
}

type Saved = { description: string | null; issueCount: number; triageEnabled: boolean };

/** What the chosen start brings, in a sentence. */
function startLine(value: BoardStart, chosen: Saved | null): string {
  if (value === 'blank') return 'An empty board.';
  if (chosen) return savedLine(chosen);
  if (savedTemplateId(value)) return 'That template has gone.';
  const builtIn = TEMPLATE_DETAILS[value as keyof typeof TEMPLATE_DETAILS];
  return `${builtIn.description} ${builtIn.issues.length} starter issues.`;
}

/**
 * How a new board begins: empty, a built-in template's starter issues, or
 * a board the workspace saved as a template. Native radios, so arrow keys
 * move between them; the one chosen says what it brings, and a saved one can
 * be removed by whoever saved it or an admin.
 */
export function BoardStartChoice({
  workspaceId,
  role,
  value,
  onChange,
  disabled,
}: {
  workspaceId: string;
  role: Role | undefined;
  value: BoardStart;
  onChange: (start: BoardStart) => void;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const me = useMyId();
  // Asked twice: a removed template cannot be had back.
  const [confirming, setConfirming] = useState<string | null>(null);
  const saved = useQuery({
    queryKey: ['board-templates', workspaceId],
    queryFn: () => call(contracts['boardTemplates.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  const templates = saved.data?.templates ?? [];
  const chosenId = savedTemplateId(value);
  const chosen = templates.find((t) => t.id === chosenId) ?? null;
  const remove = useMutation({
    mutationFn: (templateId: string) =>
      call(contracts['boardTemplates.remove'], { params: { workspaceId, templateId } }),
    onSuccess: () => {
      setConfirming(null);
      onChange('blank');
      return queryClient.invalidateQueries({ queryKey: ['board-templates', workspaceId] });
    },
  });
  const mayRemove =
    chosen !== null &&
    (chosen.createdBy === me || (role !== undefined && can(role, 'project:delete')));

  return (
    <fieldset disabled={disabled} className="space-y-1 px-0.5 disabled:opacity-60">
      <legend className="sr-only">Start it with</legend>
      <div className="flex flex-wrap gap-1">
        {BOARD_STARTS.map((start) => (
          <label key={start} className={PILL}>
            <input
              type="radio"
              name="board-start"
              value={start}
              checked={value === start}
              onChange={() => onChange(start)}
              className="sr-only"
            />
            {boardStartLabel(start)}
          </label>
        ))}
        {templates.map((template) => (
          <label key={template.id} className={PILL}>
            <input
              type="radio"
              name="board-start"
              value={savedStart(template.id)}
              checked={value === savedStart(template.id)}
              onChange={() => onChange(savedStart(template.id))}
              className="sr-only"
            />
            {template.name}
          </label>
        ))}
      </div>
      <p className="px-1 text-[11px] text-faint">
        {startLine(value, chosen)}
        {mayRemove && chosen ? (
          <button
            type="button"
            onClick={() =>
              confirming === chosen.id ? remove.mutate(chosen.id) : setConfirming(chosen.id)
            }
            disabled={remove.isPending}
            className="ml-1.5 text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {confirming === chosen.id ? 'Remove for good?' : 'Remove template'}
          </button>
        ) : null}
      </p>
      {remove.isError ? (
        <p role="alert" className="px-1 text-[11px] text-danger-soft">
          {(remove.error as Error).message}
        </p>
      ) : null}
    </fieldset>
  );
}
