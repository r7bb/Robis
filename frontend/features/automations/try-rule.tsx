'use client';

import { contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { actionsOfBranch, type ruleBodyOf } from './rule-editor.ts';
import {
  branchRunLine,
  nextRunLine,
  previewLine,
  type RulePreview,
  stepLine,
} from './rule-model.ts';
import { FIELD, LABEL, QUIET } from './rule-styles.ts';

/**
 * Trying a rule before saving it. A rule set off by changes is tried on the
 * last two weeks: which issues it would have acted on. A scheduled rule
 * shows its next runs and what the first would do; an incoming webhook rule
 * is tried on a sample payload pasted here. Nothing is changed; the answer
 * shows under the button, and goes once the rule is changed.
 */

type Body = ReturnType<typeof ruleBodyOf>;

function IssueList({
  workspaceId,
  issues,
}: {
  workspaceId: string;
  issues: RulePreview['issues'];
}) {
  if (issues.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {issues.map((issue) => (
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
  );
}

function Steps({
  workspaceId,
  body,
  preview,
  nameOf,
}: {
  workspaceId: string;
  body: Body;
  preview: RulePreview;
  nameOf: (id: string) => string;
}) {
  const { locale } = useT();
  const actions = actionsOfBranch(body, preview.branch);
  return (
    <>
      <p>{branchRunLine(preview.branch, locale)}</p>
      {preview.steps.length > 0 ? (
        <ul className="mt-1 space-y-1">
          {preview.steps.map((step, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a step's place matches its action's
            <li key={index}>
              <span className={step.ok ? 'text-content' : 'text-danger-soft'}>
                {stepLine(step, actions[index], nameOf, locale)}
              </span>
              <IssueList workspaceId={workspaceId} issues={step.issues} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Answer({
  workspaceId,
  body,
  preview,
  nameOf,
}: {
  workspaceId: string;
  body: Body;
  preview: RulePreview;
  nameOf: (id: string) => string;
}) {
  const { t, locale } = useT();
  if (body.trigger === 'schedule') {
    return (
      <>
        {preview.nextRuns.length > 0 ? (
          <>
            <p>{t('tryRule.nextRuns')}</p>
            <ul className="mb-1 space-y-0.5 text-content">
              {preview.nextRuns.map((at) => (
                <li key={String(at)}>{nextRunLine(at, body.schedule?.timeZone ?? 'UTC')}</li>
              ))}
            </ul>
          </>
        ) : null}
        <Steps workspaceId={workspaceId} body={body} preview={preview} nameOf={nameOf} />
      </>
    );
  }
  if (body.trigger === 'webhook.received') {
    if (preview.sampleOk === false) {
      return <p className="text-danger-soft">{t('tryRule.notJson')}</p>;
    }
    return <Steps workspaceId={workspaceId} body={body} preview={preview} nameOf={nameOf} />;
  }
  return (
    <>
      <p className="max-w-[65ch] text-pretty">{previewLine(preview, locale)}</p>
      <IssueList workspaceId={workspaceId} issues={preview.issues} />
    </>
  );
}

export function TryRule({
  workspaceId,
  body,
  nameOf,
}: {
  workspaceId: string;
  body: Body;
  nameOf: (id: string) => string;
}) {
  const { t } = useT();
  const sampleId = useId();
  const [sample, setSample] = useState('{\n  "title": "Printer on fire"\n}');
  const webhook = body.trigger === 'webhook.received';
  const asked = {
    trigger: body.trigger,
    conditions: body.conditions,
    action: body.action,
    moreActions: body.moreActions,
    branches: body.branches,
    schedule: body.schedule,
    ...(webhook ? { sample } : {}),
  };
  const fingerprint = JSON.stringify(asked);
  const [triedFor, setTriedFor] = useState<string | null>(null);
  const trying = useMutation({
    mutationFn: (sent: typeof asked) =>
      call(contracts['automations.preview'], { params: { workspaceId }, body: sent }),
    onSuccess: () => setTriedFor(fingerprint),
  });
  // An answer for a rule since changed would mislead: it goes until tried again.
  const current = trying.data && triedFor === fingerprint ? trying.data : null;
  const label =
    body.trigger === 'schedule'
      ? t('tryRule.tryNext')
      : webhook
        ? t('tryRule.trySample')
        : t('tryRule.try');
  return (
    <div className="space-y-2">
      {webhook ? (
        <label className={LABEL} htmlFor={sampleId}>
          {t('tryRule.sample')}
          <textarea
            id={sampleId}
            className={`${FIELD} min-h-24 font-mono text-xs`}
            spellCheck={false}
            value={sample}
            onChange={(e) => setSample(e.target.value)}
          />
        </label>
      ) : null}
      <button
        type="button"
        className={QUIET}
        disabled={trying.isPending}
        onClick={() => trying.mutate(asked)}
      >
        {trying.isPending ? t('tryRule.trying') : label}
      </button>
      <div aria-live="polite" className="text-xs leading-relaxed text-muted">
        {trying.isError ? (
          <p className="text-danger-soft">{t('tryRule.failed')}</p>
        ) : current ? (
          <Answer workspaceId={workspaceId} body={body} preview={current} nameOf={nameOf} />
        ) : null}
      </div>
    </div>
  );
}
