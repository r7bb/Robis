'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ago } from '../../lib/time.ts';

type AccountChain = ResponseOf<(typeof contracts)['auth.verifyEvents']>;

type Words = Pick<ReturnType<typeof useT>, 't' | 'plural'>;
type Label = { text: (payload: Record<string, unknown>, words: Words) => string; flag?: true };

const named = (payload: Record<string, unknown>, key: 'name' | 'from' | 'browser') =>
  typeof payload[key] === 'string' ? (payload[key] as string) : null;

/** Parts of one line, joined as English always wrote them: "API token made: CI, read only". */
const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(', ');

/** "API token made: CI, able to write, kept to 2 workspaces". */
function tokenMade(payload: Record<string, unknown>, { t, plural }: Words): string {
  const name = named(payload, 'name');
  return joined(
    name ? t('signIns.tokenMadeNamed', { name }) : t('signIns.tokenMade'),
    payload.write ? t('signIns.ableToWrite') : t('signIns.readOnly'),
    // Kept to some workspaces only; nothing when made for every one.
    typeof payload.workspaces === 'number' ? plural('signIns.keptTo', payload.workspaces) : null,
  );
}

function tokenRevoked(payload: Record<string, unknown>, { t }: Words): string {
  const name = named(payload, 'name');
  return joined(
    name ? t('signIns.tokenRevokedNamed', { name }) : t('signIns.tokenRevoked'),
    payload.reason === 'left_workspace' ? t('signIns.leftWorkspace') : null,
  );
}

function passkeyRenamed(payload: Record<string, unknown>, { t }: Words): string {
  const name = named(payload, 'name');
  const from = named(payload, 'from');
  if (!name) return t('signIns.passkeyRenamed');
  return from
    ? t('signIns.passkeyRenamedFrom', { from, name })
    : t('signIns.passkeyRenamedTo', { name });
}

/** "Said yes to course mode in Design 101", from the workspace's name when it was answered. */
function courseAnswered(payload: Record<string, unknown>, { t }: Words): string {
  const workspace = typeof payload.workspace === 'string' ? payload.workspace : null;
  if (!workspace) return t('signIns.courseAnswered');
  return t(payload.answer === 'yes' ? 'signIns.courseYes' : 'signIns.courseNo', { workspace });
}

/** Plain words for each kind of event, and which ones deserve a second look. */
const LABELS: Record<string, Label> = {
  'auth.signed_in': { text: (_, { t }) => t('signIns.signedIn') },
  'auth.sign_in_failed': { text: (_, { t }) => t('signIns.wrongPassword'), flag: true },
  'auth.signed_out': { text: (_, { t }) => t('signIns.signedOut') },
  'auth.password_changed': { text: (_, { t }) => t('signIns.passwordChanged') },
  'auth.password_reset': { text: (_, { t }) => t('signIns.passwordReset') },
  'auth.username_changed': { text: (_, { t }) => t('signIns.usernameChanged') },
  'auth.username_confirmed': { text: (_, { t }) => t('signIns.usernameKept') },
  'auth.terms_accepted': {
    text: (payload, { t }) =>
      typeof payload.termsVersion === 'string'
        ? t('signIns.termsOf', { version: payload.termsVersion })
        : t('signIns.terms'),
  },
  'auth.two_factor_enabled': { text: (_, { t }) => t('signIns.twoFactorOn') },
  'auth.two_factor_disabled': { text: (_, { t }) => t('signIns.twoFactorOff'), flag: true },
  'auth.two_factor_failed': { text: (_, { t }) => t('signIns.wrongCode'), flag: true },
  'auth.recovery_codes_replaced': { text: (_, { t }) => t('signIns.codesReplaced') },
  'auth.recovery_code_used': { text: (_, { t }) => t('signIns.codeUsed'), flag: true },
  'auth.new_device': { text: (_, { t }) => t('signIns.newDevice') },
  'auth.passkey_added': {
    text: (payload, { t }) => {
      const name = named(payload, 'name');
      return name ? t('signIns.passkeyAddedNamed', { name }) : t('signIns.passkeyAdded');
    },
  },
  'auth.passkey_removed': { text: (_, { t }) => t('signIns.passkeyRemoved') },
  'auth.sign_in_linked': {
    text: (payload, { t }) => {
      const name = named(payload, 'name');
      return name ? t('signIns.signInLinkedNamed', { name }) : t('signIns.signInLinked');
    },
    flag: true,
  },
  'auth.sign_in_unlinked': {
    text: (payload, { t }) => {
      const name = named(payload, 'name');
      return name ? t('signIns.signInUnlinkedNamed', { name }) : t('signIns.signInUnlinked');
    },
  },
  'auth.passkey_renamed': { text: passkeyRenamed },
  'auth.token_created': { text: tokenMade },
  'auth.token_revoked': { text: tokenRevoked },
  'auth.session_revoked': {
    text: (payload, { t }) => {
      const browser = named(payload, 'browser');
      return browser ? t('signIns.sessionOutNamed', { browser }) : t('signIns.sessionOut');
    },
  },
  'auth.account_exported': { text: (_, { t }) => t('signIns.exported') },
  'auth.course_answered': { text: courseAnswered },
  'auth.mail_resumed': { text: (_, { t }) => t('signIns.mailResumed') },
  'auth.picture_changed': {
    text: (payload, { t }) =>
      payload.to === 'photo'
        ? t('signIns.pictureToPhoto')
        : payload.to === 'generated'
          ? t('signIns.pictureToGenerated')
          : t('signIns.pictureChanged'),
  },
  'auth.not_me': {
    text: (payload, { t }) =>
      payload.emailRestored === true ? t('signIns.notMeRestored') : t('signIns.notMe'),
    flag: true,
  },
  'auth.email_change_asked': { text: (_, { t }) => t('signIns.emailAsked') },
  'auth.email_change_cancelled': { text: (_, { t }) => t('signIns.emailStopped') },
  'auth.email_changed': { text: (_, { t }) => t('signIns.emailChanged'), flag: true },
  'auth.sessions_revoked': {
    text: (payload, { plural }) =>
      plural('signIns.othersOut', typeof payload.count === 'number' ? payload.count : 0),
  },
};

export const ACCOUNT_EVENTS_KEY = ['account-events'];

const PAGE_SIZE = 30;

function checkMessage(
  result: AccountChain | undefined,
  failed: boolean,
  { t, plural }: Words,
): string {
  if (failed) return t('signIns.checkFailed');
  if (!result) return '';
  // Counts written plainly, as they always were ("1200", not "1,200").
  if (result.ok) {
    return plural('signIns.noBreak', result.checked, { count: String(result.checked) });
  }
  return t('signIns.broken', { seq: String(result.broken?.seq) });
}

/**
 * The account's own trail, in settings: what has happened to this account,
 * newest first, with a check that nothing in it was changed.
 */
export function AccountActivity() {
  const words = useT();
  const { t } = words;
  const events = useInfiniteQuery({
    queryKey: ACCOUNT_EVENTS_KEY,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      call(contracts['auth.events'], {
        query: { limit: PAGE_SIZE, ...(pageParam === null ? {} : { before: pageParam }) },
      }),
    getNextPageParam: (last) => last.nextCursor,
  });

  const check = useMutation({
    mutationFn: () => call(contracts['auth.verifyEvents']),
  });

  const rows = events.data?.pages.flatMap((page) => page.events) ?? [];

  return (
    <>
      <p className="mb-3 text-sm text-faint">{t('signIns.lead')}</p>

      {events.isError ? (
        // A failed load must never read as an empty, clean history.
        <p className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger-soft">
          {t('signIns.loadFailed')}
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-lg border border-line/70 bg-surface px-4 py-3 text-sm text-muted">
          {events.isPending ? t('signIns.loading') : t('signIns.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
          {rows.map((event) => {
            const label = LABELS[event.type];
            return (
              <li key={event.seq} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <span
                  className={`min-w-0 text-sm ${label?.flag ? 'text-danger-soft' : 'text-content'}`}
                >
                  {label ? label.text(event.payload, words) : event.type}
                </span>
                <time
                  dateTime={event.occurredAt}
                  title={formatDateTime(event.occurredAt)}
                  className="shrink-0 text-xs text-faint"
                >
                  {ago(event.occurredAt)}
                </time>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {events.hasNextPage ? (
          <button
            type="button"
            onClick={() => events.fetchNextPage()}
            disabled={events.isFetchingNextPage}
            className="rounded-md border border-line px-4 py-2 text-sm text-muted hover:border-accent-soft hover:text-content disabled:opacity-50"
          >
            {events.isFetchingNextPage ? t('signIns.loading') : t('signIns.older')}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => check.mutate()}
          disabled={check.isPending}
          className="rounded-md border border-line px-4 py-2 text-sm text-muted hover:border-accent-soft hover:text-content disabled:opacity-50"
        >
          {check.isPending ? t('signIns.checking') : t('signIns.check')}
        </button>
        <span aria-live="polite" className="text-sm text-faint">
          {checkMessage(check.data, check.isError, words)}
        </span>
      </div>
    </>
  );
}
