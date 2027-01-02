'use client';

import { contracts, MINIMUM_AGE, SANDBOX_HOURS, TERMS_VERSION } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { AuthButton, AuthError, AuthLink } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { agreeWords } from '../../lib/agree-words.ts';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../lib/page-title.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { type Carried, carriedDestination, carriedNote, readCarried } from './carried.ts';
import { noteSandbox } from './sandbox-cookie.ts';
import { SANDBOX_HOLDS } from './sandbox-model.ts';

const LINK = 'whitespace-nowrap text-content underline underline-offset-2';

/**
 * Try Robis without an account: a sandbox with the demo workspace in it,
 * signed in at once, removed after a day. The same age and terms question
 * as signing up, and nothing else: no address, no password. The terms
 * wording is a draft pending legal review, like the pages it links to.
 */
export function TryForm() {
  const { t, locale } = useT();
  // The server names the tab in English; this names it in the chosen language.
  usePageTitle(t('tab.try'));
  const router = useRouter();
  const queryClient = useQueryClient();
  const offered = useQuery({
    queryKey: ['signup-mode'],
    queryFn: () => call(contracts['auth.signupMode']),
    staleTime: Number.POSITIVE_INFINITY,
  });
  // Someone already signed in is told first that trying signs them out here.
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => call(contracts['auth.session']),
    retry: false,
  });
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // What a landing demo sent along, read after the first paint since only the browser has the #.
  const [carried, setCarried] = useState<Carried | null>(null);
  useEffect(() => setCarried(readCarried(window.location.hash)), []);

  const agree = agreeWords(MINIMUM_AGE, locale);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!confirmed) return;
    setError(null);
    setStarting(true);
    try {
      const made = await call(contracts['auth.startSandbox'], {
        body: {
          ageConfirmed: true,
          termsVersion: TERMS_VERSION,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      // Offline data another account left on this browser is not shown here.
      await getSyncEngine().claimFor(made.user.id);
      await queryClient.invalidateQueries();
      // Noted for the server, so the sandbox's banner has its room from the first paint.
      noteSandbox(true);
      router.replace(carriedDestination(made.workspaceId, made.projectId, carried));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('login.unreachable'));
      setStarting(false);
    }
  }

  if (offered.data && !offered.data.sandbox) {
    return (
      <FrontDoor door="try" subtitle={t('try.subtitle')}>
        <p className="mt-6 text-sm text-muted">{t('try.notOffered')}</p>
        <p className="mt-4 text-sm">
          <AuthLink href="/login">{t('try.signInOrCreate')}</AuthLink>
        </p>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="try"
      subtitle={t('try.subtitle')}
      footer={
        <>
          {t('try.haveAccount')} <AuthLink href="/login">{t('try.signIn')}</AuthLink>
        </>
      }
    >
      <ul className="mt-6 space-y-2 text-sm text-muted">
        {SANDBOX_HOLDS.map((key) => (
          <li key={key} className="flex gap-2">
            <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
      {carried ? <CarriedNote carried={carried} /> : null}
      {session.data?.signedIn ? <SignedInNote /> : null}
      <p className="mt-4 text-sm text-muted">
        {t('try.removed', { hours: String(SANDBOX_HOURS) })}
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <label className="flex items-start gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            // Not the native `required`: an unticked required box counts as
            // invalid from the first paint, so it was read as an error before
            // anyone touched it. The start button stays disabled until it is
            // ticked, so the form is never sent without it.
            aria-required="true"
            className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
          />
          {/* The spaces sit inside the words, not in whitespace-only text
              between the links, which some name readers drop ("thetermsand"). */}
          <span>
            {agree.before}
            <Link href="/terms" className={LINK}>
              {agree.terms}
            </Link>
            {agree.between}
            <Link href="/privacy" className={LINK}>
              {agree.privacy}
            </Link>
            {agree.after}
          </span>
        </label>
        {error && <AuthError message={error} />}
        <AuthButton disabled={!confirmed || starting}>
          {starting ? t('try.starting') : t('try.start')}
        </AuthButton>
      </form>
    </FrontDoor>
  );
}

/** What the visitor brought from the landing, and where the sandbox will open with it. */
function CarriedNote({ carried }: { carried: Carried }) {
  const { locale } = useT();
  const note = carriedNote(carried, locale);
  return (
    <div className="mt-4 rounded-xl border border-line bg-raised px-4 py-3 text-sm">
      <p className="font-medium text-content">{note.heading}</p>
      <p className="mt-1 line-clamp-3 break-words text-muted">{note.body}</p>
      <p className="mt-2 text-muted">{note.next}</p>
    </div>
  );
}

/**
 * For someone already signed in: a sandbox is its own account, so starting
 * one signs this browser out of theirs. Said before they start, with the way
 * back to their own workspaces instead.
 */
function SignedInNote() {
  const { t } = useT();
  return (
    <p
      data-try-signed-in=""
      className="mt-4 rounded-lg border border-line bg-raised p-3 text-sm text-muted"
    >
      {t('try.signedIn')} <AuthLink href="/workspaces">{t('try.openWorkspaces')}</AuthLink>
    </p>
  );
}
