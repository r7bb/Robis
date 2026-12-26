'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * One passkey on the account page: its name and dates, with Rename (in
 * place, Escape to leave it as it was) and Remove.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';
const QUIET_BUTTON =
  'rounded-md border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';
/** As the server keeps it. */
const NAME_MAX = 60;

type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

export function PasskeyRow({
  passkey,
  removing,
  onRemove,
  onRenamed,
}: {
  passkey: Passkey;
  removing: boolean;
  onRemove: () => void;
  onRenamed: () => void;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const rename = useMutation({
    mutationFn: (name: string) =>
      call(contracts['passkeys.rename'], { params: { passkeyId: passkey.id }, body: { name } }),
    onSuccess: () => {
      setDraft(null);
      onRenamed();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = draft?.trim() ?? '';
    if (!name || rename.isPending) return;
    if (name === passkey.name) return setDraft(null);
    rename.mutate(name);
  }

  if (draft !== null) {
    return (
      <li className="px-3 py-2.5">
        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            className={FIELD}
            aria-label={t('passkeys.newName', { name: passkey.name })}
            value={draft}
            maxLength={NAME_MAX}
            // biome-ignore lint/a11y/noAutofocus: opened by asking to rename it
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null);
            }}
          />
          <button
            type="submit"
            className={QUIET_BUTTON}
            disabled={!draft.trim() || rename.isPending}
          >
            {t('passkeys.save')}
          </button>
          <button type="button" className={QUIET_BUTTON} onClick={() => setDraft(null)}>
            {t('passkeys.cancel')}
          </button>
        </form>
        {rename.error ? (
          <p role="alert" className="mt-1.5 text-xs text-danger-soft">
            {rename.error instanceof ApiError ? rename.error.message : t('passkeys.renameFailed')}
          </p>
        ) : null}
      </li>
    );
  }

  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm text-content">{passkey.name}</p>
        <p className="text-xs text-faint">
          {passkey.lastUsedAt
            ? t('passkeys.addedUsed', {
                date: formatDate(passkey.createdAt),
                used: formatDate(passkey.lastUsedAt),
              })
            : t('passkeys.addedUnused', { date: formatDate(passkey.createdAt) })}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          className={QUIET_BUTTON}
          onClick={() => {
            rename.reset();
            setDraft(passkey.name);
          }}
          aria-label={t('passkeys.renameLabel', { name: passkey.name })}
        >
          {t('passkeys.rename')}
        </button>
        <button
          type="button"
          className={QUIET_BUTTON}
          disabled={removing}
          onClick={onRemove}
          aria-label={t('passkeys.removeLabel', { name: passkey.name })}
        >
          {t('passkeys.remove')}
        </button>
      </div>
    </li>
  );
}
