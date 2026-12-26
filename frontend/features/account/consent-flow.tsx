'use client';

import { contracts, MINIMUM_AGE } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { AuthButton, AuthError, AuthNotice } from '../../components/auth-shell.tsx';
import { FrontDoor, FrontDoorBlank } from '../../components/front-door/front-door.tsx';
import { agreeWords } from '../../lib/agree-words.ts';
import { ApiError, call, type Me } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { meQuery } from '../../lib/me-query.ts';
import { PasswordStep } from './password-step.tsx';
import { UsernameField } from './username-field.tsx';

/**
 * What an account settles before anything else, asked only when it is
 * needed: its own password, for an account whose password was set for it;
 * agreeing to the current terms (after they change, or for an
 * account from before agreement was kept), then keeping or changing a
 * username that was given rather than chosen. Then on to `next`.
 *
 * The terms wording, like the pages it links to, is a draft pending legal
 * review; so is the minimum age.
 */

const LINK = 'whitespace-nowrap text-content underline underline-offset-2';

function TermsStep({ me, onDone }: { me: Me; onDone: () => void }) {
  const { t, locale } = useT();
  const words = agreeWords(MINIMUM_AGE, locale);
  const [confirmed, setConfirmed] = useState(false);
  const agree = useMutation({
    mutationFn: () =>
      call(contracts['auth.consent'], {
        body: { termsVersion: me.user.consent.current, ageConfirmed: true },
      }),
    onSuccess: onDone,
  });

  const before = me.user.consent.termsVersion;
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (confirmed) agree.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-4">
      <AuthNotice>
        {before ? t('consent.changed', { version: before }) : t('consent.recorded')}
      </AuthNotice>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          required
          className="mt-0.5 h-4 w-4 accent-[var(--accent,currentColor)]"
        />
        <span>
          {words.before}
          <Link href="/terms" className={LINK}>
            {words.terms}
          </Link>
          {words.between}
          <Link href="/privacy" className={LINK}>
            {words.privacy}
          </Link>
          {words.after}
        </span>
      </label>
      {agree.isError && <AuthError message={messageOf(agree.error, t('auth.failed'))} />}
      <AuthButton disabled={!confirmed || agree.isPending}>{t('consent.agree')}</AuthButton>
    </form>
  );
}

function UsernameStep({ me, onDone }: { me: Me; onDone: () => void }) {
  const { t } = useT();
  const [changing, setChanging] = useState(false);
  const [username, setUsername] = useState(me.user.username);

  const keep = useMutation({
    mutationFn: () => call(contracts['auth.confirmUsername']),
    onSuccess: onDone,
  });
  const change = useMutation({
    mutationFn: () =>
      call(contracts['auth.updateMe'], { body: { username: username.trim().toLowerCase() } }),
    onSuccess: onDone,
  });
  const error = keep.error ?? change.error;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (changing) change.mutate();
    else keep.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-4">
      <AuthNotice>{t('consent.usernameGiven', { username: me.user.username })}</AuthNotice>
      {changing ? (
        <UsernameField value={username} onChange={setUsername} current={me.user.username} />
      ) : null}
      {error && <AuthError message={messageOf(error, t('auth.failed'))} />}
      <AuthButton disabled={keep.isPending || change.isPending}>
        {changing ? t('consent.saveUsername') : t('consent.keep', { username: me.user.username })}
      </AuthButton>
      <button
        type="button"
        onClick={() => setChanging((now) => !now)}
        className="w-full text-sm text-muted underline-offset-4 transition-colors hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        {changing ? t('consent.keepMine') : t('consent.chooseOther')}
      </button>
    </form>
  );
}

/** The server's own reason, or the words for when there is none. */
function messageOf(error: unknown, otherwise: string): string {
  return error instanceof ApiError ? error.message : otherwise;
}

export function ConsentFlow({ next }: { next: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useT();
  const me = useQuery({
    ...meQuery(),
    retry: false,
  });

  const unauthenticated = me.isError;
  const user = me.data?.user;
  const settled = Boolean(user?.passwordChosen && !user.consent.needed && user.usernameConfirmed);

  useEffect(() => {
    if (unauthenticated) router.replace('/login');
    else if (settled) router.replace(next);
  }, [unauthenticated, settled, next, router]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['me'] });

  if (!me.data || settled) return <FrontDoorBlank />;

  if (!me.data.user.passwordChosen) {
    return (
      <FrontDoor
        door="consent"
        title={t('consent.passwordTitle')}
        subtitle={t('consent.passwordSubtitle')}
      >
        <PasswordStep username={me.data.user.email} onDone={refresh} />
      </FrontDoor>
    );
  }

  return me.data.user.consent.needed ? (
    <FrontDoor door="consent" title={t('consent.termsTitle')} subtitle={t('consent.termsSubtitle')}>
      <TermsStep me={me.data} onDone={refresh} />
    </FrontDoor>
  ) : (
    <FrontDoor
      door="consent"
      title={t('consent.usernameTitle')}
      subtitle={t('consent.usernameSubtitle')}
    >
      <UsernameStep me={me.data} onDone={refresh} />
    </FrontDoor>
  );
}
