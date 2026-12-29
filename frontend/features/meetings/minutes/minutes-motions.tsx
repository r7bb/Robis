'use client';

import { contracts, MINUTES_TEXT_MAX } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MotionStep } from '../motions/use-motions.ts';
import { type ListedMinutes, useMinutesList } from './use-minutes.ts';

/** Minutes a motion here may be about: an earlier meeting's, submitted or approved. */
function waiting(list: readonly ListedMinutes[], startsAt: string) {
  const here = new Date(startsAt).getTime();
  return list.filter(
    (one) =>
      new Date(one.meetingStartsAt).getTime() < here &&
      (one.state === 'submitted' || one.state === 'approved'),
  );
}

/**
 * Motions about minutes of earlier meetings (O5), for a holder of a
 * voting seat: approve minutes submitted, or correct approved ones with
 * their whole text as it should read. The motion's words are written for
 * them; the vote is the meeting's as for any motion.
 */
export function MinutesMotions({
  workspaceId,
  meetingStartsAt,
  busy,
  onStep,
}: {
  workspaceId: string;
  meetingStartsAt: string;
  busy: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  const list = useMinutesList(workspaceId, true);
  const [correcting, setCorrecting] = useState<string | null>(null);
  const shown = waiting(list.data?.minutes ?? [], meetingStartsAt);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-1.5 border-t border-line/60 pt-3">
      <h4 className="text-xs font-medium text-muted">{t('minutes.motion.heading')}</h4>
      <ul className="space-y-2">
        {shown.map((one) => (
          <li key={one.id} className="space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="min-w-0 truncate text-content">{one.meetingTitle}</span>
              {one.state === 'submitted' ? (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    onStep({
                      kind: 'move',
                      text: t('minutes.motion.approveText', { title: one.meetingTitle }),
                      minutes: { id: one.id, action: 'approve' },
                    })
                  }
                >
                  {t('minutes.motion.approve')}
                </Button>
              ) : correcting === one.id ? null : (
                <Button size="sm" variant="ghost" onClick={() => setCorrecting(one.id)}>
                  {t('minutes.motion.correct')}
                </Button>
              )}
            </div>
            {correcting === one.id ? (
              <CorrectionForm
                workspaceId={workspaceId}
                minutes={one}
                busy={busy}
                onMove={(text) => {
                  onStep({
                    kind: 'move',
                    text: t('minutes.motion.correctText', { title: one.meetingTitle }),
                    minutes: { id: one.id, action: 'correct', text },
                  });
                  setCorrecting(null);
                }}
                onCancel={() => setCorrecting(null)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The approved minutes' text, to change into the text they should read. */
function CorrectionForm({
  workspaceId,
  minutes,
  busy,
  onMove,
  onCancel,
}: {
  workspaceId: string;
  minutes: ListedMinutes;
  busy: boolean;
  onMove: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const current = useQuery({
    queryKey: ['document', workspaceId, minutes.documentId],
    queryFn: () =>
      call(contracts['documents.get'], {
        params: { workspaceId, documentId: minutes.documentId },
      }),
  });
  if (current.isPending) return <p className="text-faint">{t('minutes.motion.loadingText')}</p>;
  if (current.isError) {
    return (
      <p role="alert" className="text-danger-soft">
        {t('minutes.loadFailed')}
      </p>
    );
  }
  return (
    <TextForm
      initial={current.data.document.text}
      busy={busy}
      onMove={onMove}
      onCancel={onCancel}
    />
  );
}

function TextForm({
  initial,
  busy,
  onMove,
  onCancel,
}: {
  initial: string;
  busy: boolean;
  onMove: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [text, setText] = useState(initial);
  const changed = text.trim().length > 0 && text !== initial;

  function send(event: FormEvent) {
    event.preventDefault();
    if (!changed || busy) return;
    onMove(text);
  }

  return (
    <form onSubmit={send} className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        {t('minutes.motion.correctLabel')}
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={MINUTES_TEXT_MAX}
        rows={8}
        className="w-full resize-y rounded-md border border-line bg-raised px-2.5 py-1.5 font-mono text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-xs"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="primary" type="submit" disabled={!changed || busy}>
          {t('minutes.motion.moveCorrection')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t('motion.cancel')}
        </Button>
      </div>
    </form>
  );
}
