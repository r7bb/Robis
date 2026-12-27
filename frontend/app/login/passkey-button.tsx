'use client';

import { contracts } from '@robis/shared';
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import { useEffect, useState } from 'react';
import { AUTH_SECONDARY_BUTTON } from '../../components/auth-shell.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Sign in with a passkey (C4): no address asked, as the passkey says whose
 * it is. Shown only where the browser can use one. Closing the browser's
 * prompt is not an error worth a red box.
 */
export function PasskeyButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: (userId: string) => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const { t } = useT();
  const [supported, setSupported] = useState(false);
  const [working, setWorking] = useState(false);
  useEffect(() => setSupported(browserSupportsWebAuthn()), []);
  if (!supported) return null;

  async function signIn() {
    onError(null);
    setWorking(true);
    try {
      const { challengeId, options } = await call(contracts['auth.passkeyOptions'], {});
      const response = await startAuthentication({ optionsJSON: options as never });
      const signedIn = await call(contracts['auth.passkeyLogin'], {
        body: { challengeId, response: response as never },
      });
      await onSignedIn(signedIn.user.id);
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'NotAllowedError') return;
      onError(cause instanceof ApiError ? cause.message : t('passkeyLogin.failed'));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mt-4">
      <div className="flex items-center gap-3 text-xs text-faint" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        {t('passkeyLogin.or')}
        <span className="h-px flex-1 bg-line" />
      </div>
      <button
        type="button"
        onClick={signIn}
        disabled={working}
        data-door-button=""
        className={`mt-4 ${AUTH_SECONDARY_BUTTON}`}
      >
        {working ? t('passkeyLogin.waiting') : t('passkeyLogin.signIn')}
      </button>
    </div>
  );
}
