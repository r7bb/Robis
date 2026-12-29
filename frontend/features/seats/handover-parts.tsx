'use client';

import { EnvelopeSimpleIcon } from '@phosphor-icons/react';
import {
  contracts,
  type HandoverLetter as Letter,
  SEAT_HANDOVER_LETTER_PART_MAX,
} from '@robis/shared';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { retroHref } from '../retros/use-retros.ts';
import { type HandoverDetail, useHandoverChange } from './use-seat-handovers.ts';

const HEADING = 'text-sm font-semibold text-content';
const LEAD = 'mt-1 max-w-[65ch] text-pretty text-xs leading-relaxed text-muted';
const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';
const LINK =
  'inline-flex min-h-6 items-center gap-1.5 rounded text-sm text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

type Part = { workspaceId: string; detail: HandoverDetail };

const paramsOf = (workspaceId: string, detail: HandoverDetail) => ({
  workspaceId,
  seatId: detail.handover.seatId,
  handoverId: detail.handover.id,
});

/** The checklist: a tick box per line for whoever may tick, the lines alone for everyone else. */
export function HandoverChecklist({ workspaceId, detail }: Part) {
  const { t } = useT();
  const { handover, may } = detail;
  const tick = useHandoverChange(
    workspaceId,
    handover.id,
    ({ itemId, done }: { itemId: string; done: boolean }) =>
      call(contracts['seatHandovers.tick'], {
        params: { ...paramsOf(workspaceId, detail), itemId },
        body: { done },
      }),
  );
  return (
    <section aria-labelledby="handover-checklist" className="mt-7">
      <h2 id="handover-checklist" className={HEADING}>
        {t('seatHandover.checklist')}
      </h2>
      <p className={LEAD}>{t('seatHandover.checklistLead')}</p>
      {handover.items.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('seatHandover.checklistEmpty')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/50 rounded-xl border border-line/70 bg-raised shadow-card">
          {handover.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
              <label className="flex min-h-6 min-w-0 flex-1 items-center gap-2.5 text-sm text-content">
                <input
                  type="checkbox"
                  checked={item.doneAt !== null}
                  disabled={!may.tick || tick.isPending}
                  onChange={(event) => tick.mutate({ itemId: item.id, done: event.target.checked })}
                  className="size-4 shrink-0 accent-accent disabled:cursor-not-allowed"
                />
                <span className={item.doneAt ? 'text-muted line-through' : ''}>{item.label}</span>
              </label>
              {item.doneAt && item.doneByName ? (
                <span className="text-xs text-faint">
                  {t('seatHandover.tickedBy', { name: item.doneByName })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {tick.isError ? (
        <div className="mt-2">
          <InlineError>{t('seatHandover.failed')}</InlineError>
        </div>
      ) : null}
    </section>
  );
}

const PARTS = [
  ['wentWell', 'seatHandover.letter.wentWell'],
  ['stop', 'seatHandover.letter.stop'],
  ['watch', 'seatHandover.letter.watch'],
] as const;

/** The letter to the next holder: a link once written, the outgoing holder's form until then. */
export function HandoverLetter({ workspaceId, detail }: Part) {
  const { t } = useT();
  const { handover, may } = detail;
  return (
    <section aria-labelledby="handover-letter" className="mt-7">
      <h2 id="handover-letter" className={HEADING}>
        {t('seatHandover.letter')}
      </h2>
      <p className={LEAD}>{t('seatHandover.letterLead')}</p>
      {handover.letter ? (
        <Link href={documentHref(workspaceId, handover.letter.id)} className={`${LINK} mt-2`}>
          <EnvelopeSimpleIcon size={16} aria-hidden="true" className="shrink-0 text-muted" />
          {t('seatHandover.letter.open')}
        </Link>
      ) : may.writeLetter ? (
        <LetterForm workspaceId={workspaceId} detail={detail} />
      ) : (
        <p className="mt-2 text-sm text-muted">
          {t(handover.letterWritten ? 'seatHandover.letter.written' : 'seatHandover.letter.none')}
        </p>
      )}
    </section>
  );
}

function LetterForm({ workspaceId, detail }: Part) {
  const { t } = useT();
  const id = useId();
  const [letter, setLetter] = useState<Letter>({ wentWell: '', stop: '', watch: '' });
  const write = useHandoverChange(workspaceId, detail.handover.id, () =>
    call(contracts['seatHandovers.writeLetter'], {
      params: paramsOf(workspaceId, detail),
      body: letter,
    }),
  );
  const ready = PARTS.every(([part]) => letter[part].trim().length > 0);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !write.isPending) write.mutate(undefined);
  };
  return (
    <form
      onSubmit={submit}
      className="mt-3 grid gap-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      {PARTS.map(([part, label]) => (
        <div key={part}>
          <label htmlFor={`${id}-${part}`} className={LABEL}>
            {t(label)}
          </label>
          <textarea
            id={`${id}-${part}`}
            rows={3}
            required
            maxLength={SEAT_HANDOVER_LETTER_PART_MAX}
            value={letter[part]}
            onChange={(event) => setLetter({ ...letter, [part]: event.target.value })}
            className={FIELD}
          />
        </div>
      ))}
      {write.isError ? <InlineError>{t('seatHandover.letter.failed')}</InlineError> : null}
      <div>
        <Button type="submit" variant="primary" disabled={!ready || write.isPending}>
          {t('seatHandover.letter.submit')}
        </Button>
      </div>
    </form>
  );
}

/** The board's Stop, Start, Continue look back: a link once linked, and for holders, choosing one. */
export function HandoverRetro({ workspaceId, detail }: Part) {
  const { t } = useT();
  const { handover, may } = detail;
  return (
    <section aria-labelledby="handover-retro" className="mt-7">
      <h2 id="handover-retro" className={HEADING}>
        {t('seatHandover.retro')}
      </h2>
      <p className={LEAD}>{t('seatHandover.retroLead')}</p>
      {handover.retro ? (
        <Link href={retroHref(workspaceId, handover.retro.id)} className={`${LINK} mt-2`}>
          {t('seatHandover.retro.open')}
          <span className="text-muted">
            {t('seatHandover.retro.option', {
              name: handover.retro.subjectName,
              board: handover.retro.projectName,
            })}
          </span>
        </Link>
      ) : (
        <p className="mt-2 text-sm text-muted">{t('seatHandover.retro.none')}</p>
      )}
      {may.linkRetro ? <RetroPicker workspaceId={workspaceId} detail={detail} /> : null}
    </section>
  );
}

/** One choice: start a retrospective for a milestone or cycle, or link one already running. */
function RetroPicker({ workspaceId, detail }: Part) {
  const { t } = useT();
  const id = useId();
  const { start, link } = detail.retroChoices;
  const [choice, setChoice] = useState('');
  const set = useHandoverChange(workspaceId, detail.handover.id, (picked: string) => {
    const [kind, subjectId] = picked.split(':') as [string, string];
    const body =
      kind === 'retro'
        ? { retroId: subjectId }
        : { subjectKind: kind as 'cycle' | 'milestone', subjectId };
    return call(contracts['seatHandovers.setRetro'], {
      params: paramsOf(workspaceId, detail),
      body,
    });
  });
  if (start.length + link.length === 0) {
    return <p className="mt-2 text-xs text-muted">{t('seatHandover.retro.noChoices')}</p>;
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (choice && !set.isPending) set.mutate(choice, { onSuccess: () => setChoice('') });
  };
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-60">
        <label htmlFor={`${id}-retro`} className={LABEL}>
          {t('seatHandover.retro.pick')}
        </label>
        <select
          id={`${id}-retro`}
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          className={`${FIELD} h-10 py-0 sm:h-9`}
        >
          <option value="">{t('seatHandover.retro.pick')}</option>
          {start.length > 0 ? (
            <optgroup label={t('seatHandover.retro.startGroup')}>
              {start.map((subject) => (
                <option key={subject.id} value={`${subject.kind}:${subject.id}`}>
                  {t('seatHandover.retro.option', {
                    name: subject.name,
                    board: subject.projectName,
                  })}
                </option>
              ))}
            </optgroup>
          ) : null}
          {link.length > 0 ? (
            <optgroup label={t('seatHandover.retro.linkGroup')}>
              {link.map((retro) => (
                <option key={retro.id} value={`retro:${retro.id}`}>
                  {t('seatHandover.retro.option', {
                    name: retro.subjectName,
                    board: retro.projectName,
                  })}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>
      <Button type="submit" disabled={!choice || set.isPending}>
        {t('seatHandover.retro.submit')}
      </Button>
      {set.isError ? (
        <div className="basis-full">
          <InlineError>{t('seatHandover.retro.failed')}</InlineError>
        </div>
      ) : null}
    </form>
  );
}
