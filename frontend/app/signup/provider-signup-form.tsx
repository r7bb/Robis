'use client';

import { contracts, TERMS_VERSION } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { AuthButton, AuthError, AuthField } from '../../components/auth-shell.tsx';
import { FrontDoor, FrontDoorBlank } from '../../components/front-door/front-door.tsx';
import { UsernameField } from '../../features/account/username-field.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { getSyncEngine } from '../../lib/sync.ts';
import { AgreeBox } from './agree-box.tsx';

/**
 * Finishing a sign-up that started with Google, GitHub or a company's own
 * sign-in. The provider vouched for the address, so this asks for the
 * rest, as the emailed link's form does: a name, a username, and the age
 * and terms question. No password: the account signs in with its provider,
 * and its owner may set one later from a reset link.
 */
export function ProviderSignupForm() {
  const { t } = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useId();
  const waiting = useQuery({
    queryKey: ['provider-sign-up'],
    queryFn: () => call(contracts['auth.providerSignup']),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The name the provider gave, offered once; the person may change it.
  const suggested = waiting.data?.name ?? '';
  useEffect(() => {
    if (suggested) setName((current) => current || suggested);
  }, [suggested]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ageConfirmed) return;
    setError(null);
    setSubmitting(true);
    try {
      const made = await call(contracts['auth.providerRegister'], {
        body: {
          name,
          username: username.trim().toLowerCase(),
          ageConfirmed: true,
          termsVersion: TERMS_VERSION,
        },
      });
      await getSyncEngine().claimFor(made.user.id);
      await queryClient.invalidateQueries();
      router.replace('/first-run');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('auth.failed'));
    } finally {
      setSubmitting(false);
    }
  }

  if (waiting.isPending) return <FrontDoorBlank />;
  if (!waiting.data) {
    return (
      <FrontDoor door="signup" subtitle={t('signup.subtitle')}>
        <p role="alert" className="mt-6 text-sm text-muted">
          {t('providerSignup.gone')}{' '}
          <Link
            href="/login"
            className="whitespace-nowrap text-content underline underline-offset-2"
          >
            {t('auth.startAgain')}
          </Link>
          .
        </p>
      </FrontDoor>
    );
  }

  const label = waiting.data.label;
  return (
    <FrontDoor door="signup" subtitle={t('providerSignup.subtitle', { name: label })}>
      <form onSubmit={onSubmit} className="mt-6 space-y-3">
        <AuthField
          id={`${ids}-email`}
          label={t('auth.email')}
          type="email"
          value={waiting.data.email}
          onChange={() => undefined}
          autoComplete="email"
          readOnly
          hint={t('providerSignup.emailHint', { name: label })}
        />
        <AuthField
          id={`${ids}-name`}
          label={t('signup.name')}
          value={name}
          onChange={setName}
          autoComplete="name"
          required
        />
        <UsernameField value={username} onChange={setUsername} />
        <AgreeBox checked={ageConfirmed} onChange={setAgeConfirmed} />
        {error && <AuthError message={error} />}
        <AuthButton disabled={submitting}>
          {submitting ? t('auth.working') : t('signup.create')}
        </AuthButton>
      </form>
    </FrontDoor>
  );
}
