'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { ACCOUNT_EVENTS_KEY, AccountActivity } from '../../features/account/account-activity.tsx';
import { AccountCopy } from '../../features/account/account-copy.tsx';
import { ApiTokens } from '../../features/account/api-tokens.tsx';
import { BoardsYouWatch } from '../../features/account/boards-you-watch.tsx';
import { CalendarFeed } from '../../features/account/calendar-feed.tsx';
import { DeleteAccount } from '../../features/account/delete-account.tsx';
import { JumpToSetting } from '../../features/account/jump-to-setting.tsx';
import { LanguagePicker } from '../../features/account/language-picker.tsx';
import { LocalTimeSetting } from '../../features/account/local-time.tsx';
import { NotificationSettings } from '../../features/account/notification-settings.tsx';
import { PasskeySettings } from '../../features/account/passkeys.tsx';
import { PushPauseSetting } from '../../features/account/push-pause-setting.tsx';
import { QuietHoursSetting } from '../../features/account/quiet-hours-setting.tsx';
import { TabOrderSetting } from '../../features/account/tab-order-setting.tsx';
import { TimeOffSetting } from '../../features/account/time-off-setting.tsx';
import { TwoFactorSettings } from '../../features/account/two-factor.tsx';
import { UsernameField } from '../../features/account/username-field.tsx';
import { WeeklySummarySetting } from '../../features/account/weekly-summary.tsx';
import { SavedRepliesSetting } from '../../features/replies/saved-replies-setting.tsx';
import { StatusSetting } from '../../features/status/status-setting.tsx';
import { AvatarPicker } from '../../features/welcome/avatar-picker.tsx';
import { ApiError, call, type Me } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { lastTheme, useApplyTheme } from '../../lib/theme.ts';

/**
 * Account settings.
 *
 * Three things live here because they are the three a signed-in person needs
 * and could not previously do: change their display name, change their
 * password, and see and revoke the sessions attached to their account.
 *
 * Email is shown but not editable. It is the login identifier and the key
 * invitations are addressed to, so changing it needs a verification
 * round-trip; offering a field that silently breaks both would be worse than
 * not offering one.
 */
export default function AccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  useApplyTheme(lastTheme());

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => call(contracts['auth.me']),
    retry: false,
  });

  // Signed out, so there is no account to show.
  useEffect(() => {
    if (me.isError) router.replace('/login');
  }, [me.isError, router]);

  if (!me.data) return null;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <nav className="text-sm text-faint">
        <Link
          href="/workspaces"
          className="rounded transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          Workspaces
        </Link>
        <span aria-hidden="true" className="mx-2 text-line">
          /
        </span>
        <span className="text-muted">Account</span>
      </nav>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-content">Account</h1>

      {me.data.user.sandboxUntil ? (
        <SandboxAccount user={me.data.user} />
      ) : (
        <FullAccount user={me.data.user} onSaved={() => queryClient.invalidateQueries()} />
      )}
    </main>
  );
}

/**
 * A visitor's sandbox: only what it can change. Its name, password, sign-in
 * methods, tokens and the rest need an account of its own, so they are not
 * offered only to be refused.
 */
function SandboxAccount({ user }: { user: Me['user'] }) {
  return (
    <>
      <p className="mt-4 max-w-prose text-sm text-muted">
        This is a sandbox for trying Robis. Its name, sign-in and most settings need an account of
        your own; the rest is here to try.
      </p>
      <Section title="Profile picture" id="picture">
        <div className="max-w-md">
          <AvatarPicker user={user} align="start" patternsOnly />
        </div>
      </Section>
      <Section title="Local time" id="local-time">
        <LocalTimeSetting />
      </Section>
      <Section title="Language" id="language">
        <LanguagePicker />
      </Section>
      {/* Seen only in the sandbox's own workspace, so it is here to try. */}
      <Section title="Time off" id="time-off">
        <TimeOffSetting />
      </Section>
    </>
  );
}

function FullAccount({ user, onSaved }: { user: Me['user']; onSaved: () => void }) {
  // In the order and groups of the Jump to list (lib/account-sections.ts):
  // you, signing in, being told of things, and your data.
  return (
    <>
      <JumpToSetting />
      <ProfileSection user={user} onSaved={onSaved} />
      <Section title="Profile picture" id="picture">
        <div className="max-w-md">
          <AvatarPicker user={user} align="start" />
        </div>
      </Section>
      <Section title="Status" id="status">
        <StatusSetting />
      </Section>
      <Section title="Saved replies" id="saved-replies">
        <SavedRepliesSetting />
      </Section>
      <Section title="Local time" id="local-time">
        <LocalTimeSetting />
      </Section>
      <Section title="Language" id="language">
        <LanguagePicker />
      </Section>
      <Section title="Phone tabs" id="phone-tabs">
        <TabOrderSetting />
      </Section>
      <Section title="Time off" id="time-off">
        <TimeOffSetting />
      </Section>
      <PasswordSection />
      <Section title="Two-factor sign-in" id="two-factor">
        <TwoFactorSettings />
      </Section>
      <Section title="Passkeys" id="passkeys">
        <PasskeySettings />
      </Section>
      <SessionsSection />
      <Section title="API tokens" id="tokens">
        <ApiTokens />
      </Section>
      <Section title="Sign-in history" id="history">
        <AccountActivity />
      </Section>
      <Section title="Notifications" id="notifications">
        <div className="space-y-6">
          <NotificationSettings />
          <BoardsYouWatch />
        </div>
      </Section>
      <Section title="Quiet hours" id="quiet-hours">
        <div className="space-y-4">
          <PushPauseSetting />
          <QuietHoursSetting />
        </div>
      </Section>
      <Section title="Weekly summary" id="weekly-summary">
        <WeeklySummarySetting />
      </Section>
      <Section title="Calendar feed" id="calendar">
        <CalendarFeed />
      </Section>
      <Section title="A copy of your account" id="copy">
        <AccountCopy />
      </Section>
      <DeleteAccount me={{ user }} />
    </>
  );
}

function ProfileSection({ user, onSaved }: { user: Me['user']; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username);
  const [saved, setSaved] = useState(false);

  const nextUsername = username.trim().toLowerCase();

  const save = useMutation({
    mutationFn: () =>
      call(contracts['auth.updateMe'], {
        body: {
          ...(name.trim() !== user.name ? { name: name.trim() } : {}),
          ...(nextUsername !== user.username ? { username: nextUsername } : {}),
        },
      }),
    onSuccess: () => {
      setSaved(true);
      onSaved();
    },
  });

  const unchanged =
    name.trim() === '' || (name.trim() === user.name && nextUsername === user.username);

  return (
    <Section title="Profile" id="profile">
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (!unchanged) save.mutate();
        }}
        className="space-y-4"
      >
        <Labelled label="Email">
          {(id) => (
            <>
              {/* Read-only rather than absent: people look here to check
                  which account they are signed in as. */}
              <input
                id={id}
                value={user.email}
                readOnly
                disabled
                className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-faint"
              />
              <p className="mt-1 text-xs text-faint">
                Email cannot be changed yet - it is the login identifier.
              </p>

              <VerificationStatus verified={user.emailVerified} />
            </>
          )}
        </Labelled>

        <Labelled label="Display name">
          {(id) => (
            <input
              id={id}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
              maxLength={80}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            />
          )}
        </Labelled>

        <UsernameField
          value={username}
          onChange={(next) => {
            setUsername(next);
            setSaved(false);
          }}
          current={user.username}
        />

        <Row>
          <button type="submit" disabled={unchanged || save.isPending} className={PRIMARY}>
            Save
          </button>
          {saved && !save.isPending && <Note>Saved.</Note>}
          <Failure error={save.error} />
        </Row>
      </form>
    </Section>
  );
}

/**
 * Whether the address has been confirmed, and a way to resend the link.
 *
 * Phrased as information rather than a warning. Nothing in Robis is gated on a
 * verified address, so a red banner demanding action would be a lie about the
 * consequences of ignoring it.
 */
function VerificationStatus({ verified }: { verified: boolean }) {
  const [sent, setSent] = useState(false);

  const resend = useMutation({
    mutationFn: () => call(contracts['auth.resendVerification']),
    onSuccess: () => setSent(true),
  });

  if (verified) {
    return <p className="mt-2 text-xs text-muted">This address is verified.</p>;
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="text-xs text-faint">Not verified yet.</p>

      {sent ? (
        <span className="text-xs text-muted">Link sent. Check your email.</span>
      ) : (
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending}
          className="rounded text-xs text-accent-soft underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {resend.isPending ? 'Sending…' : 'Send a verification link'}
        </button>
      )}

      <Failure error={resend.error} />
    </div>
  );
}

function PasswordSection() {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);

  const change = useMutation({
    mutationFn: () =>
      call(contracts['auth.changePassword'], {
        body: { currentPassword: current, newPassword: next },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(true);
    },
  });

  // Checked here as well as on the server: the confirmation field exists only
  // to catch a typo, so it never needs to be sent.
  const mismatch = confirm.length > 0 && next !== confirm;
  const ready = current.length > 0 && next.length >= 12 && next === confirm;

  return (
    <Section title="Password" id="password">
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (ready) change.mutate();
        }}
        className="space-y-4"
      >
        <Labelled label="Current password">
          {(id) => (
            <PasswordInput
              id={id}
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
            />
          )}
        </Labelled>

        <Labelled label="New password">
          {(id) => (
            <>
              <PasswordInput id={id} value={next} onChange={setNext} autoComplete="new-password" />
              <p className="mt-1 text-xs text-faint">At least 12 characters.</p>
            </>
          )}
        </Labelled>

        <Labelled label="Confirm new password">
          {(id) => (
            <>
              <PasswordInput
                id={id}
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
              />
              {mismatch && <p className="mt-1 text-xs text-danger-soft">Passwords do not match.</p>}
            </>
          )}
        </Labelled>

        <Row>
          <button type="submit" disabled={!ready || change.isPending} className={PRIMARY}>
            Change password
          </button>
          {done && !change.isPending && (
            <Note>Password changed. Every other session was signed out.</Note>
          )}
          <Failure error={change.error} />
        </Row>
      </form>
    </Section>
  );
}

function SessionsSection() {
  const queryClient = useQueryClient();

  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: () => call(contracts['auth.sessions']),
  });

  const revoke = useMutation({
    mutationFn: () => call(contracts['auth.revokeSessions']),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
  });

  const endOne = useMutation({
    mutationFn: (sessionId: string) =>
      call(contracts['auth.revokeSession'], { params: { sessionId } }).catch((error: unknown) => {
        // Already gone (a second click, or ended elsewhere): what was asked is done.
        if (error instanceof ApiError && error.status === 404) return { ok: true as const };
        throw error;
      }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
  });

  const rows = sessions.data?.sessions ?? [];
  const others = rows.filter((row) => !row.current).length;

  return (
    <Section title="Active sessions" id="sessions">
      <p className="mb-3 text-sm text-faint">
        Every browser signed in to this account. Sessions are held server-side, so signing one out
        takes effect immediately rather than waiting for a token to expire.
      </p>

      <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
        {rows.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0">
              <span className="block truncate text-sm text-content">
                {describeAgent(session.userAgent)}
              </span>
              <span className="text-xs tabular-nums text-faint">
                Last used {formatDateTime(session.lastUsedAt)}
              </span>
            </span>

            {session.current ? (
              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent-soft">
                This device
              </span>
            ) : (
              <button
                type="button"
                disabled={endOne.isPending}
                onClick={() => endOne.mutate(session.id)}
                aria-label={`Sign out ${describeAgent(session.userAgent)}, last used ${formatDateTime(session.lastUsedAt)}`}
                className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:border-danger hover:text-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>

      <Row>
        <button
          type="button"
          disabled={others === 0 || revoke.isPending}
          onClick={() => revoke.mutate()}
          className="rounded-md border border-line bg-surface px-4 py-2 text-sm text-muted transition-colors hover:border-danger hover:text-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 disabled:hover:border-line disabled:hover:text-muted"
        >
          {others === 0
            ? 'No other sessions'
            : `Sign out ${others} other ${others === 1 ? 'session' : 'sessions'}`}
        </button>
        <Failure error={revoke.error ?? endOne.error} />
      </Row>
    </Section>
  );
}

/**
 * A readable name for a user agent string.
 *
 * Deliberately crude. Parsing user agents properly is a losing game, and the
 * only question being answered here is "is that row me or not", which a family
 * name answers well enough.
 */
function describeAgent(agent: string | null): string {
  if (!agent) return 'Unknown device';

  // Ordered, because these strings overlap by design: every Chrome agent also
  // claims Safari, and every Edge agent also claims Chrome. First match wins.
  const match = (table: [RegExp, string][]) =>
    table.find(([pattern]) => pattern.test(agent))?.[1] ?? null;

  const browser =
    match([
      [/edg\//i, 'Edge'],
      [/chrome|crios/i, 'Chrome'],
      [/firefox|fxios/i, 'Firefox'],
      [/safari/i, 'Safari'],
    ]) ?? 'Browser';

  const platform = match([
    [/iphone|ipad/i, 'iOS'],
    [/android/i, 'Android'],
    [/mac os x/i, 'macOS'],
    [/windows/i, 'Windows'],
    [/linux/i, 'Linux'],
  ]);

  return platform ? `${browser} on ${platform}` : browser;
}

function Section({
  title,
  id,
  children,
}: {
  title: string;
  /** For a link straight to it, as the two-factor ones are. */
  id?: string;
  children: React.ReactNode;
}) {
  return (
    // A calm group: its name above, the settings on one raised panel.
    <section id={id} className="mt-8 scroll-mt-6 sm:mt-10">
      <h2 className="mb-2.5 text-sm font-semibold text-content">{title}</h2>
      <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        {children}
      </div>
    </section>
  );
}

/**
 * A labelled field.
 *
 * The control is passed as a function of its id so the `label` can point at it
 * with `htmlFor`. Wrapping the input in the label instead would associate them
 * implicitly, which is valid HTML but weaker: some assistive tech handles the
 * explicit form more reliably, and a static checker can verify it.
 */
function Labelled({
  label,
  children,
}: {
  label: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="mt-4 flex flex-wrap items-center gap-3">{children}</div>;
}

function Note({ children }: { children: React.ReactNode }) {
  return <span className="text-sm text-faint">{children}</span>;
}

function Failure({ error }: { error: unknown }) {
  if (!error) return null;

  return (
    <span role="alert" className="text-sm text-danger-soft">
      {error instanceof ApiError || error instanceof Error ? error.message : 'Something went wrong'}
    </span>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
}) {
  return (
    <input
      id={id}
      type="password"
      value={value}
      autoComplete={autoComplete}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
    />
  );
}

/** The one solid action in a group (docs/DESIGN.md). */
const PRIMARY =
  'rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast shadow-card transition-[background-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
