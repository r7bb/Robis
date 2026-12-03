'use client';

import type { DocumentKind } from '@robis/shared';

const PILL =
  'cursor-pointer rounded-full border border-line px-2 py-1 text-[11px] text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

const LABELS: Record<DocumentKind, string> = { text: 'Doc', whiteboard: 'Whiteboard' };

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
  return (
    <fieldset disabled={disabled} className="px-0.5 disabled:opacity-60">
      <legend className="sr-only">Make it a</legend>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(LABELS) as DocumentKind[]).map((kind) => (
          <label key={kind} className={PILL}>
            <input
              type="radio"
              name="document-kind"
              value={kind}
              checked={value === kind}
              onChange={() => onChange(kind)}
              className="sr-only"
            />
            {LABELS[kind]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
