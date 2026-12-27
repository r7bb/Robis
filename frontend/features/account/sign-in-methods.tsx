'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { returnedProblem, withoutReturn } from '../../lib/sign-in-problems.ts';
import { ACCOUNT_EVENTS_KEY } from './account-activity.tsx';
import { SIGN_IN_METHODS_KEY, useSignInMethods } from './confirm-with-provider.tsx';
import { LinkProvider } from './link-provider.tsx';

/**
 * Account → Sign-in methods: the password, the passkeys and the providers
 * (Google, GitHub, a company's own sign-in) that get you in. A provider is
 * linked here, after the password again, and unlinked while another way
 * in remains. Coming back from a provider, the page says how it went.
 */

const QUIET_BUTTON =
  'rounded-md border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

type Methods = ResponseOf<(typeof contracts)['signInMethods.list']>;
type Returned = { kind: 'linked' | 'problem'; key: MessageKey; provider: string | null };

/** What the address says the provider answered, read once and then taken out of it. */
function useReturned(): Returned | null {
  const [returned, setReturned] = useState<Returned | null>(null);
  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get('linked');
    const problem = returnedProblem(window.location.search);
    if (linked) setReturned({ kind: 'linked', key: 'signInMethods.linked', provider: linked });
    else if (problem) setReturned({ kind: 'problem', ...problem });
    if (linked || problem) {
      window.history.replaceState(null, '', withoutReturn(window.location.href));
    }
  }, []);
  return returned;
}

function LinkedRow({
  link,
  unlinking,
  onUnlink,
}: {
  link: Methods['linked'][number];
  unlinking: boolean;
  onUnlink: () => void;
}) {
  const { t } = useT();
  const date = formatDate(link.createdAt);
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm text-content">{link.label}</p>
        <p className="truncate text-xs text-faint">
          {link.lastUsedAt
            ? t('signInMethods.linkedUsed', {
                email: link.email,
                date,
                used: formatDate(link.lastUsedAt),
              })
            : t('signInMethods.linkedUnused', { email: link.email, date })}
        </p>
      </div>
      <button
        type="button"
        className={QUIET_BUTTON}
        disabled={unlinking}
        onClick={onUnlink}
        aria-label={t('signInMethods.unlinkLabel', { name: link.label })}
      >
        {t('signInMethods.unlink')}
      </button>
    </li>
  );
}

/** The password and passkeys, as one line each: they are managed in their own sections. */
function OtherWays({ methods }: { methods: Methods }) {
  const { t, plural } = useT();
  return (
    <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
      <li className="px-3 py-2.5">
        <p className="text-sm text-content">{t('signInMethods.password')}</p>
        <p className="text-xs text-faint">
          {methods.password ? t('signInMethods.hasPassword') : t('signInMethods.noPassword')}
        </p>
      </li>
      <li className="px-3 py-2.5 text-sm text-content">
        {methods.passkeys > 0
          ? plural('signInMethods.passkeys', methods.passkeys)
          : t('signInMethods.noPasskeys')}
      </li>
    </ul>
  );
}

export function SignInMethods() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const returned = useReturned();
  const list = useSignInMethods();
  const unlink = useMutation({
    mutationFn: (provider: Methods['linked'][number]['provider']) =>
      call(contracts['signInMethods.unlink'], { params: { provider } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SIGN_IN_METHODS_KEY });
      void queryClient.invalidateQueries({ queryKey: ACCOUNT_EVENTS_KEY });
    },
  });
  const methods = list.data;
  if (!methods) return null;

  const labelOf = (id: string | null) =>
    methods.offered.find((provider) => provider.id === id)?.label ??
    methods.linked.find((link) => link.provider === id)?.label ??
    t('signInProblem.theProvider');
  const linkedIds = new Set(methods.linked.map((link) => link.provider));
  const linkable = methods.offered.filter((provider) => !linkedIds.has(provider.id));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{t('signInMethods.lead')}</p>
      <div aria-live="polite">
        {returned ? (
          <p
            className={`text-sm ${returned.kind === 'linked' ? 'text-content' : 'text-danger-soft'}`}
          >
            {t(returned.key, { name: labelOf(returned.provider) })}
          </p>
        ) : null}
      </div>
      <OtherWays methods={methods} />
      {methods.linked.length > 0 ? (
        <ul className="divide-y divide-line/60 rounded-lg border border-line/70 bg-surface">
          {methods.linked.map((link) => (
            <LinkedRow
              key={link.provider}
              link={link}
              unlinking={unlink.isPending}
              onUnlink={() => unlink.mutate(link.provider)}
            />
          ))}
        </ul>
      ) : null}
      <div aria-live="polite">
        {unlink.error ? (
          <p className="text-sm text-danger-soft">
            {unlink.error instanceof ApiError ? unlink.error.message : t('signInMethods.failed')}
          </p>
        ) : null}
      </div>
      {linkable.length > 0 ? <LinkProvider providers={linkable} /> : null}
    </div>
  );
}
