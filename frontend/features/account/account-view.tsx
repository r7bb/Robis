'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_ROOT,
  type AccountGroupId,
  groupNameKey,
  movedSectionHref,
  sectionTitleKey,
} from '../../lib/account-sections.ts';
import { ApiError, call, type Me } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import { meQuery } from '../../lib/me-query.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { lastTheme, useApplyTheme } from '../../lib/theme.ts';
import { SavedRepliesSetting } from '../replies/saved-replies-setting.tsx';
import { StatusSetting } from '../status/status-setting.tsx';
import { AvatarPicker } from '../welcome/avatar-picker.tsx';
import { PageTabs } from '../workspace/page-tabs.tsx';
import { ACCOUNT_EVENTS_KEY, AccountActivity } from './account-activity.tsx';
import { AccountCopy } from './account-copy.tsx';
import { ApiTokens } from './api-tokens.tsx';
import { AppearanceSetting } from './appearance-setting.tsx';
import { BoardsYouWatch } from './boards-you-watch.tsx';
import { CalendarFeed } from './calendar-feed.tsx';
import { DeleteAccount } from './delete-account.tsx';
import { EmailField } from './email-field.tsx';
import { InviteRequests } from './invite-requests.tsx';
import { LanguagePicker } from './language-picker.tsx';
import { LocalTimeSetting } from './local-time.tsx';
import { MailStopNotice } from './mail-stop-notice.tsx';
import { NotificationSettings } from './notification-settings.tsx';
import { PasskeySettings } from './passkeys.tsx';
import { PushPauseSetting } from './push-pause-setting.tsx';
import { QuietHoursSetting } from './quiet-hours-setting.tsx';
import { SignInMethods } from './sign-in-methods.tsx';
import { TabOrderSetting } from './tab-order-setting.tsx';
import { TimeOffSetting } from './time-off-setting.tsx';
import { TwoFactorSettings } from './two-factor.tsx';
import { UsernameField } from './username-field.tsx';
import { WeeklySummarySetting } from './weekly-summary.tsx';

/**
 * Account settings, over four pages that are tabs: You, Sign-in,
 * Notifications and Your data (lib/account-sections.ts). It used to be one
 * long page, so an old link such as `/account#passkeys` is sent on to the
 * page that now holds the section.
 *
 * Email is shown but not editable here: changing it needs a verification
 * round-trip (email-field.tsx), as it is the login identifier and the key
 * invitations are addressed to.
 */
export function AccountView({ group }: { group: AccountGroupId }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { t } = useT();

  useApplyTheme(lastTheme());
  usePageTitle(
    group === 'you' ? t('account.title') : `${t(groupNameKey(group))} · ${t('account.title')}`,
  );

  const me = useQuery({
    ...meQuery(),
    retry: false,
  });

  // Signed out, so there is no account to show.
  useEffect(() => {
    if (me.isError) router.replace('/login');
  }, [me.isError, router]);

  // A link from before the page was split lands on the tab that holds it,
  // whether it opens the page or only changes the # of one already open
  // (the account journey caught that one); a sandbox has only You, so its
  // other tabs lead there.
  const sandbox = Boolean(me.data?.user.sandboxUntil);
  useEffect(() => {
    if (sandbox && group !== 'you') {
      router.replace(ACCOUNT_ROOT);
      return;
    }
    const follow = () => {
      const moved = movedSectionHref(window.location.pathname, window.location.hash);
      if (moved) window.location.replace(moved);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [sandbox, group, router]);

  if (!me.data) return null;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <nav className="text-sm text-faint">
        <Link
          href="/workspaces"
          className="rounded transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('account.workspaces')}
        </Link>
        <span aria-hidden="true" className="mx-2 text-line">
          /
        </span>
        <span className="text-muted">{t('account.title')}</span>
      </nav>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-content">
        {t('account.title')}
      </h1>

      {me.data.user.sandboxUntil ? (
        <SandboxAccount user={me.data.user} />
      ) : (
        <>
          <div className="mt-4">
            <PageTabs
              tabs={ACCOUNT_GROUPS.map((entry) => ({
                path: entry.path,
                label: groupNameKey(entry.id),
              }))}
              label={t('account.settingsNav')}
              root={ACCOUNT_ROOT}
            />
          </div>
          <FullAccount
            group={group}
            user={me.data.user}
            onSaved={() => queryClient.invalidateQueries()}
          />
        </>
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
  const { t } = useT();
  return (
    <>
      <p className="mt-4 max-w-prose text-sm text-muted">{t('account.sandboxLead')}</p>
      <Section id="picture">
        <div className="max-w-md">
          <AvatarPicker user={user} align="start" patternsOnly />
        </div>
      </Section>
      <Section id="local-time">
        <LocalTimeSetting />
      </Section>
      <Section id="language">
        <LanguagePicker />
      </Section>
      <Section id="appearance">
        <AppearanceSetting />
      </Section>
      {/* Kept on the device, not the account, so a visitor on a phone can set it too. */}
      <Section id="phone-tabs">
        <TabOrderSetting />
      </Section>
      {/* Seen only in the sandbox's own workspace, so it is here to try. */}
      <Section id="time-off">
        <TimeOffSetting />
      </Section>
    </>
  );
}

function FullAccount({
  group,
  user,
  onSaved,
}: {
  group: AccountGroupId;
  user: Me['user'];
  onSaved: () => void;
}) {
  // One group at a time, each its own page, in the order and groups of
  // lib/account-sections.ts: you, signing in, being told of things, your data.
  return (
    <>
      {group === 'you' ? (
        <>
          <ProfileSection user={user} onSaved={onSaved} />
          <Section id="picture">
            <div className="max-w-md">
              <AvatarPicker user={user} align="start" />
            </div>
          </Section>
          <Section id="status">
            <StatusSetting />
          </Section>
          <Section id="saved-replies">
            <SavedRepliesSetting />
          </Section>
          <Section id="local-time">
            <LocalTimeSetting />
          </Section>
          <Section id="language">
            <LanguagePicker />
          </Section>
          <Section id="appearance">
            <AppearanceSetting />
          </Section>
          <Section id="phone-tabs">
            <TabOrderSetting />
          </Section>
          <Section id="time-off">
            <TimeOffSetting />
          </Section>
        </>
      ) : null}
      {group === 'signIn' ? (
        <>
          <PasswordSection />
          <Section id="two-factor">
            <TwoFactorSettings />
          </Section>
          <Section id="passkeys">
            <PasskeySettings />
          </Section>
          <Section id="sign-in-methods">
            <SignInMethods />
          </Section>
          <SessionsSection />
          <Section id="tokens">
            <ApiTokens />
          </Section>
          <Section id="history">
            <AccountActivity />
          </Section>
        </>
      ) : null}
      {group === 'notifications' ? (
        <>
          <Section id="notifications">
            <div className="space-y-6">
              <NotificationSettings />
              <BoardsYouWatch />
            </div>
          </Section>
          <Section id="quiet-hours">
            <div className="space-y-4">
              <PushPauseSetting />
              <QuietHoursSetting />
            </div>
          </Section>
          <Section id="weekly-summary">
            <WeeklySummarySetting />
          </Section>
          <Section id="calendar">
            <CalendarFeed />
          </Section>
        </>
      ) : null}
      {group === 'data' ? (
        <>
          <Section id="copy">
            <AccountCopy />
          </Section>
          <InviteRequests />
          <DeleteAccount me={{ user }} />
        </>
      ) : null}
    </>
  );
}

function ProfileSection({ user, onSaved }: { user: Me['user']; onSaved: () => void }) {
  const { t } = useT();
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
    <Section id="profile">
      <div className="mb-4">
        <EmailField
          email={user.email}
          pendingEmail={user.pendingEmail}
          status={<VerificationStatus verified={user.emailVerified} />}
          onChanged={onSaved}
        />
        {/* Only a confirmed address: one nobody has shown is theirs is not
            theirs to turn mail back on for. */}
        {user.emailVerified ? <MailStopNotice /> : null}
      </div>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (!unchanged) save.mutate();
        }}
        className="space-y-4"
      >
        <Labelled label={t('account.displayName')}>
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
            {t('account.save')}
          </button>
          {saved && !save.isPending && <Note>{t('account.saved')}</Note>}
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
  const { t } = useT();
  const [sent, setSent] = useState(false);

  const resend = useMutation({
    mutationFn: () => call(contracts['auth.resendVerification']),
    onSuccess: () => setSent(true),
  });

  if (verified) {
    return <p className="mt-2 text-xs text-muted">{t('account.verified')}</p>;
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="text-xs text-faint">{t('account.notVerified')}</p>

      {sent ? (
        <span className="text-xs text-muted">{t('account.linkSent')}</span>
      ) : (
        <button
          type="button"
          onClick={() => resend.mutate()}
          disabled={resend.isPending}
          className="rounded text-xs text-accent-soft underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          {resend.isPending ? t('account.sending') : t('account.sendLink')}
        </button>
      )}

      <Failure error={resend.error} />
    </div>
  );
}

function PasswordSection() {
  const { t } = useT();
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
    <Section id="password">
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (ready) change.mutate();
        }}
        className="space-y-4"
      >
        <Labelled label={t('account.currentPassword')}>
          {(id) => (
            <PasswordInput
              id={id}
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
            />
          )}
        </Labelled>

        <Labelled label={t('account.newPassword')}>
          {(id) => (
            <>
              <PasswordInput id={id} value={next} onChange={setNext} autoComplete="new-password" />
              <p className="mt-1 text-xs text-faint">{t('pwStep.hint', { count: '12' })}</p>
            </>
          )}
        </Labelled>

        <Labelled label={t('account.confirmPassword')}>
          {(id) => (
            <>
              <PasswordInput
                id={id}
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
              />
              {mismatch && <p className="mt-1 text-xs text-danger-soft">{t('account.mismatch')}</p>}
            </>
          )}
        </Labelled>

        <Row>
          <button type="submit" disabled={!ready || change.isPending} className={PRIMARY}>
            {t('account.changePassword')}
          </button>
          {done && !change.isPending && <Note>{t('account.passwordChanged')}</Note>}
          <Failure error={change.error} />
        </Row>
      </form>
    </Section>
  );
}

function SessionsSection() {
  const { t, plural } = useT();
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
    <Section id="sessions">
      <p className="mb-3 text-sm text-faint">{t('account.sessionsLead')}</p>

      <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
        {rows.map((session) => (
          <li key={session.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0">
              <span className="block truncate text-sm text-content">
                {describeAgent(session.userAgent, t)}
              </span>
              <span className="text-xs tabular-nums text-faint">
                {t('account.lastUsed', { when: formatDateTime(session.lastUsedAt) })}
              </span>
            </span>

            {session.current ? (
              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[0.625rem] font-semibold text-accent-soft">
                {t('account.thisDevice')}
              </span>
            ) : (
              <button
                type="button"
                disabled={endOne.isPending}
                onClick={() => endOne.mutate(session.id)}
                aria-label={t('account.signOutLabel', {
                  device: describeAgent(session.userAgent, t),
                  when: formatDateTime(session.lastUsedAt),
                })}
                className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:border-danger hover:text-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                {t('account.signOut')}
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
            ? t('account.noOthers')
            : plural('account.signOutOthers', others, { count: String(others) })}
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
function describeAgent(agent: string | null, t: Translate): string {
  if (!agent) return t('account.unknownDevice');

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
    ]) ?? t('account.browser');

  const platform = match([
    [/iphone|ipad/i, 'iOS'],
    [/android/i, 'Android'],
    [/mac os x/i, 'macOS'],
    [/windows/i, 'Windows'],
    [/linux/i, 'Linux'],
  ]);

  return platform ? t('account.browserOn', { browser, platform }) : browser;
}

type Translate = (key: MessageKey, vars?: Vars) => string;

/** A section of the page, titled from the Jump to list's name for its id. */
function Section({
  id,
  children,
}: {
  /** For a link straight to it, as the two-factor ones are; also names its title. */
  id: string;
  children: React.ReactNode;
}) {
  const { t } = useT();
  const title = t(sectionTitleKey(id));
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
  const { t } = useT();
  if (!error) return null;

  return (
    <span role="alert" className="text-sm text-danger-soft">
      {error instanceof ApiError || error instanceof Error ? error.message : t('account.failed')}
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
