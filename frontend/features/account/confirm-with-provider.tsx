'use client';

import { canConfirmWith, contracts, type SignInProvider } from '@robis/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  CONFIRM_RETURN_KEY,
  type ConfirmationMode,
  confirmationMode,
  returnSection,
} from '../../lib/provider-confirmation.ts';

/**
 * "Is it you?" for an account with no password of its own: sign in again
 * with a provider linked to it, which counts once, within five minutes, in
 * this browser. GitHub cannot be made to ask again, so it is not offered;
 * with only GitHub linked, the person is told to set a password. The page
 * notes which section asked, and comes back to it.
 */

export const SIGN_IN_METHODS_KEY = ['sign-in-methods'];

const BUTTON =
  'rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-content transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export function useSignInMethods() {
  return useQuery({
    queryKey: SIGN_IN_METHODS_KEY,
    queryFn: () => call(contracts['signInMethods.list'], {}),
  });
}

/** How this section asks "is it you?"; the password until the methods are known. */
export function useConfirmationMode(): ConfirmationMode {
  const methods = useSignInMethods().data;
  return methods ? confirmationMode(methods) : 'password';
}

/** Whether the page is back from confirming with a provider for this section. */
export function isReturningTo(section: string): boolean {
  if (!new URLSearchParams(window.location.search).has('confirmed')) return false;
  return returnSection(window.sessionStorage.getItem(CONFIRM_RETURN_KEY)) === section;
}

/** Back from the provider to the section that asked: scroll to it, once. */
function useBackTo(section: string) {
  useEffect(() => {
    if (!isReturningTo(section)) return;
    const params = new URLSearchParams(window.location.search);
    window.sessionStorage.removeItem(CONFIRM_RETURN_KEY);
    params.delete('confirmed');
    const query = params.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
    );
    document.getElementById(section)?.scrollIntoView({ block: 'start' });
  }, [section]);
}

export function ConfirmWithProvider({ section }: { section: string }) {
  const { t } = useT();
  const methods = useSignInMethods().data;
  const [going, setGoing] = useState<SignInProvider | null>(null);
  useBackTo(section);
  const confirm = useMutation({
    mutationFn: (provider: SignInProvider) =>
      call(contracts['signInMethods.confirm'], { params: { provider } }),
    onMutate: (provider) => setGoing(provider),
    onSuccess: ({ url }) => {
      window.sessionStorage.setItem(CONFIRM_RETURN_KEY, section);
      window.location.assign(url);
    },
    onError: () => setGoing(null),
  });
  if (!methods) return null;
  const mode = confirmationMode(methods);

  if (mode === 'confirmed') {
    return (
      <p role="status" className="text-sm text-content">
        {t('confirmWith.done')}
      </p>
    );
  }
  if (mode === 'none') return <p className="text-sm text-muted">{t('confirmWith.none')}</p>;
  if (mode === 'set_password') {
    return <p className="max-w-prose text-sm text-muted">{t('confirmWith.setPassword')}</p>;
  }
  if (mode === 'password') return null;

  return (
    <div className="space-y-2">
      <p className="max-w-prose text-sm text-muted">{t('confirmWith.lead')}</p>
      <div className="flex flex-wrap gap-2">
        {methods.linked
          .filter((link) => canConfirmWith(link.provider))
          .map((link) => (
            <button
              key={link.provider}
              type="button"
              className={BUTTON}
              disabled={going !== null}
              onClick={() => confirm.mutate(link.provider)}
            >
              {going === link.provider
                ? t('confirmWith.going', { name: link.label })
                : t('confirmWith.button', { name: link.label })}
            </button>
          ))}
      </div>
      <div aria-live="polite">
        {confirm.error ? (
          <p className="text-sm text-danger-soft">
            {confirm.error instanceof ApiError ? confirm.error.message : t('confirmWith.failed')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
