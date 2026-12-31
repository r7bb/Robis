'use client';

import { PROXY_INSTRUCTIONS_MAX } from '@robis/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { useLeaving } from '../../../lib/use-leaving.ts';
import type { Board } from './use-motions.ts';

const CONTROL =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';

/** What the dialog is for: a seat, and the proxy and instructions it starts with when changing. */
export type ProxyAsk = {
  seat: { id: string; name: string };
  change: boolean;
  proxyUserId: string;
  instructions: string;
};

/**
 * Appoint or change a proxy for one of your seats: the person, from those
 * who hold a voting seat on the meeting's day, and instructions if you
 * wish, said before saving to be read only by you, the proxy, and owners
 * and admins. A native modal `<dialog>`, as scheduling one is.
 */
export function ProxyDialog({
  ask,
  choices,
  busy,
  error,
  onCancel,
  onSave,
}: {
  ask: ProxyAsk | null;
  choices: Board['proxies']['choices'];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (chosen: { proxyUserId: string; instructions: string }) => void;
}) {
  const { t } = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const leave = useLeaving(dialog, onCancel);
  const id = useId();
  const [proxyUserId, setProxyUserId] = useState('');
  const [instructions, setInstructions] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (ask && !element.open) {
      delete element.dataset.leaving;
      element.showModal();
    }
    if (!ask && element.open) element.close();
  }, [ask]);

  // Start from what is saved each time it opens, so a cancelled change does not come back.
  useEffect(() => {
    if (!ask) return;
    setProxyUserId(ask.proxyUserId);
    setInstructions(ask.instructions);
  }, [ask]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !proxyUserId) return;
    onSave({ proxyUserId, instructions: instructions.trim() });
  }

  const seatName = ask?.seat.name ?? '';
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-heading`}
      aria-describedby={`${id}-lead`}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      className="w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-line bg-raised p-0 text-content shadow-dialog backdrop:bg-black/60"
    >
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <header>
          <h2 id={`${id}-heading`} className="text-base font-semibold text-content">
            {ask?.change ? t('motion.proxy.changeTitle') : t('motion.proxy.dialogTitle')}
          </h2>
          <p id={`${id}-lead`} className="mt-1 text-xs leading-relaxed text-muted">
            {t('motion.proxy.dialogLead', { seat: seatName })}
          </p>
        </header>
        <p className="text-xs text-muted">
          {t('motion.proxy.seat')}: <span className="text-content">{seatName}</span>
        </p>
        {choices.length === 0 ? (
          <p className="text-xs text-muted">{t('motion.proxy.noChoices')}</p>
        ) : (
          <div>
            <label htmlFor={`${id}-person`} className="mb-1 block text-xs font-medium text-muted">
              {t('motion.proxy.person')}
            </label>
            <select
              id={`${id}-person`}
              value={proxyUserId}
              onChange={(event) => setProxyUserId(event.target.value)}
              required
              className={CONTROL}
            >
              <option value="" disabled>
                {t('motion.proxy.pickPerson')}
              </option>
              {choices.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label
            htmlFor={`${id}-instructions`}
            className="mb-1 block text-xs font-medium text-muted"
          >
            {t('motion.proxy.instructions')}{' '}
            <span className="font-normal text-faint">{t('meeting.optional')}</span>
          </label>
          <textarea
            id={`${id}-instructions`}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={PROXY_INSTRUCTIONS_MAX}
            rows={3}
            placeholder={t('motion.proxy.instructionsPlaceholder')}
            aria-describedby={`${id}-hint`}
            className={`${CONTROL} resize-y`}
          />
          <p id={`${id}-hint`} className="mt-1 text-[0.6875rem] leading-relaxed text-muted">
            {t('motion.proxy.instructionsHint')}
          </p>
        </div>
        {error ? <InlineError>{error}</InlineError> : null}
        <footer className="flex flex-wrap justify-end gap-2 border-t border-line/60 pt-4">
          <Button variant="ghost" onClick={leave}>
            {t('motion.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !proxyUserId}>
            {busy
              ? t('motion.proxy.saving')
              : ask?.change
                ? t('motion.proxy.saveChange')
                : t('motion.proxy.save')}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
