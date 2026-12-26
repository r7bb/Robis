'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Where a new token may reach: every workspace you are in (null), or only
 * those ticked. A token kept to some is refused everywhere else, as if it
 * were no token at all, so a script for one workspace cannot read another.
 */

const WORKSPACES_KEY = ['workspaces'] as const;

export function useMyWorkspaces() {
  return useQuery({
    queryKey: WORKSPACES_KEY,
    queryFn: () => call(contracts['workspaces.list']),
  });
}

export function TokenWorkspaces({
  value,
  onChange,
}: {
  value: readonly string[] | null;
  onChange: (next: string[] | null) => void;
}) {
  const { t } = useT();
  const workspaces = useMyWorkspaces();
  const list = workspaces.data?.workspaces ?? [];
  // With one workspace there is nothing to choose between.
  if (list.length < 2) return null;
  const some = value !== null;
  const toggle = (id: string, on: boolean) => {
    const now = value ?? [];
    onChange(on ? [...now, id] : now.filter((kept) => kept !== id));
  };

  return (
    <fieldset className="space-y-2 text-sm text-content">
      <legend className="text-xs text-faint">{t('tokens.reaches')}</legend>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input type="radio" name="token-reach" checked={!some} onChange={() => onChange(null)} />
          {t('tokens.reachesEvery')}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="token-reach" checked={some} onChange={() => onChange([])} />
          {t('tokens.reachesSome')}
        </label>
      </div>
      {some ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pl-1">
          {list.map((workspace) => (
            <li key={workspace.id}>
              <label className="flex items-center gap-2 text-muted">
                <input
                  type="checkbox"
                  checked={value.includes(workspace.id)}
                  onChange={(event) => toggle(workspace.id, event.target.checked)}
                />
                {workspace.name}
              </label>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
