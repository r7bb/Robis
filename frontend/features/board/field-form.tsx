'use client';

import { XIcon } from '@phosphor-icons/react';
import {
  BOARD_FIELD_DESCRIPTION_MAX,
  BOARD_FIELD_KINDS,
  BOARD_FIELD_NAME_MAX,
  BOARD_FIELD_OPTION_NAME_MAX,
  BOARD_FIELD_OPTIONS_MAX,
  type BoardFieldKind,
  LABEL_COLOURS,
  type LabelColour,
} from '@robis/shared';
import { type FormEvent, type ReactNode, useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TypeIcon } from '../issue-types/type-icon.tsx';
import { useIssueTypes } from '../issue-types/use-issue-types.ts';
import {
  type ChoiceDraft,
  draftProblem,
  type FieldDraft,
  nextChoice,
  offersChoices,
  withType,
} from './field-form-model.ts';
import { STATE_FIELD } from './state-row.tsx';

/**
 * A board field's settings, to add one or change it: its name, kind (only
 * when it is added), what it is for, its choices or bounds where its kind
 * has them, and whether it is required or shown on the cards.
 */
export function FieldForm({
  workspaceId,
  draft,
  onDraft,
  kindFixed,
  busy,
  error,
  submitLabel,
  onSubmit,
  extra,
}: {
  workspaceId: string;
  draft: FieldDraft;
  onDraft: (next: FieldDraft) => void;
  /** Changing a field keeps its kind. */
  kindFixed: boolean;
  busy: boolean;
  error: Error | null;
  submitLabel: string;
  onSubmit: () => void;
  /** Beside the submit button: Cancel, or what was just added. */
  extra?: ReactNode;
}) {
  const { t } = useT();
  const descriptionId = useId();
  const problem = draftProblem(draft);
  const set = (patch: Partial<FieldDraft>) => onDraft({ ...draft, ...patch });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!problem && !busy) onSubmit();
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
          name="field-name"
          autoComplete="off"
          maxLength={BOARD_FIELD_NAME_MAX}
          placeholder={t('fields.namePlaceholder')}
          aria-label={t('fields.name')}
          className={STATE_FIELD}
        />
        {kindFixed ? (
          <span className="flex items-center px-2 text-xs text-faint">
            {t(`fields.kind.${draft.kind}`)}
          </span>
        ) : (
          <select
            value={draft.kind}
            onChange={(event) => set({ kind: event.target.value as BoardFieldKind })}
            aria-label={t('fields.kind')}
            className={STATE_FIELD}
          >
            {BOARD_FIELD_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`fields.kind.${kind}`)}
              </option>
            ))}
          </select>
        )}
      </div>
      <input
        id={descriptionId}
        value={draft.description}
        onChange={(event) => set({ description: event.target.value })}
        name="field-description"
        autoComplete="off"
        maxLength={BOARD_FIELD_DESCRIPTION_MAX}
        placeholder={t('fields.descriptionPlaceholder')}
        aria-label={t('fields.description')}
        className={`${STATE_FIELD} w-full`}
      />
      {offersChoices(draft.kind) ? (
        <ChoiceList options={draft.options} onOptions={(options) => set({ options })} />
      ) : null}
      {draft.kind === 'number' ? <Bounds draft={draft} onDraft={onDraft} /> : null}
      <ForTypes workspaceId={workspaceId} draft={draft} onDraft={onDraft} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <label className="inline-flex min-h-11 items-center gap-1.5 sm:min-h-7">
          <input
            type="checkbox"
            checked={draft.required}
            onChange={(event) => set({ required: event.target.checked })}
            className="accent-accent"
          />
          {t('fields.required')}
        </label>
        <label className="inline-flex min-h-11 items-center gap-1.5 sm:min-h-7">
          <input
            type="checkbox"
            checked={draft.onCard}
            onChange={(event) => set({ onCard: event.target.checked })}
            className="accent-accent"
          />
          {t('fields.onCard')}
        </label>
      </div>
      {problem === 'bounds' ? (
        <p className="text-xs text-danger-soft">{t('fields.boundsProblem')}</p>
      ) : null}
      {problem === 'choiceName' ? (
        <p className="text-xs text-danger-soft">{t('fields.choiceProblem')}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" type="submit" disabled={busy || problem !== null}>
          {submitLabel}
        </Button>
        {extra}
        {error ? <InlineError>{error.message}</InlineError> : null}
      </div>
    </form>
  );
}

/**
 * Which issue types the field is for: every type when none is ticked.
 * Only where the workspace has types; one archived since stays listed
 * while the field is for it, so it can be taken off.
 */
function ForTypes({
  workspaceId,
  draft,
  onDraft,
}: {
  workspaceId: string;
  draft: FieldDraft;
  onDraft: (next: FieldDraft) => void;
}) {
  const { t } = useT();
  const shown = useIssueTypes(workspaceId).types.filter(
    (type) => !type.archived || draft.typeIds.includes(type.id),
  );
  if (shown.length === 0) return null;
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs text-muted">{t('fields.forTypes')}</legend>
      <p className="text-xs text-faint">{t('fields.forTypesHint')}</p>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {shown.map((type) => (
          <label key={type.id} className="inline-flex min-h-11 items-center gap-1.5 sm:min-h-7">
            <input
              type="checkbox"
              checked={draft.typeIds.includes(type.id)}
              onChange={(event) => onDraft(withType(draft, type.id, event.target.checked))}
              className="accent-accent"
            />
            <TypeIcon type={type} size={12} />
            {type.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A number field's lowest and highest, either left empty for no bound. */
function Bounds({ draft, onDraft }: { draft: FieldDraft; onDraft: (next: FieldDraft) => void }) {
  const { t } = useT();
  return (
    <div className="grid grid-cols-2 gap-2">
      <input
        value={draft.min}
        onChange={(event) => onDraft({ ...draft, min: event.target.value })}
        inputMode="decimal"
        autoComplete="off"
        placeholder={t('fields.min')}
        aria-label={t('fields.min')}
        className={STATE_FIELD}
      />
      <input
        value={draft.max}
        onChange={(event) => onDraft({ ...draft, max: event.target.value })}
        inputMode="decimal"
        autoComplete="off"
        placeholder={t('fields.max')}
        aria-label={t('fields.max')}
        className={STATE_FIELD}
      />
    </div>
  );
}

/** A select field's choices: a name and a colour each, added and taken off in place. */
function ChoiceList({
  options,
  onOptions,
}: {
  options: readonly ChoiceDraft[];
  onOptions: (next: ChoiceDraft[]) => void;
}) {
  const { t } = useT();
  const listId = useId();
  const change = (at: number, patch: Partial<ChoiceDraft>) =>
    onOptions(options.map((o, i) => (i === at ? { ...o, ...patch } : o)));
  const add = () => {
    onOptions([...options, nextChoice(options)]);
    // The new choice's name is what is wanted next.
    requestAnimationFrame(() =>
      document
        .getElementById(listId)
        ?.querySelector<HTMLInputElement>('li:last-child input')
        ?.focus(),
    );
  };
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className="text-xs text-muted">{t('fields.choices')}</legend>
      {options.length === 0 ? (
        <p className="text-xs text-faint">{t('fields.choicesNone')}</p>
      ) : null}
      <ul id={listId} className="space-y-1.5">
        {options.map((option, at) => (
          <li
            // A choice keeps its id; a new one its place, as nothing else names it yet.
            key={option.id ?? `new-${at}`}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1.5"
          >
            <input
              value={option.name}
              onChange={(event) => change(at, { name: event.target.value })}
              autoComplete="off"
              maxLength={BOARD_FIELD_OPTION_NAME_MAX}
              aria-label={t('fields.choiceName', { n: at + 1 })}
              className={STATE_FIELD}
            />
            <select
              value={option.colour}
              onChange={(event) => change(at, { colour: event.target.value as LabelColour })}
              aria-label={t('fields.choiceColour', { n: at + 1 })}
              className={STATE_FIELD}
            >
              {LABEL_COLOURS.map((c) => (
                <option key={c} value={c}>
                  {t(`labels.colour.${c}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onOptions(options.filter((_, i) => i !== at))}
              aria-label={t('fields.choiceRemove', { name: option.name || String(at + 1) })}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-8 sm:min-w-8"
            >
              <XIcon size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {options.length < BOARD_FIELD_OPTIONS_MAX ? (
        <Button size="sm" variant="ghost" onClick={add}>
          {t('fields.choiceAdd')}
        </Button>
      ) : null}
    </fieldset>
  );
}
