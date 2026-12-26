'use client';

import { CUSTOMER_NAME_MAX, CUSTOMER_NOTE_MAX, contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { customersKey } from '../customers/use-customers.ts';

const INPUT_CLASS =
  'min-w-0 rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Requested by, on an issue: the customers who asked for it, each with an
 * optional short note. A customer is added by name; a name the workspace
 * already has, in any case, is the same customer, and adding one again
 * changes its note.
 */
export function CustomerRequests({
  workspaceId,
  issueId,
  canEdit,
}: {
  workspaceId: string;
  issueId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const listId = useId();
  const requests = useQuery({
    queryKey: ['issue-customers', workspaceId, issueId],
    queryFn: () => call(contracts['issues.customerRequests'], { params: { workspaceId, issueId } }),
  });
  // The names to pick from, read only once someone may add one.
  const known = useQuery({
    queryKey: customersKey(workspaceId),
    queryFn: () => call(contracts['customers.list'], { params: { workspaceId } }),
    enabled: canEdit,
  });
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  // A new customer joins the workspace's list, and the board's count changes.
  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: ['issue-customers', workspaceId, issueId] });
    void queryClient.invalidateQueries({ queryKey: customersKey(workspaceId) });
  };
  const add = useMutation({
    mutationFn: (body: { name: string; note?: string }) =>
      call(contracts['issues.addCustomerRequest'], { params: { workspaceId, issueId }, body }),
    onSuccess: () => {
      setName('');
      setNote('');
      settle();
    },
  });
  const remove = useMutation({
    mutationFn: (customerId: string) =>
      call(contracts['issues.removeCustomerRequest'], {
        params: { workspaceId, issueId, customerId },
      }),
    onSuccess: settle,
  });

  // A message belongs to the last thing tried, not to everything after it.
  const clearError = () => {
    add.reset();
    remove.reset();
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    clearError();
    const typed = name.trim();
    if (!typed || add.isPending) return;
    // A blank note leaves the one already there, if the customer is listed.
    const said = note.trim();
    add.mutate(said ? { name: typed, note: said } : { name: typed });
  }

  const list = requests.data?.requests ?? [];
  return (
    <div className="space-y-1.5">
      {list.length > 0 ? (
        <ul className="space-y-1">
          {list.map((request) => (
            <li key={request.customerId} className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 break-words text-content">
                {request.name}
                {request.note ? (
                  <span className="ml-1.5 text-xs text-muted">{request.note}</span>
                ) : null}
              </span>
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    remove.mutate(request.customerId);
                  }}
                  disabled={remove.isPending}
                  aria-label={t('issue.takeOff', { name: request.name })}
                  className="shrink-0 rounded px-1 text-xs text-faint hover:text-danger-soft disabled:opacity-50"
                >
                  {t('issue.remove')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-faint">{t('issue.noCustomers')}</p>
      )}
      {canEdit ? (
        <form onSubmit={submit} className="flex flex-wrap gap-1.5">
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (add.isError) add.reset();
            }}
            placeholder={t('issue.customerPlaceholder')}
            aria-label={t('issue.customerLabel')}
            list={listId}
            maxLength={CUSTOMER_NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            className={`flex-1 basis-32 ${INPUT_CLASS}`}
          />
          <datalist id={listId}>
            {(known.data?.customers ?? []).map((customer) => (
              <option key={customer.id} value={customer.name} />
            ))}
          </datalist>
          <input
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              if (add.isError) add.reset();
            }}
            placeholder={t('issue.notePlaceholder')}
            aria-label={t('issue.noteLabel')}
            maxLength={CUSTOMER_NOTE_MAX}
            autoComplete="off"
            className={`flex-[2] basis-40 ${INPUT_CLASS}`}
          />
          <button
            type="submit"
            disabled={!name.trim() || add.isPending}
            className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content disabled:opacity-50"
          >
            {t('issue.add')}
          </button>
        </form>
      ) : null}
      {add.isError || remove.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {((add.error ?? remove.error) as Error).message}
        </p>
      ) : null}
    </div>
  );
}
