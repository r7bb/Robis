'use client';

import { INITIATIVE_DESCRIPTION_MAX, INITIATIVE_NAME_MAX } from '@robis/shared';
import { type FormEvent, type KeyboardEvent, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * An initiative's name and description, changed where they stand, as an
 * issue's are: the name is a heading holding a button, typed over and kept
 * when the field is left; the description has Save and Cancel, since
 * losing paragraphs to a stray click is a worse mistake than a line.
 */

/** The page's heading, a button inside it for those who may rename it. */
export function EditableName({
  name,
  canEdit,
  onSave,
  renameLabel,
  fieldLabel,
  maxLength = INITIATIVE_NAME_MAX,
}: {
  name: string;
  canEdit: boolean;
  onSave: (name: string) => void;
  /** What the button says it does; renaming an initiative unless told. */
  renameLabel?: string;
  /** The field's name; an initiative's unless told. */
  fieldLabel?: string;
  maxLength?: number;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const settled = useRef(false);

  if (draft === null) {
    return (
      <h1 className="text-balance break-words text-xl font-semibold tracking-tight text-content sm:text-2xl">
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              settled.current = false;
              setDraft(name);
            }}
            title={renameLabel ?? t('initiative.rename')}
            className="-mx-1 w-[calc(100%+0.5rem)] cursor-text break-words rounded-md px-1 text-left transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {name}
          </button>
        ) : (
          name
        )}
      </h1>
    );
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    // Escape, or a save already made: the blur as the field goes saves nothing.
    if (settled.current) return;
    settled.current = true;
    const next = draft.trim();
    if (next && next !== name) onSave(next);
    setDraft(null);
  };

  return (
    <form onSubmit={save}>
      <input
        // biome-ignore lint/a11y/noAutofocus: the field exists because the name was just pressed to rename it, so the caret belongs there.
        autoFocus
        value={draft}
        maxLength={maxLength}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          settled.current = true;
          setDraft(null);
        }}
        aria-label={fieldLabel ?? t('initiative.nameLabel')}
        className="-mx-1 w-[calc(100%+0.5rem)] rounded-md border border-line bg-raised px-1 text-xl font-semibold tracking-tight text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-2xl"
      />
    </form>
  );
}

/** What the initiative is for, as plain text with its line breaks kept. */
export function DescriptionField({
  description,
  canEdit,
  onSave,
}: {
  description: string | null;
  canEdit: boolean;
  /** Resolves once saved; rejects with what went wrong. */
  onSave: (description: string | null) => Promise<unknown>;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (draft === null) {
    if (!description && !canEdit) return null;
    if (!description) {
      return (
        <button
          type="button"
          onClick={() => setDraft('')}
          className="rounded text-sm text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('initiative.describe')}
        </button>
      );
    }
    return (
      <div className="group/description">
        <p className="max-w-[65ch] whitespace-pre-wrap break-words text-pretty text-sm leading-relaxed text-muted">
          {description}
        </p>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setDraft(description)}
            className="mt-1 rounded text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('initiative.editDescription')}
          </button>
        ) : null}
      </div>
    );
  }

  async function save() {
    if (draft === null || saving) return;
    setSaving(true);
    setFailed(null);
    try {
      await onSave(draft.trim() || null);
      setDraft(null);
    } catch (error) {
      setFailed((error as Error).message || t('initiative.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(null);
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void save();
    }
  }

  return (
    <div>
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the field exists because Edit was just pressed, so the caret belongs there.
        autoFocus
        value={draft}
        maxLength={INITIATIVE_DESCRIPTION_MAX}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        rows={4}
        aria-label={t('initiative.descriptionLabel')}
        placeholder={t('initiative.descriptionPlaceholder')}
        className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 text-base leading-relaxed text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-md bg-accent px-2.5 py-1 font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? t('initiative.saving') : t('initiative.save')}
        </button>
        <button
          type="button"
          onClick={() => setDraft(null)}
          className="rounded-md px-2 py-1 text-muted hover:text-content"
        >
          {t('initiative.cancel')}
        </button>
        <span className="hidden text-faint sm:inline">{t('initiative.saveKeys')}</span>
      </div>
      {failed ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {failed}
        </p>
      ) : null}
    </div>
  );
}
