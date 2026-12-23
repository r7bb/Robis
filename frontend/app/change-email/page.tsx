'use client';

import { contracts } from '@robis/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthButton, AuthLink, AuthNotice } from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';

/**
 * Confirm a new email address from the link mailed to it. As on the
 * verification page, the link is spent by a button and not on arrival, so a
 * mail scanner that opens links cannot use it up.
 */
export default function ChangeEmailPage() {
  return (
    <Suspense fallback={<Shell>Loading…</Shell>}>
      <Confirm />
    </Suspense>
  );
}

const TITLE = 'Your new email address';
const SUBTITLE = 'Confirm the move.';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <FrontDoor door="change-email" title={TITLE} subtitle={SUBTITLE}>
      <div className="mt-3">
        <AuthNotice>{children}</AuthNotice>
      </div>
    </FrontDoor>
  );
}

type State =
  | { kind: 'ready' }
  | { kind: 'working' }
  | { kind: 'moved'; email: string }
  | { kind: 'failed'; message: string };

function Confirm() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<State>(
    token ? { kind: 'ready' } : { kind: 'failed', message: 'The address is missing its token.' },
  );

  async function confirm() {
    setState({ kind: 'working' });
    try {
      const { email } = await call(contracts['auth.confirmEmailChange'], { body: { token } });
      setState({ kind: 'moved', email });
    } catch (cause: unknown) {
      setState({
        kind: 'failed',
        message:
          cause instanceof ApiError ? cause.message : 'Robis could not finish that. Try again.',
      });
    }
  }

  if (state.kind === 'ready') {
    return (
      <FrontDoor door="change-email" title={TITLE} subtitle={SUBTITLE}>
        <div className="mt-3 space-y-4">
          <AuthNotice>
            Confirming makes this the address of your Robis account. From then on you sign in with
            it, and mail from Robis comes here.
          </AuthNotice>
          <AuthButton type="button" onClick={confirm}>
            Use this address
          </AuthButton>
        </div>
      </FrontDoor>
    );
  }

  if (state.kind === 'working') return <Shell>Confirming…</Shell>;

  if (state.kind === 'moved') {
    return (
      <FrontDoor door="change-email" title="Address changed" subtitle={SUBTITLE}>
        <div className="mt-3 space-y-4">
          <AuthNotice>
            Your account now uses <span className="break-all">{state.email}</span>. Sign in with it
            from now on.
          </AuthNotice>
          <Link
            href="/account"
            className="block w-full rounded-md bg-accent px-3 py-2 text-center text-sm font-medium text-accent-contrast transition hover:bg-accent-hover active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface motion-reduce:transition-none"
          >
            Go to your account
          </Link>
        </div>
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="change-email"
      title="That link did not work"
      subtitle={SUBTITLE}
      footer={<AuthLink href="/account">Ask again from your account</AuthLink>}
    >
      <div className="mt-3 space-y-3">
        <AuthNotice>{state.message}</AuthNotice>
        <p className="text-xs text-faint">
          A link works once, for 24 hours, and only for the latest change you asked for. Your
          account keeps its old address until one works.
        </p>
      </div>
    </FrontDoor>
  );
}
