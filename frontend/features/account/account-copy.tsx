'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';
import {
  ConfirmWithProvider,
  SIGN_IN_METHODS_KEY,
  useConfirmationMode,
} from './confirm-with-provider.tsx';

/**
 * Download a copy of your account: the details Robis keeps on the account
 * itself, as one JSON file, after your password. What you wrote in a workspace is the
 * workspace's, and leaves in its own export.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

const messageOf = (error: unknown, otherwise: string) =>
  error instanceof ApiError ? error.message : otherwise;

export function AccountCopy() {
  const { t } = useT();
  const client = useQueryClient();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(false);
  const mode = useConfirmationMode();
  const asksPassword = mode === 'password';
  const twoFactor = useQuery({
    queryKey: ['two-factor'],
    queryFn: () => call(contracts['twoFactor.state'], {}),
    enabled: mode === 'confirmed',
  });
  // Confirmed with a provider in place of the password: two-factor still asks for its code.
  const asksCode = mode === 'confirmed' && (twoFactor.data?.enabled ?? false);
  const ready = asksPassword
    ? password.length > 0
    : mode === 'confirmed' && (!asksCode || code.trim().length > 0);

  const download = useMutation({
    onMutate: () => setSaved(false),
    mutationFn: () =>
      call(contracts['account.export'], {
        body: { password, ...(asksCode ? { code: code.trim() } : {}) },
      }),
    onSuccess: (copy) => {
      const day = String(copy.exportedAt).slice(0, 10);
      saveFile(`robis-account-${day}.json`, JSON.stringify(copy, null, 2), 'application/json');
      setPassword('');
      setCode('');
      setSaved(true);
      void client.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
    // A confirmation with a provider counts once: show what is left after trying.
    onSettled: () => client.invalidateQueries({ queryKey: SIGN_IN_METHODS_KEY }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || download.isPending) return;
    download.mutate();
  }

  return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm text-muted">{t('accountCopy.lead')}</p>
      {asksPassword ? null : <ConfirmWithProvider section="copy" />}
      <form onSubmit={submit} className="space-y-3" aria-label={t('accountCopy.form')}>
        {asksPassword ? (
          <label className="block max-w-sm text-xs text-faint">
            {t('delete.password')}
            <input
              className={`${FIELD} mt-1`}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        ) : null}
        {asksCode ? (
          <label className="block max-w-sm text-xs text-faint">
            {t('signInMethods.code')}
            <input
              className={`${FIELD} mt-1`}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        ) : null}
        <button type="submit" className={BUTTON} disabled={download.isPending || !ready}>
          {download.isPending ? t('accountCopy.gathering') : t('accountCopy.download')}
        </button>
      </form>
      {download.error ? (
        <p role="alert" className="text-sm text-danger-soft">
          {messageOf(download.error, t('accountCopy.failed'))}
        </p>
      ) : null}
      <p role="status" className={saved ? 'text-sm text-muted' : 'sr-only'}>
        {saved ? t('accountCopy.saved') : ''}
      </p>
    </div>
  );
}
