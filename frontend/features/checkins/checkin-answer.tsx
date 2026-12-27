'use client';

import {
  CHECKIN_ANSWERS,
  CHECKIN_BLOCKED_MAX,
  CHECKIN_DID_MAX,
  CHECKIN_NOTE_MAX,
  type CheckinAnswer,
} from '@robis/shared';
import { type FormEvent, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useKeptDraft } from '../../lib/use-kept-draft.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import {
  answerFromDraft,
  type CheckinAnswerBody,
  type CheckinDraft,
  checkinDraftBox,
  type DraftRating,
  draftFromAnswer,
  draftText,
  EMPTY_DRAFT,
  readDraft,
  teammatesFrom,
  withRating,
} from './checkin-model.ts';
import { usePrefill } from './checkin-prefill.ts';
import { useSendCheckin } from './use-checkins.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'block text-sm font-medium text-content';
const HINT = 'mt-1 text-xs leading-relaxed text-faint';

type Round = { id: string; opensOn: string; closesAt: string | Date };
type Mate = ReturnType<typeof usePeople>['list'][number];

/**
 * Answering the open round (D2): what you did, started from your own
 * contribution record; what got in your way; and for each teammate whether
 * they did what they agreed. A half-written answer is kept on the device
 * as half-written replies are, and a sent one waits on the device until the
 * network takes it, landing once.
 */
export function CheckinAnswerForm({
  workspaceId,
  round,
  sent,
  coversFrom,
}: {
  workspaceId: string;
  round: Round;
  sent: (CheckinAnswerBody & { updatedAt: string | Date }) | null;
  coversFrom: string;
}) {
  const { t, locale } = useT();
  const id = useId();
  const me = useMyId();
  const { list } = usePeople(workspaceId);
  const teammates = useMemo(() => teammatesFrom(list, me), [list, me]);
  const { pending, refused, send } = useSendCheckin(workspaceId, round.id);
  const [draft, setDraft] = useState<CheckinDraft>(EMPTY_DRAFT);
  // Whether the words on screen are the person's own edits, not yet sent.
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const prefill = usePrefill(workspaceId, me, coversFrom, !sent && !pending);
  const said = prefill.text;

  // Until the person edits, the form shows the newest answer there is: one
  // waiting to send, then the one sent, else the start from their record.
  useEffect(() => {
    if (touched) return;
    const base = pending ?? sent;
    if (base) setDraft(draftFromAnswer(base));
    else if (prefill.ready) setDraft({ ...EMPTY_DRAFT, did: said });
  }, [touched, pending, sent, prefill.ready, said]);

  const restore = useCallback((text: string) => {
    const kept = readDraft(text);
    if (!kept) return;
    setDraft(kept);
    setTouched(true);
  }, []);
  useKeptDraft(checkinDraftBox(round.id), touched ? draftText(draft) : '', restore);

  const edit = (next: CheckinDraft) => {
    setDraft(next);
    setTouched(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await send(answerFromDraft(draft, teammates));
      // Sent or waiting on the device: either way the draft is done with.
      setTouched(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-7">
      <div>
        <label htmlFor={`${id}-did`} className={LABEL}>
          {t('checkins.did.label')}
        </label>
        <p className={HINT}>
          {prefill.lines.length > 0 || !prefill.ready
            ? t('checkins.did.hint', { day: dayWords(coversFrom, locale) })
            : t('checkins.did.hintEmpty', { day: dayWords(coversFrom, locale) })}
        </p>
        <textarea
          id={`${id}-did`}
          value={draft.did}
          onChange={(event) => edit({ ...draft, did: event.target.value })}
          maxLength={CHECKIN_DID_MAX}
          rows={6}
          className={`${FIELD} mt-2 resize-y leading-relaxed`}
        />
      </div>
      <div>
        <label htmlFor={`${id}-blocked`} className={LABEL}>
          {t('checkins.blocked.label')}
        </label>
        <p className={HINT}>{t('checkins.blocked.hint')}</p>
        <textarea
          id={`${id}-blocked`}
          value={draft.blockedBy}
          onChange={(event) => edit({ ...draft, blockedBy: event.target.value })}
          maxLength={CHECKIN_BLOCKED_MAX}
          rows={3}
          className={`${FIELD} mt-2 resize-y leading-relaxed`}
        />
      </div>
      <section aria-labelledby={`${id}-team`}>
        <h3 id={`${id}-team`} className={LABEL}>
          {t('checkins.team.question')}
        </h3>
        <p className={HINT}>{t('checkins.team.lead')}</p>
        {teammates.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('checkins.team.none')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line/60 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
            {teammates.map((mate) => (
              <TeammateRating
                key={mate.userId}
                mate={mate}
                rating={draft.ratings[mate.userId] ?? { answer: null, note: '' }}
                onChange={(change) => edit(withRating(draft, mate.userId, change))}
              />
            ))}
          </ul>
        )}
      </section>
      <div className="flex flex-col gap-3 border-t border-line/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <SendStatus touched={touched} waiting={pending !== null} sent={sent} refused={refused} />
        <Button
          type="submit"
          variant="primary"
          disabled={sending || (!touched && pending === null && sent !== null)}
          className="min-h-11 shrink-0 sm:min-h-0"
        >
          {sent || pending ? t('checkins.update') : t('checkins.send')}
        </Button>
      </div>
    </form>
  );
}

/** A day (YYYY-MM-DD) in words, in the reader's language, as the round's clock has it. */
export function dayWords(day: string, locale: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

const ANSWER_WORDS = {
  yes: 'checkins.answer.yes',
  partly: 'checkins.answer.partly',
  no: 'checkins.answer.no',
} as const;

/** One teammate: yes, partly or no, and a note once an answer is picked. */
function TeammateRating({
  mate,
  rating,
  onChange,
}: {
  mate: Mate;
  rating: DraftRating;
  onChange: (change: Partial<DraftRating>) => void;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <li className="p-3 sm:p-4">
      <fieldset>
        <legend className="sr-only">{t('checkins.rating.aria', { name: mate.name })}</legend>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar name={mate.name} seed={mate.userId} avatar={mate.avatar} size="sm" />
            <span className="truncate text-sm font-medium text-content">{mate.name}</span>
          </span>
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-lg border border-line bg-surface p-1 sm:flex-none">
              {CHECKIN_ANSWERS.map((answer: CheckinAnswer) => (
                <label
                  key={answer}
                  className={`flex min-h-11 cursor-pointer items-center justify-center rounded-md px-3 text-xs font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft motion-reduce:transition-none sm:min-h-8 ${
                    rating.answer === answer
                      ? 'bg-raised text-content shadow-card'
                      : 'text-muted hover:text-content'
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-answer`}
                    value={answer}
                    checked={rating.answer === answer}
                    onChange={() => onChange({ answer })}
                    className="sr-only"
                  />
                  {t(ANSWER_WORDS[answer])}
                </label>
              ))}
            </div>
            {rating.answer ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onChange({ answer: null, note: '' })}
                className="min-h-11 sm:min-h-0"
              >
                {t('checkins.rating.clear')}
              </Button>
            ) : null}
          </div>
        </div>
        {rating.answer ? (
          <div className="mt-3">
            <label htmlFor={`${id}-note`} className="sr-only">
              {t('checkins.note.label', { name: mate.name })}
            </label>
            <input
              id={`${id}-note`}
              type="text"
              value={rating.note}
              onChange={(event) => onChange({ note: event.target.value })}
              maxLength={CHECKIN_NOTE_MAX}
              placeholder={t('checkins.note.placeholder')}
              className={FIELD}
            />
          </div>
        ) : null}
      </fieldset>
    </li>
  );
}

/** Where the answer stands: kept on the device, waiting for the network, sent, or refused. */
function SendStatus({
  touched,
  waiting,
  sent,
  refused,
}: {
  touched: boolean;
  waiting: boolean;
  sent: { updatedAt: string | Date } | null;
  refused: string | null;
}) {
  const { t } = useT();
  const line = refused
    ? t('checkins.status.refused', { reason: refused })
    : touched
      ? t('checkins.status.kept')
      : waiting
        ? t('checkins.status.waiting')
        : sent
          ? t('checkins.status.sent')
          : null;
  return (
    <p
      aria-live="polite"
      className={`text-xs leading-relaxed ${refused ? 'text-danger-soft' : 'text-muted'}`}
    >
      {line}
    </p>
  );
}
