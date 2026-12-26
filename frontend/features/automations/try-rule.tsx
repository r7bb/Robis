'use client';

import { type AutomationCondition, contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { previewLine, type Rule } from './rule-model.ts';

/**
 * Trying a rule before adding it: which issues it would have acted on in
 * the last two weeks. Nothing is changed; the answer shows under the button.
 */
export function TryRule({
  workspaceId,
  trigger,
  conditions,
  className,
}: {
  workspaceId: string;
  trigger: Rule['trigger'];
  conditions: AutomationCondition[];
  className: string;
}) {
  const { t, locale } = useT();
  const trying = useMutation({
    mutationFn: () =>
      call(contracts['automations.preview'], {
        params: { workspaceId },
        body: { trigger, conditions },
      }),
  });
  return (
    <div className="space-y-1.5">
      <button
        type="button"
        className={className}
        disabled={trying.isPending}
        onClick={() => trying.mutate()}
      >
        {trying.isPending ? t('tryRule.trying') : t('tryRule.try')}
      </button>
      <div aria-live="polite" className="text-xs leading-relaxed text-muted">
        {trying.isError ? (
          <p className="text-danger-soft">{t('tryRule.failed')}</p>
        ) : trying.data ? (
          <>
            <p className="max-w-[65ch] text-pretty">{previewLine(trying.data, locale)}</p>
            {trying.data.issues.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {trying.data.issues.map((issue) => (
                  <li key={issue.id} className="truncate">
                    <Link
                      href={issueHref(workspaceId, issue.id)}
                      className="font-mono text-faint hover:text-content"
                    >
                      {issue.key}
                    </Link>{' '}
                    <span className="text-content">{issue.title}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
