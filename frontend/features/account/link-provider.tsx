'use client';

import { contracts, type SignInProvider } from '@robis/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ConfirmWithProvider, useConfirmationMode } from './confirm-with-provider.tsx';

/**
 * Linking Google, GitHub or a company's own sign-in to this account: the
 * password again (and a code, with two-factor on), as for a passkey, then
 * off to the provider, which sends the browser back to the account page.
 * An account with no password confirms with a provider it has linked
 * already instead.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

type Offered = { id: SignInProvider; label: string };

export function LinkProvider({ providers }: { providers: readonly Offered[] }) {
  const { t } = useT();
  const mode = useConfirmationMode();
  const ids = useId();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [going, setGoing] = useState<Offered | null>(null);
  const twoFactor = useQuery({
    queryKey: ['two-factor'],
    queryFn: () => call(contracts['twoFactor.state'], {}),
  });
  const needsCode = twoFactor.data?.enabled ?? false;
  const link = useMutation({
    mutationFn: (provider: Offered) =>
      call(contracts['signInMethods.link'], {
        params: { provider: provider.id },
        body: { password, ...(needsCode ? { code } : {}) },
      }),
    onMutate: (provider) => setGoing(provider),
    // Off to the provider; it sends the browser back to this page.
    onSuccess: ({ url }) => window.location.assign(url),
    onError: () => setGoing(null),
  });

  if (mode === 'none') {
    return <p className="text-sm text-muted">{t('signInMethods.needsPassword')}</p>;
  }
  if (mode === 'provider' || mode === 'set_password') {
    return <ConfirmWithProvider section="sign-in-methods" />;
  }

  const asksPassword = mode === 'password';
  const ready = (!asksPassword || password.length > 0) && (!needsCode || code.trim().length > 0);

  return (
    <form
      onSubmit={(event: FormEvent) => event.preventDefault()}
      className="space-y-3 rounded-lg border border-line/70 bg-surface p-3"
      aria-labelledby={`${ids}-heading`}
    >
      <p id={`${ids}-heading`} className="text-sm font-medium text-content">
        {t('signInMethods.linkHeading')}
      </p>
      {asksPassword ? null : <ConfirmWithProvider section="sign-in-methods" />}
      <div className="grid gap-3 sm:grid-cols-2">
        {asksPassword ? (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">
              {t('signInMethods.yourPassword')}
            </span>
            <input
              className={FIELD}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
        ) : null}
        {needsCode ? (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">
              {t('signInMethods.code')}
            </span>
            <input
              className={FIELD}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
          </label>
        ) : null}
      </div>
      <div aria-live="polite">
        {link.error ? (
          <p className="text-sm text-danger-soft">
            {link.error instanceof ApiError ? link.error.message : t('signInMethods.failed')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {providers.map((provider) => (
          <button
            key={provider.id}
            type="button"
            className={BUTTON}
            disabled={!ready || link.isPending || going !== null}
            onClick={() => link.mutate(provider)}
          >
            {going?.id === provider.id
              ? t('signInMethods.going', { name: provider.label })
              : t('signInMethods.link', { name: provider.label })}
          </button>
        ))}
      </div>
    </form>
  );
}
