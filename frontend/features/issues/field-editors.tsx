'use client';

import { ArrowSquareOutIcon } from '@phosphor-icons/react';
import {
  BOARD_FIELD_TEXT_MAX,
  BOARD_FIELD_URL_MAX,
  type BoardFieldLike,
  type FieldValue,
  parseFieldValue,
} from '@robis/shared';
import { useEffect, useId, useState } from 'react';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { fieldValueText, linkPlace } from './field-words.ts';
import { VALUE_CHIP, VALUE_FIELD, VALUE_SELECT } from './property-look.ts';

/**
 * One of a board's fields on an issue, changed where it stands, as the
 * other properties are: typed values saved when the box is left or Enter
 * is pressed (Escape puts it back), choices, a person and a tick at once.
 * Someone who may only read sees the value as words.
 */

type EditorProps = {
  field: BoardFieldLike;
  value: FieldValue | undefined;
  canEdit: boolean;
  members: readonly Member[] | undefined;
  onChange: (value: FieldValue | null) => void;
};

export function FieldEditor(props: EditorProps) {
  const { field, value, canEdit, members } = props;
  const { t, locale } = useT();
  if (!canEdit) {
    const names = new Map((members ?? []).map((m) => [m.userId, m.name]));
    const text = fieldValueText(field, value, names, locale);
    if (field.kind === 'url' && typeof value === 'string') return <LinkOut url={value} />;
    return (
      <span className="flex min-h-8 items-center px-2 text-sm text-content">
        {text ?? <span className="text-faint">{t('fields.empty')}</span>}
      </span>
    );
  }
  switch (field.kind) {
    case 'select':
      return <SelectEditor {...props} />;
    case 'multi_select':
      return <MultiEditor {...props} />;
    case 'person':
      return <PersonEditor {...props} />;
    case 'checkbox':
      return (
        <span className="flex min-h-8 items-center px-2">
          <input
            type="checkbox"
            checked={value === true}
            onChange={(event) => props.onChange(event.target.checked)}
            aria-label={field.name}
            className="size-4 accent-accent"
          />
        </span>
      );
    case 'date':
      return <DateEditor {...props} />;
    default:
      return <TypedEditor {...props} />;
  }
}

function SelectEditor({ field, value, onChange }: EditorProps) {
  const { t } = useT();
  return (
    <select
      aria-label={field.name}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value || null)}
      className={VALUE_SELECT}
    >
      <option value="">{t('fields.empty')}</option>
      {field.options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );
}

function PersonEditor({ field, value, members, onChange }: EditorProps) {
  const { t } = useT();
  const current = typeof value === 'string' ? value : '';
  const known = (members ?? []).some((m) => m.userId === current);
  return (
    <select
      aria-label={field.name}
      value={current}
      onChange={(event) => onChange(event.target.value || null)}
      className={VALUE_SELECT}
    >
      <option value="">{t('fields.empty')}</option>
      {current && !known ? <option value={current}>{t('fields.personGone')}</option> : null}
      {(members ?? []).map((member) => (
        <option key={member.userId} value={member.userId}>
          {member.name}
        </option>
      ))}
    </select>
  );
}

/** Several choices: a list of ticks that opens under the value, closed by Escape too. */
function MultiEditor({ field, value, onChange }: EditorProps) {
  const { t } = useT();
  const picked = Array.isArray(value) ? value : [];
  const names = field.options.filter((o) => picked.includes(o.id)).map((o) => o.name);
  const toggle = (id: string, on: boolean) =>
    onChange(
      field.options
        .map((o) => o.id)
        .filter((optionId) => (optionId === id ? on : picked.includes(optionId))),
    );
  return (
    <details
      className="group min-w-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}
    >
      <summary
        aria-label={`${field.name}: ${names.join(', ') || t('fields.empty')}`}
        className={`${VALUE_SELECT} flex cursor-pointer list-none items-center truncate [&::-webkit-details-marker]:hidden`}
      >
        {names.length > 0 ? (
          <span className="truncate" title={names.join(', ')}>
            {names.join(', ')}
          </span>
        ) : (
          <span className="text-faint">{t('fields.empty')}</span>
        )}
      </summary>
      <fieldset className="mt-1 space-y-0.5 rounded-md border border-line bg-surface p-1.5">
        <legend className="sr-only">{field.name}</legend>
        {field.options.length === 0 ? (
          <p className="px-1 text-xs text-faint">{t('fields.choicesNone')}</p>
        ) : null}
        {field.options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-11 items-center gap-2 rounded px-1 text-sm text-content hover:bg-content/5 sm:min-h-7"
          >
            <input
              type="checkbox"
              checked={picked.includes(option.id)}
              onChange={(event) => toggle(option.id, event.target.checked)}
              className="accent-accent"
            />
            {option.name}
          </label>
        ))}
      </fieldset>
    </details>
  );
}

function DateEditor({ field, value, onChange }: EditorProps) {
  const { t } = useT();
  const day = typeof value === 'string' ? value : '';
  return (
    <span className="flex min-w-0 items-center gap-1">
      <input
        type="date"
        value={day}
        onChange={(event) => onChange(event.target.value || null)}
        aria-label={field.name}
        className={`${VALUE_FIELD} min-w-0 flex-1`}
      />
      {day ? (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={t('fields.clearLabel', { name: field.name })}
          className={VALUE_CHIP}
        >
          {t('issue.clear')}
        </button>
      ) : null}
    </span>
  );
}

/** What a number field takes, as its bounds say. */
function numberHint(field: BoardFieldLike, t: ReturnType<typeof useT>['t']): string {
  const { min, max } = field;
  if (min !== null && max !== null) return t('fields.numberBetween', { min, max });
  if (min !== null) return t('fields.numberAtLeast', { min });
  if (max !== null) return t('fields.numberAtMost', { max });
  return t('fields.numberProblem');
}

const shownOf = (value: FieldValue | undefined) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** Text, a number or a link, typed, and saved once it reads as one. */
function TypedEditor({ field, value, onChange }: EditorProps) {
  const { t } = useT();
  const shown = shownOf(value);
  const [typed, setTyped] = useState(shown);
  const [problem, setProblem] = useState<string | null>(null);
  const problemId = useId();
  // Someone else may change it: follow unless mid-edit.
  useEffect(() => {
    setTyped(shown);
    setProblem(null);
  }, [shown]);

  function commit() {
    const text = typed.trim();
    if (text === shown) return;
    const raw = field.kind === 'number' && text !== '' ? Number(text) : text;
    const parsed = parseFieldValue(field, raw);
    if (!parsed.ok) {
      setProblem(
        field.kind === 'number'
          ? numberHint(field, t)
          : field.kind === 'url'
            ? t('fields.urlProblem')
            : t('fields.textProblem', { max: BOARD_FIELD_TEXT_MAX }),
      );
      return;
    }
    setProblem(null);
    onChange(parsed.value);
  }

  const isUrl = field.kind === 'url';
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex min-w-0 items-center gap-1">
        <input
          type={isUrl ? 'url' : 'text'}
          inputMode={field.kind === 'number' ? 'decimal' : isUrl ? 'url' : 'text'}
          autoComplete="off"
          value={typed}
          maxLength={isUrl ? BOARD_FIELD_URL_MAX : BOARD_FIELD_TEXT_MAX}
          placeholder={t('fields.empty')}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            } else if (event.key === 'Escape' && typed !== shown) {
              event.stopPropagation();
              setTyped(shown);
              setProblem(null);
            }
          }}
          aria-label={field.name}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
          className={`${VALUE_FIELD} min-w-0 flex-1`}
        />
        {isUrl && shown ? <LinkOut url={shown} iconOnly /> : null}
      </span>
      {problem ? (
        <span id={problemId} role="alert" className="px-2 text-xs text-danger-soft">
          {problem}
        </span>
      ) : null}
    </span>
  );
}

/** A link's value, opened in a new tab, never told where it came from. */
function LinkOut({ url, iconOnly = false }: { url: string; iconOnly?: boolean }) {
  const { t } = useT();
  const place = linkPlace(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('fields.openLink', { place })}
      className={`${VALUE_CHIP} inline-flex items-center gap-1`}
    >
      {iconOnly ? null : (
        <span className="truncate" title={place}>
          {place}
        </span>
      )}
      <ArrowSquareOutIcon size={14} aria-hidden="true" />
    </a>
  );
}
