'use client';

import { contracts, type InviteRequest } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ago } from '../../lib/time.ts';

const KEY = ['invite-requests'] as const;
/** In English: the mail goes to someone whose language is not known. */
const SUBJECT = 'Your invite code for Robis';

/**
 * The invite requests waiting, for the people who run the server only.
 * Anyone else is refused by the server, and then nothing shows here, not
 * even a heading. Write back links open a mail to the address; remove takes
 * a request off the list once it is answered or turned down.
 */
export function InviteRequests() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => call(contracts['invites.requests']),
    // A refusal means "not an operator": asking again changes nothing.
    retry: false,
    staleTime: 60_000,
  });
  const remove = useMutation({
    mutationFn: (requestId: string) =>
      call(contracts['invites.removeRequest'], { params: { requestId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  if (!list.data) return null;
  const { requests } = list.data;

  return (
    <section id="invite-requests" className="mt-8 scroll-mt-6 sm:mt-10">
      <h2 className="mb-2.5 text-sm font-semibold text-content">{t('inviteRequests.title')}</h2>
      <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        <p className="text-sm text-muted">{t('inviteRequests.lead')}</p>
        {requests.length === 0 ? (
          <p className="mt-3 text-sm text-faint">{t('inviteRequests.none')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {requests.map((request) => (
              <RequestRow
                key={request.id}
                request={request}
                removing={remove.isPending && remove.variables === request.id}
                onRemove={() => remove.mutate(request.id)}
              />
            ))}
          </ul>
        )}
        {remove.isError && (
          <p role="alert" className="mt-2 text-sm text-danger-soft">
            {t('inviteRequests.removeFailed')}
          </p>
        )}
      </div>
    </section>
  );
}

function RequestRow({
  request,
  removing,
  onRemove,
}: {
  request: InviteRequest;
  removing: boolean;
  onRemove: () => void;
}) {
  const { t } = useT();
  const mailto = `mailto:${encodeURIComponent(request.email)}?subject=${encodeURIComponent(SUBJECT)}`;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="break-all text-sm text-content">{request.email}</p>
        {request.note && <p className="mt-0.5 break-words text-sm text-muted">{request.note}</p>}
        <p className="mt-0.5 text-xs text-faint">
          <time dateTime={request.createdAt}>{ago(request.createdAt)}</time>
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-sm">
        <a href={mailto} className="text-content underline underline-offset-2">
          {t('inviteRequests.writeBack')}
        </a>
        <button
          type="button"
          onClick={onRemove}
          disabled={removing}
          aria-label={t('inviteRequests.removeLabel', { email: request.email })}
          className="text-muted underline-offset-2 hover:text-content hover:underline disabled:opacity-50"
        >
          {removing ? t('inviteRequests.removing') : t('inviteRequests.remove')}
        </button>
      </div>
    </li>
  );
}
