'use client';

import { useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  ORGANIZATION_STARTS,
  type OrganizationStart,
  WORKSPACE_KINDS,
  type WorkspaceKind,
} from './workspace-kind.ts';

/** Radios drawn as pills, 24px tall at least; the ring follows the keyboard. */
const PILL =
  'inline-flex min-h-6 cursor-pointer items-center rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

type Choice = { kind: WorkspaceKind; start: OrganizationStart };

/**
 * A team or a student organization (O8), and for an organization the
 * template it starts from: each a group of radios under its legend, with
 * one line under it saying what the chosen one does.
 */
export function WorkspaceKindChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: Choice;
  onChange: (choice: Choice) => void;
  disabled?: boolean;
}) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="space-y-2">
      <fieldset
        disabled={disabled}
        aria-describedby={`${id}-kind-about`}
        className="m-0 min-w-0 border-0 p-0 disabled:opacity-60"
      >
        <legend className="mb-1 text-xs text-muted">{t('workspaceKind.legend')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {WORKSPACE_KINDS.map((kind) => (
            <label key={kind} className={PILL}>
              <input
                type="radio"
                name={`${id}-kind`}
                value={kind}
                checked={value.kind === kind}
                onChange={() => onChange({ ...value, kind })}
                className="sr-only"
              />
              {t(`workspaceKind.${kind}`)}
            </label>
          ))}
        </div>
        <p id={`${id}-kind-about`} className="mt-1 text-xs text-muted">
          {t(`workspaceKind.${value.kind}About`)}
        </p>
      </fieldset>
      {value.kind === 'organization' ? (
        <fieldset
          disabled={disabled}
          aria-describedby={`${id}-start-about`}
          className="m-0 min-w-0 border-0 p-0 disabled:opacity-60"
        >
          <legend className="mb-1 text-xs text-muted">{t('workspaceKind.startLegend')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {ORGANIZATION_STARTS.map((start) => (
              <label key={start} className={PILL}>
                <input
                  type="radio"
                  name={`${id}-start`}
                  value={start}
                  checked={value.start === start}
                  onChange={() => onChange({ ...value, start })}
                  className="sr-only"
                />
                {t(`workspaceKind.start.${start}`)}
              </label>
            ))}
          </div>
          <p id={`${id}-start-about`} className="mt-1 text-xs text-muted">
            {t(`workspaceKind.start.${value.start}About`)}
          </p>
        </fieldset>
      ) : null}
    </div>
  );
}
