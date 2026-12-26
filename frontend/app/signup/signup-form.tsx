'use client';

import { contracts, MINIMUM_AGE, TERMS_VERSION } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import { AuthButton, AuthField } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { UsernameField } from '../../features/account/username-field.tsx';
import { agreeWords } from '../../lib/agree-words.ts';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { getSyncEngine } from '../../lib/sync.ts';

/**
 * Finishing a sign-up, from the link that was mailed. The link stands for
 * the address (opening it proves the inbox), so this asks for everything
 * else: a name, a username, a password, and the age and terms question.
 * The terms wording and the minimum age are drafts pending legal review.
 */
export function SignupForm({ token }: { token: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [error, setError] = useState<{ message: string; linkGone: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const ids = useId();
  const { t, locale } = useT();
  const agree = agreeWords(MINIMUM_AGE, locale);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The age box is required, so the browser will not submit without it.
    if (!token || !ageConfirmed) return;
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await call(contracts['auth.register'], {
        body: {
          token,
          name,
          username: username.trim().toLowerCase(),
          password,
          ageConfirmed: true,
          // The terms this page showed, so a stale page cannot agree to
          // something that has since changed.
          termsVersion: TERMS_VERSION,
        },
      });
      await getSyncEngine().claimFor(signedIn.user.id);
      await queryClient.invalidateQueries();
      // A new account goes on to its first run (C5).
      router.replace('/first-run');
    } catch (cause) {
      setError({
        message: cause instanceof ApiError ? cause.message : t('auth.failed'),
        linkGone: cause instanceof ApiError && cause.code === 'signup_link_invalid',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FrontDoor door="signup" subtitle={t('signup.subtitle')}>
      {!token ? (
        <p role="alert" className="mt-6 text-sm text-muted">
          {t('signup.needsLink')}{' '}
          <Link
            href="/login?mode=register"
            className="whitespace-nowrap text-content underline underline-offset-2"
          >
            {t('auth.startAgain')}
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-3">
          <AuthField
            id={`${ids}-name`}
            label={t('signup.name')}
            value={name}
            onChange={setName}
            autoComplete="name"
            required
          />
          <UsernameField value={username} onChange={setUsername} />
          <AuthField
            id={`${ids}-password`}
            label={t('auth.password')}
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            required
          />
          <label className="flex items-start gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(event) => setAgeConfirmed(event.target.checked)}
              required
              className="mt-0.5 h-4 w-4 accent-[var(--accent,currentColor)]"
            />
            <span>
              {/* Spaces inside the words, not whitespace-only text between
                  the links, which some name readers drop ("thetermsand"). */}
              {agree.before}
              <Link href="/terms" className="text-content underline underline-offset-2">
                {agree.terms}
              </Link>
              {agree.between}
              <Link href="/privacy" className="text-content underline underline-offset-2">
                {agree.privacy}
              </Link>
              {agree.after}
            </span>
          </label>

          {error && (
            <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-soft">
              {error.message}
              {error.linkGone && (
                <>
                  {' '}
                  <Link href="/login?mode=register" className="underline underline-offset-2">
                    {t('signup.newLink')}
                  </Link>
                </>
              )}
            </p>
          )}

          <AuthButton disabled={submitting}>
            {submitting ? t('auth.working') : t('signup.create')}
          </AuthButton>
        </form>
      )}
    </FrontDoor>
  );
}
