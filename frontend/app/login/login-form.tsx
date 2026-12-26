'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useId, useState } from 'react';
import {
  AUTH_LINK,
  AuthButton,
  AuthError,
  AuthField,
  AuthLink,
} from '../../components/auth-shell.tsx';
import { FrontDoor } from '../../components/front-door/front-door.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { getSyncEngine } from '../../lib/sync.ts';
import { doorTitle } from '../../lib/tab-title.ts';
import { AskInvite } from './ask-invite.tsx';
import { CodeStep } from './code-step.tsx';
import { PasskeyButton } from './passkey-button.tsx';

export type Mode = 'login' | 'register';

/**
 * The sign-in and sign-up form. `initialMode` comes from the page, which
 * reads `?mode=register` on the server, so the intro's "Create account"
 * lands on the sign-up form from the first paint.
 *
 * Signing up is email first: this asks only for the address and always
 * says "check your inbox", whatever the address, so the form cannot be
 * used to learn who has an account. The mailed link opens `/signup`,
 * where the name, username, password and the age and terms question are
 * asked.
 */
export function LoginForm({ initialMode }: { initialMode: Mode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useT();

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const { inviteOnly, sandbox } = useSignupMode(mode === 'register');
  const [password, setPassword] = useState('');
  /** The address a sign-up link went to, once one has. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** The password was right and the account asks for a code too (C4). */
  const [challenge, setChallenge] = useState<string | null>(null);
  const ids = useId();

  /** Signed in: the same next steps whether it took one step or two. */
  async function enter(userId: string) {
    // Offline data left by a different account on this browser must not be
    // shown to this person, or sent under their session.
    await getSyncEngine().claimFor(userId);

    // The session cookie changed, so anything cached under the old identity
    // is stale.
    await queryClient.invalidateQueries();
    router.replace('/workspaces');
  }

  /** The password step: in, or on to the code when the account asks for one. */
  async function withPassword() {
    const signedIn = await call(contracts['auth.login'], { body: { email, password } });
    if ('twoFactor' in signedIn) {
      setChallenge(signedIn.twoFactor.challenge);
      setPassword('');
      return;
    }
    await enter(signedIn.user.id);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        await call(contracts['auth.signup'], { body: signupBody(email, inviteCode) });
        setSentTo(email.trim());
        return;
      }
      await withPassword();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('login.unreachable'));
    } finally {
      setSubmitting(false);
    }
  }

  // The password was right and a code is owed: that is all the page asks.
  if (challenge) {
    return (
      <FrontDoor door="signin" subtitle={t('login.oneMoreStep')}>
        <CodeStep
          challenge={challenge}
          onSignedIn={enter}
          onRestart={(why) => {
            setChallenge(null);
            setError(why);
          }}
        />
      </FrontDoor>
    );
  }

  return (
    <FrontDoor
      door="signin"
      subtitle={mode === 'login' ? t('login.subtitle') : t('login.registerSubtitle')}
    >
      {mode === 'register' && sentTo ? (
        <SentPanel to={sentTo} onAgain={() => setSentTo(null)} />
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-3">
          <AuthField
            id={`${ids}-email`}
            label={t('auth.email')}
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            required
          />

          <InviteCodeField
            id={`${ids}-invite`}
            shown={inviteOnly}
            value={inviteCode}
            onChange={setInviteCode}
          />

          {mode === 'login' && (
            <AuthField
              id={`${ids}-password`}
              label={t('auth.password')}
              type="password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              required
            />
          )}

          {error && <AuthError message={error} />}

          <AuthButton disabled={submitting}>
            {submitting
              ? t('auth.working')
              : mode === 'login'
                ? t('auth.signIn')
                : t('login.sendLink')}
          </AuthButton>
        </form>
      )}

      {mode === 'register' && !sentTo && <AskInvite shown={inviteOnly} email={email} />}

      {mode === 'login' && <PasskeyButton onSignedIn={enter} onError={setError} />}

      {mode === 'login' && (
        <p className="mt-4 text-sm">
          <AuthLink href="/forgot-password">{t('login.forgot')}</AuthLink>
        </p>
      )}

      <button
        type="button"
        onClick={() => {
          const next = mode === 'login' ? 'register' : 'login';
          setMode(next);
          showModeInAddress(next);
          document.title = doorTitle(next);
          setError(null);
          setSentTo(null);
        }}
        className={`mt-4 text-sm ${AUTH_LINK}`}
      >
        {mode === 'login' ? t('login.needAccount') : t('login.haveAccount')}
      </button>

      <TryFirst shown={sandbox} />
    </FrontDoor>
  );
}

/**
 * Keeps the address in step with the form, so a reload or a shared link opens the same one.
 * `replaceState` rather than the router: the page is already right, and Next keeps its
 * own state in step with history calls, so there is no server round trip for nothing.
 */
function showModeInAddress(mode: Mode) {
  const url = new URL(window.location.href);
  if (mode === 'register') url.searchParams.set('mode', 'register');
  else url.searchParams.delete('mode');
  window.history.replaceState(null, '', url);
}

/** The sign-up request: the address, and the invite code when one was typed. */
function signupBody(email: string, inviteCode: string) {
  const code = inviteCode.trim();
  return code ? { email, inviteCode: code } : { email };
}

/** The invite code, while signing up takes one. */
function InviteCodeField({
  id,
  shown,
  value,
  onChange,
}: {
  id: string;
  shown: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useT();
  if (!shown) return null;
  return (
    <AuthField
      id={id}
      label={t('login.inviteCode')}
      value={value}
      onChange={onChange}
      autoComplete="off"
      hint={t('login.inviteHint')}
    />
  );
}

/** Whether signing up takes an invite code for now, and whether a visitor may try Robis first. */
function useSignupMode(registering: boolean) {
  const mode = useQuery({
    queryKey: ['signup-mode'],
    queryFn: () => call(contracts['auth.signupMode']),
    staleTime: Number.POSITIVE_INFINITY,
  });
  return {
    inviteOnly: registering && mode.data?.inviteOnly === true,
    sandbox: mode.data?.sandbox === true,
  };
}

/** The way in without an account, while the server offers sandboxes. */
function TryFirst({ shown }: { shown: boolean }) {
  const { t } = useT();
  if (!shown) return null;
  // One sentence for translating, with the link's place kept in it.
  const [before, after] = t('login.tryFirst').split('{link}');
  return (
    <p className="mt-6 border-t border-line pt-4 text-sm text-muted">
      {before}
      <AuthLink href="/try">{t('login.tryFirstLink')}</AuthLink>
      {after}
    </p>
  );
}

/** After an address is given for a new account: where the link went, and a way back. */
function SentPanel({ to, onAgain }: { to: string; onAgain: () => void }) {
  const { t } = useT();
  return (
    <div role="status" className="mt-6 rounded-md border border-line bg-raised px-4 py-3">
      <p className="text-sm font-medium text-content">{t('login.sentTitle')}</p>
      <p className="mt-1 text-sm text-muted">{t('login.sentBody', { address: to })}</p>
      <button type="button" onClick={onAgain} className={`mt-2 py-1 text-sm ${AUTH_LINK}`}>
        {t('login.otherAddress')}
      </button>
    </div>
  );
}
