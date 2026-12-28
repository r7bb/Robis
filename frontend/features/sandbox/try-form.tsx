'use client';

import { contracts, MINIMUM_AGE, SANDBOX_HOURS, TERMS_VERSION } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { AuthButton, AuthError, AuthLink } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';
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
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not reach Robis. Check your connection and try again.',
      );
      setStarting(false);
    }
  }

  if (offered.data && !offered.data.sandbox) {
    return (
      <FrontDoor door="try" subtitle="Try Robis without an account.">
        <p className="mt-6 text-sm text-muted">
          Trying Robis without an account is not offered on this server.
        </p>
        <p className="mt-4 text-sm">
          <AuthLink href="/login">Sign in or create an account</AuthLink>
        </p>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="try"
      subtitle="Try Robis without an account."
      footer={
        <>
          Have an account? <AuthLink href="/login">Sign in</AuthLink>
        </>
      }
    >
      <ul className="mt-6 space-y-2 text-sm text-muted">
        {SANDBOX_HOLDS.map((line) => (
          <li key={line} className="flex gap-2">
            <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      {carried ? <CarriedNote carried={carried} /> : null}
      {session.data?.signedIn ? <SignedInNote /> : null}
      <p className="mt-4 text-sm text-muted">
        After {SANDBOX_HOURS} hours the sandbox and everything in it is removed. You can end it
        sooner, and some things, such as inviting people, need a real account.
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <label className="flex items-start gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            // Not the native `required`: an unticked required box counts as
            // invalid from the first paint, so it was read as an error before
            // anyone touched it. Start trying stays disabled until it is
            // ticked, so the form is never sent without it.
            aria-required="true"
            className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
          />
          {/* The spaces sit inside the words, not in whitespace-only text
              between the links, which some name readers drop ("thetermsand"). */}
          <span>
            {`I am at least ${MINIMUM_AGE}, and I agree to the `}
            <Link href="/terms" className={LINK}>
              terms
            </Link>
            {' and the '}
            <Link href="/privacy" className={LINK}>
              privacy notice
            </Link>
            .
          </span>
        </label>
        {error && <AuthError message={error} />}
        <AuthButton disabled={!confirmed || starting}>
          {starting ? 'Setting it up…' : 'Start trying'}
        </AuthButton>
      </form>
    </FrontDoor>
  );
}

/** What the visitor brought from the landing, and where the sandbox will open with it. */
function CarriedNote({ carried }: { carried: Carried }) {
  const note = carriedNote(carried);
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
const SIGNED_IN_NOTE =
  'You are signed in. Trying starts a separate sandbox and signs you out of your account on this browser; sign in again afterwards to get back.';

function SignedInNote() {
  return (
    <p
      data-try-signed-in=""
      className="mt-4 rounded-lg border border-line bg-raised p-3 text-sm text-muted"
    >
      {SIGNED_IN_NOTE} <AuthLink href="/workspaces">Open your workspaces</AuthLink>
    </p>
  );
}
