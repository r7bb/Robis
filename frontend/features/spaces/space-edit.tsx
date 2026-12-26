'use client';

import { contracts, SPACE_DESCRIPTION_MAX_LENGTH, SPACE_NAME_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { FIELD, type Space, spacesKey } from './spaces-model.ts';

/** Only what was changed, so two admins editing at once keep each other's work. */
function changesTo(space: Space, name: string, description: string) {
  const next = { name: name.trim(), description: description.trim() };
  const changed = {
    name: next.name === space.name ? undefined : next.name,
    description: next.description === space.description ? undefined : next.description,
  };
  // Nothing changed: send the name as it is, which the server takes as no change.
  return changed.name === undefined && changed.description === undefined
    ? { name: next.name }
    : changed;
}

/**
 * Renaming a space or changing what it is for, in place of its heading.
 * For admins: the server says no to anyone else. Escape or Cancel leaves
 * it as it was.
 */
export function SpaceEdit({
  workspaceId,
  space,
  onDone,
}: {
  workspaceId: string;
  space: Space;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [name, setName] = useState(space.name);
  const [description, setDescription] = useState(space.description);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.select(), []);
  const save = useMutation({
    mutationFn: () =>
      call(contracts['spaces.update'], {
        params: { workspaceId, spaceId: space.id },
        body: changesTo(space, name, description),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      onDone();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) save.mutate();
  }
  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
      aria-label={t('space.edit')}
      className="mt-2 rounded-xl border border-line bg-raised p-4 shadow-sm"
    >
      <label className="block text-xs font-medium text-muted">
        {t('spaces.name')}
        <input
          ref={first}
          className={`${FIELD} mt-1`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={SPACE_NAME_MAX_LENGTH}
          required
        />
      </label>
      <label className="mt-3 block text-xs font-medium text-muted">
        {t('spaces.purpose')}
        <input
          className={`${FIELD} mt-1`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={SPACE_DESCRIPTION_MAX_LENGTH}
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending || !name.trim()}
          className="rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {save.isPending ? t('space.saving') : t('releases.save')}
        </button>
        <button type="button" onClick={onDone} className="text-sm text-muted hover:text-content">
          {t('spaces.cancel')}
        </button>
      </div>
      {save.error ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {save.error instanceof ApiError ? save.error.message : t('space.saveFailed')}
        </p>
      ) : null}
    </form>
  );
}
