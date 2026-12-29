'use client';

import { contracts, THEME_LIST, type ThemeId } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { rememberTheme } from '../lib/theme.ts';

/**
 * Theme switcher for a workspace, on the General tab of its settings.
 *
 * The theme is a property of the workspace, not of the viewer, so everyone in
 * it sees the same thing and it needs `workspace:update` to change, the same
 * permission as renaming. Without it the choices show, the current one
 * marked, but cannot be pressed. A per-person preference is Appearance, on
 * the account page.
 */
export function ThemePicker({
  workspaceId,
  current,
  canEdit,
}: {
  workspaceId: string;
  current: ThemeId;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();

  const setTheme = useMutation({
    mutationFn: (theme: ThemeId) =>
      call(contracts['workspaces.update'], { params: { workspaceId }, body: { theme } }),
    // Paint immediately; the refetch below only confirms it.
    onMutate: (theme) => rememberTheme(theme),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });

  return (
    <fieldset>
      <legend className="text-sm font-medium text-content">{t('nav.theme')}</legend>
      {canEdit ? null : <p className="mt-1 text-sm text-muted">{t('theme.readOnly')}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {THEME_LIST.map((theme) => {
          const active = theme.id === current;

          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => setTheme.mutate(theme.id)}
              aria-pressed={active}
              disabled={!canEdit}
              className={[
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition disabled:cursor-default',
                active
                  ? 'border-accent text-content'
                  : 'border-line text-muted enabled:hover:border-faint enabled:hover:text-content',
              ].join(' ')}
            >
              <span
                aria-hidden
                className="h-4 w-4 rounded-full ring-1 ring-black/20"
                style={{ backgroundColor: theme.swatch }}
              />
              {t(`theme.${theme.id}`)}
            </button>
          );
        })}
      </div>

      {setTheme.isError && (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {(setTheme.error as Error).message}
        </p>
      )}
    </fieldset>
  );
}
