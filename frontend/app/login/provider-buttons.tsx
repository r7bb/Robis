'use client';

import { contracts, type SignInProvider } from '@robis/shared';
import { useState } from 'react';
import { AUTH_SECONDARY_BUTTON } from '../../components/auth-shell.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * "Continue with Google", "Continue with GitHub" and the company's own
 * sign-in: only those the server offers, on signing in and signing up
 * alike. Each asks the API for the provider's page and goes there; the
 * provider sends the browser back to the API, which sends it on.
 */

type Offered = { id: SignInProvider; label: string };

export function ProviderButtons({
  providers,
  onError,
}: {
  providers: readonly Offered[];
  onError: (message: string | null) => void;
}) {
  const { t } = useT();
  const [going, setGoing] = useState<SignInProvider | null>(null);
  if (providers.length === 0) return null;

  async function go(provider: Offered) {
    onError(null);
    setGoing(provider.id);
    try {
      const { url } = await call(contracts['auth.providerStart'], {
        params: { provider: provider.id },
      });
      window.location.assign(url);
    } catch (cause) {
      setGoing(null);
      onError(cause instanceof ApiError ? cause.message : t('auth.failed'));
    }
  }

  return (
    <div className="mt-6">
      <div className="space-y-2">
        {providers.map((provider) => (
          <button
            key={provider.id}
            type="button"
            onClick={() => go(provider)}
            disabled={going !== null}
            data-door-button=""
            className={AUTH_SECONDARY_BUTTON}
          >
            {going === provider.id
              ? t('login.goingTo', { name: provider.label })
              : t('login.continueWith', { name: provider.label })}
          </button>
        ))}
      </div>
      <div className="mt-6 flex items-center gap-3 text-xs text-faint" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        {t('passkeyLogin.or')}
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
