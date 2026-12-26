'use client';

import { contracts } from '@robis/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthButton, AuthLink, AuthNotice } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Confirm an address from a mailed link.
 *
 * Unlike the reset flow there is nothing to fill in, so the page spends the
 * token on arrival and reports what happened. Three states, all of them real:
 * working, confirmed, and a failure that names the likely cause.
 */
export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<VerifyLoading />}>
      <Verify />
    </Suspense>
  );
}

function VerifyLoading() {
  const { t } = useT();
  return <VerifyShell>{t('verify.loading')}</VerifyShell>;
}

function VerifyShell({ children }: { children: React.ReactNode }) {
  const { t } = useT();
  return (
    <FrontDoor door="verify" title={t('verify.title')} subtitle={t('verify.subtitle')}>
      <div className="mt-3">
        <AuthNotice>{children}</AuthNotice>
      </div>
    </FrontDoor>
  );
}

type State = 'ready' | 'working' | 'verified' | 'failed';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<State>(token ? 'ready' : 'failed');
  const [message, setMessage] = useState<string | null>(null);
  const { t } = useT();

  /**
   * Confirmed by a click, not on page load.
   *
   * The token is single-use, so whatever spends it first wins -- and plenty of
   * things open a link before its recipient does, including corporate mail
   * scanners that execute JavaScript. Spending it in an effect lets one of
   * those burn the link; a button means the person did it.
   */
  async function confirm() {
    setState('working');

    try {
      await call(contracts['auth.verifyEmail'], { body: { token } });
      setState('verified');
    } catch (cause: unknown) {
      setMessage(cause instanceof ApiError ? cause.message : t('auth.failed'));
      setState('failed');
    }
  }

  if (state === 'ready') {
    return (
      <FrontDoor door="verify" title={t('verify.title')} subtitle={t('verify.subtitle')}>
        <div className="mt-3 space-y-4">
          <AuthNotice>{t('verify.lead')}</AuthNotice>

          <AuthButton type="button" onClick={confirm}>
            {t('verify.confirm')}
          </AuthButton>
        </div>
      </FrontDoor>
    );
  }

  if (state === 'working') return <VerifyShell>{t('verify.confirming')}</VerifyShell>;

  if (state === 'verified') {
    return (
      <FrontDoor door="verify" title={t('verify.confirmed')} subtitle={t('verify.subtitle')}>
        <div className="mt-3 space-y-4">
          <AuthNotice>{t('verify.thanks')}</AuthNotice>

          <Link
            href="/workspaces"
            className="block w-full rounded-md bg-accent px-3 py-2 text-center text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none"
          >
            {t('verify.toWorkspaces')}
          </Link>
        </div>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="verify"
      title={t('verify.failed')}
      subtitle={t('verify.subtitle')}
      footer={<AuthLink href="/account">{t('verify.newLink')}</AuthLink>}
    >
      <div className="mt-3 space-y-3">
        <AuthNotice>
          {token ? (message ?? t('verify.noLonger')) : t('auth.missingToken')}
        </AuthNotice>

        <p className="text-xs text-faint">{t('verify.expiry')}</p>
      </div>
    </FrontDoor>
  );
}
