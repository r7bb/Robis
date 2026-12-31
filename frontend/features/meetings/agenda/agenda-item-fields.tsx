'use client';

import { CaretDownIcon, CaretUpIcon, LockSimpleIcon, XIcon } from '@phosphor-icons/react';
import {
  AGENDA_ITEM_MINUTES_MAX,
  AGENDA_NOTES_MAX,
  AGENDA_PURPOSES,
  AGENDA_TITLE_MAX,
  type AgendaPurpose,
} from '@robis/shared';
import { useId } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { Field, INPUT } from '../meeting-form-parts.tsx';
import { AgendaDocumentPicker } from './agenda-document-picker.tsx';
import { closedOffered, type DraftItem, withFields } from './agenda-model.ts';
import { PURPOSE_LABEL } from './agenda-purpose.ts';

const ICON_BUTTON =
  'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-30 disabled:hover:bg-transparent';

/** Who an item may name as its presenter, and the meeting's papers it may point at first. */
export type Choices = {
  workspaceId: string;
  people: readonly { id: string; name: string }[];
  papers: readonly { id: string; title: string }[];
  /** Organization mode, where an item may be discussed in closed session. */
  organizationMode: boolean;
};

/** One item in the editor: its fields, and buttons to move it or take it off. */
export function AgendaItemFields({
  draft,
  number,
  isFirst,
  isLast,
  choices,
  onChange,
  onMove,
  onRemove,
}: {
  draft: DraftItem;
  number: number;
  isFirst: boolean;
  isLast: boolean;
  choices: Choices;
  onChange: (draft: DraftItem) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const set = (fields: Parameters<typeof withFields>[1]) => onChange(withFields(draft, fields));
  // Someone who has since left stays choosable on the item that already names them.
  const people =
    draft.presenter && !choices.people.some((person) => person.id === draft.presenter?.id)
      ? [...choices.people, draft.presenter]
      : choices.people;

  return (
    <li>
      <fieldset className="min-w-0 space-y-2.5 rounded-lg border border-line/70 p-3">
        <legend className="sr-only">{t('meetingAgenda.itemLegend', { n: number })}</legend>
        <div className="flex items-center gap-1">
          <span aria-hidden="true" className="min-w-0 flex-1 text-xs font-medium text-muted">
            {t('meetingAgenda.itemLegend', { n: number })}
          </span>
          <button
            type="button"
            aria-label={t('meetingAgenda.moveUpLabel', { n: number })}
            disabled={isFirst}
            onClick={() => onMove(-1)}
            className={ICON_BUTTON}
          >
            <CaretUpIcon aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label={t('meetingAgenda.moveDownLabel', { n: number })}
            disabled={isLast}
            onClick={() => onMove(1)}
            className={ICON_BUTTON}
          >
            <CaretDownIcon aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label={t('meetingAgenda.removeLabel', { n: number })}
            onClick={onRemove}
            className={ICON_BUTTON}
          >
            <XIcon aria-hidden="true" className="size-4" />
          </button>
        </div>
        <Field id={`${id}-title`} label={t('meetingAgenda.titleLabel')}>
          <input
            id={`${id}-title`}
            value={draft.title}
            maxLength={AGENDA_TITLE_MAX}
            autoComplete="off"
            onChange={(event) => set({ title: event.target.value })}
            className={INPUT}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field id={`${id}-purpose`} label={t('meetingAgenda.purposeLabel')}>
            <select
              id={`${id}-purpose`}
              value={draft.purpose}
              onChange={(event) => set({ purpose: event.target.value as AgendaPurpose })}
              className={INPUT}
            >
              {AGENDA_PURPOSES.map((purpose) => (
                <option key={purpose} value={purpose}>
                  {t(PURPOSE_LABEL[purpose])}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${id}-minutes`} label={t('meetingAgenda.minutesLabel')} optional>
            <input
              id={`${id}-minutes`}
              type="number"
              inputMode="numeric"
              min={1}
              max={AGENDA_ITEM_MINUTES_MAX}
              step={1}
              value={draft.minutes}
              onChange={(event) => set({ minutes: event.target.value })}
              className={INPUT}
            />
          </Field>
        </div>
        <div>
          <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-content">
            <input
              type="checkbox"
              checked={draft.consent}
              aria-describedby={`${id}-consent-hint`}
              onChange={(event) => set({ consent: event.target.checked })}
              className="size-4 shrink-0 accent-accent"
            />
            {t('meetingAgenda.consent.checkbox')}
          </label>
          <p id={`${id}-consent-hint`} className="pl-6 text-xs text-faint">
            {t('meetingAgenda.consent.hint')}
          </p>
        </div>
        {closedOffered(draft, choices.organizationMode) ? (
          <ClosedCheckbox id={id} checked={draft.closed} onChange={(closed) => set({ closed })} />
        ) : null}
        <Field id={`${id}-presenter`} label={t('meetingAgenda.presenterLabel')} optional>
          <select
            id={`${id}-presenter`}
            value={draft.presenter?.id ?? ''}
            onChange={(event) =>
              set({ presenter: people.find((person) => person.id === event.target.value) ?? null })
            }
            className={INPUT}
          >
            <option value="">{t('meetingAgenda.nobody')}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </Field>
        <AgendaDocumentPicker
          workspaceId={choices.workspaceId}
          papers={choices.papers}
          linked={draft.document}
          onChange={(document) => set({ document })}
        />
        <Field id={`${id}-notes`} label={t('meetingAgenda.notesLabel')} optional>
          <textarea
            id={`${id}-notes`}
            rows={2}
            value={draft.notes}
            maxLength={AGENDA_NOTES_MAX}
            onChange={(event) => set({ notes: event.target.value })}
            className={`${INPUT} resize-y`}
          />
        </Field>
      </fieldset>
    </li>
  );
}

/** Closed session: on, the item leaves the consent agenda, and the other way round. */
function ClosedCheckbox({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (closed: boolean) => void;
}) {
  const { t } = useT();
  return (
    <div>
      <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-content">
        <input
          type="checkbox"
          checked={checked}
          aria-describedby={`${id}-closed-hint`}
          onChange={(event) => onChange(event.target.checked)}
          className="size-4 shrink-0 accent-accent"
        />
        {t('meetingAgenda.closed.checkbox')}
        <LockSimpleIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
      </label>
      <p id={`${id}-closed-hint`} className="pl-6 text-xs text-faint">
        {t('meetingAgenda.closed.hint')}
      </p>
    </div>
  );
}
