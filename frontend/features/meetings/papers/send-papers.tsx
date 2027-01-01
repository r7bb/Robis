'use client';

import { PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { ago, formatUntil } from '../../../lib/time.ts';
import { sendState } from './papers-model.ts';
import { type PapersAnswer, useSendPapers } from './use-papers.ts';

/** What a refused sending says, by the reason the server gave. */
const REFUSED: Readonly<Record<string, MessageKey>> = {
  papers_sent_recently: 'meetingPapers.sendTooSoon',
  meeting_canceled: 'meetingPapers.sendCanceled',
  meeting_started: 'meetingPapers.sendStarted',
  no_papers: 'meetingPapers.sendNone',
  no_recipients: 'meetingPapers.sendNobody',
};

function refusalKey(error: unknown): MessageKey {
  const code = error instanceof ApiError ? error.code : undefined;
  return (code && REFUSED[code]) || 'meetingPapers.sendFailed';
}

/**
 * When the papers were last sent, for everyone reading them, and for
 * whoever may send them, Send the papers (or Send them again, a day on)
 * to tell the people asked that they are ready.
 */
export function SendPapers({
  workspaceId,
  meetingId,
  answer,
}: {
  workspaceId: string;
  meetingId: string;
  answer: PapersAnswer;
}) {
  const { t, plural } = useT();
  const send = useSendPapers(workspaceId, meetingId);
  const state = sendState(answer, new Date());
  const told = send.data?.told;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {answer.papersSentAt ? (
        <span className="text-xs text-faint">
          {t('meetingPapers.sentAt', { when: ago(answer.papersSentAt) })}
        </span>
      ) : null}
      {state.kind === 'send' ? (
        <button
          type="button"
          disabled={send.isPending}
          onClick={() => send.mutate()}
          className="inline-flex min-h-6 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          <PaperPlaneTiltIcon aria-hidden="true" className="size-4" />
          {t(state.again ? 'meetingPapers.sendAgain' : 'meetingPapers.send')}
        </button>
      ) : null}
      {state.kind === 'wait' ? (
        <span className="text-xs text-faint">
          {t('meetingPapers.sendAgainFrom', { when: formatUntil(state.until) })}
        </span>
      ) : null}
      <p role="status" className="basis-full text-xs text-muted empty:hidden">
        {told === undefined
          ? null
          : told === 0
            ? t('meetingPapers.toldNobody')
            : plural('meetingPapers.told', told)}
      </p>
      {send.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {t(refusalKey(send.error))}
        </p>
      ) : null}
    </div>
  );
}
