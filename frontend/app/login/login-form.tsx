'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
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
import { usePageTitle } from '../../lib/page-title.ts';
import {
  type ReturnedProblem,
  returnedProblem,
  twoFactorChallengeIn,
  withoutReturn,
} from '../../lib/sign-in-problems.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { AskInvite } from './ask-invite.tsx';
import { CodeStep } from './code-step.tsx';
import { PasskeyButton } from './passkey-button.tsx';
import { ProviderButtons } from './provider-buttons.tsx';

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
  // The server names the tab in English; this names it in the chosen language,
  // and again when the page switches between signing in and creating an account.
  usePageTitle(t(mode === 'login' ? 'tab.signIn' : 'tab.createAccount'));
  const [email, setEmail] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const { inviteOnly, sandbox, providers } = useSignupMode(mode === 'register');
  const [password, setPassword] = useState('');
  /** The address a sign-up link went to, once one has. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** The password was right and the account asks for a code too (C4). */
  const [challenge, setChallenge] = useState<string | null>(null);
  /** Why a sign-in with Google, GitHub or a company's sign-in came back unfinished. */
  const [returned, setReturned] = useState<ReturnedProblem | null>(null);
  const ids = useId();

  useReturnFromProvider(setReturned, setChallenge);

  /** A message of this page's own, in place of one the provider's return brought. */
  function showError(message: string | null) {
    setReturned(null);
    setError(message);
  }

  const shownError = error ?? returnedMessage(returned, providers, t);

  /** Signed in: the same next steps whether it took one step or two. */
  async function enter(userId: string) {
    // Offline data left by a different account on this browser must not be
    // shown to this person, or sent under their session.
    await getSyncEngine().claimFor(userId);

    // The session cookie changed, so anything cached under the old identity
    // goes, rather than showing for a moment until it is fetched again.
    queryClient.clear();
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
    showError(null);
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

  /** From signing in to asking for an account, or back. */
  function switchMode() {
    const next = mode === 'login' ? 'register' : 'login';
    setMode(next);
    showModeInAddress(next);
    setError(null);
    setSentTo(null);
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
      <ProviderButtons
        providers={mode === 'register' && sentTo ? [] : providers}
        onError={showError}
      />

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

          {shownError && <AuthError message={shownError} />}

          <AuthButton disabled={submitting}>{submitLabel(mode, submitting, t)}</AuthButton>
        </form>
      )}

      {mode === 'register' && !sentTo && <AskInvite shown={inviteOnly} email={email} />}

      {mode === 'login' && <PasskeyButton onSignedIn={enter} onError={showError} />}

      {mode === 'login' && (
        <p className="mt-4 text-sm">
          <AuthLink href="/forgot-password">{t('login.forgot')}</AuthLink>
        </p>
      )}

      <button type="button" onClick={switchMode} className={`mt-4 text-sm ${AUTH_LINK}`}>
        {mode === 'login' ? t('login.needAccount') : t('login.haveAccount')}
      </button>

      <TryFirst shown={sandbox} />
    </FrontDoor>
  );
}

/** The main button's words: busy, sign in, or send the sign-up link. */
function submitLabel(mode: Mode, submitting: boolean, t: ReturnType<typeof useT>['t']): string {
  if (submitting) return t('auth.working');
  return mode === 'login' ? t('auth.signIn') : t('login.sendLink');
}

/** What the page says about a provider's unfinished sign-in, naming the provider. */
function returnedMessage(
  returned: ReturnedProblem | null,
  providers: readonly { id: string; label: string }[],
  t: ReturnType<typeof useT>['t'],
): string | null {
  if (!returned) return null;
  const label = providers.find((provider) => provider.id === returned.provider)?.label;
  return t(returned.key, { name: label ?? t('signInProblem.theProvider') });
}

/**
 * Back from a provider: a problem in the query, or the code step's
 * challenge in the fragment. Read once, then taken out of the address.
 */
function useReturnFromProvider(
  onProblem: (problem: ReturnedProblem) => void,
  onChallenge: (challenge: string) => void,
) {
  useEffect(() => {
    const problem = returnedProblem(window.location.search);
    const waiting = twoFactorChallengeIn(window.location.hash);
    if (problem) onProblem(problem);
    if (waiting) onChallenge(waiting);
    if (problem || waiting) {
      const clean = withoutReturn(window.location.href);
      window.history.replaceState(null, '', waiting ? clean.replace(/#.*$/, '') : clean);
    }
  }, [onProblem, onChallenge]);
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
    providers: mode.data?.providers ?? [],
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
