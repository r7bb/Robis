'use client';

import { DOCUMENT_KINDS, type DocumentKind } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';

const PILL =
  'cursor-pointer rounded-full border border-line px-2 py-1 text-[0.6875rem] text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

/** Words or a whiteboard: chosen under the name, as a board's start is. */
export function DocumentKindChoice({
  value,
  onChange,
  disabled,
}: {
  value: DocumentKind;
  onChange: (kind: DocumentKind) => void;
  disabled: boolean;
}) {
  const { t } = useT();
  return (
    <fieldset disabled={disabled} className="px-0.5 disabled:opacity-60">
      <legend className="sr-only">{t('sidebar.docKind')}</legend>
      <div className="flex flex-wrap gap-1">
        {DOCUMENT_KINDS.map((kind) => (
          <label key={kind} className={PILL}>
            <input
              type="radio"
              name="document-kind"
              value={kind}
              checked={value === kind}
              onChange={() => onChange(kind)}
              className="sr-only"
            />
            {t(`sidebar.docKind.${kind}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * "Only me": the document starts as a draft, which nobody else sees, not
 * even an admin, until its writer publishes it to the workspace.
 */
export function DraftChoice({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (draft: boolean) => void;
  disabled: boolean;
}) {
  const { t } = useT();
  return (
    <fieldset disabled={disabled} className="px-0.5 disabled:opacity-60">
      <legend className="sr-only">{t('sidebar.docAudience')}</legend>
      <div className="flex flex-wrap gap-1">
        {([false, true] as const).map((onlyMe) => (
          <label key={String(onlyMe)} className={PILL}>
            <input
              type="radio"
              name="document-audience"
              value={onlyMe ? 'me' : 'workspace'}
              checked={value === onlyMe}
              onChange={() => onChange(onlyMe)}
              className="sr-only"
            />
            {onlyMe ? t('sidebar.docOnlyMe') : t('sidebar.docEveryone')}
          </label>
        ))}
      </div>
      {value ? (
        <p className="mt-1 text-[0.6875rem] text-faint">{t('sidebar.docOnlyMeHint')}</p>
      ) : null}
    </fieldset>
  );
}
