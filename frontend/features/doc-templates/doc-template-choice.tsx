'use client';

import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { DocTemplate } from './use-doc-templates.ts';

/**
 * What a new doc starts with: blank, or one of the workspace's templates.
 * A native select, as Move to is: there may be many, and the keys already
 * know how to go through one. Shown only once there is a template to offer.
 */
export function DocTemplateChoice({
  templates,
  value,
  onChange,
  disabled,
}: {
  templates: readonly DocTemplate[];
  /** The template chosen, or null for blank. */
  value: string | null;
  onChange: (templateId: string | null) => void;
  disabled: boolean;
}) {
  const { t } = useT();
  const label = useId();
  if (templates.length === 0) return null;
  const chosen = templates.find((template) => template.id === value) ?? null;
  return (
    <div className="space-y-1 px-0.5">
      <div className="flex items-center gap-2">
        <span id={label} className="shrink-0 text-[0.6875rem] text-faint">
          {t('docTemplates.startFrom')}
        </span>
        <select
          data-new-doc-from-template=""
          aria-labelledby={label}
          value={value ?? ''}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value || null)}
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-xs text-content disabled:opacity-60"
        >
          <option value="">{t('docTemplates.blank')}</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </select>
      </div>
      {chosen?.description ? (
        <p className="px-1 text-[0.6875rem] text-faint">{chosen.description}</p>
      ) : null}
    </div>
  );
}
