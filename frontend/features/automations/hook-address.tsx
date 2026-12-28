'use client';

import { automationHookPath, contracts } from '@robis/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { hookCurl } from './rule-model.ts';
import { QUIET } from './rule-styles.ts';

/**
 * An incoming webhook rule's address: shown whole only once, when it is
 * made, with a way to copy it and a line to try it from a terminal. After
 * that the rule says only whether its address is on, and offers a new one
 * (the old stops working) or to turn it off.
 */

export function HookAddress({
  ruleId,
  token,
  onDone,
}: {
  ruleId: string;
  token: string;
  onDone: () => void;
}) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}${automationHookPath(ruleId, token)}`;
  const copy = () =>
    void navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-accent-soft/50 bg-surface p-3">
      <p className="text-xs font-medium text-content">{t('hook.title')}</p>
      <p className="max-w-[65ch] text-pretty text-xs leading-relaxed text-muted">
        {t('hook.once')}
      </p>
      <p className="break-all rounded-md bg-raised px-2 py-1.5 font-mono text-[0.6875rem] text-content">
        {url}
      </p>
      <p className="text-xs text-faint">{t('hook.curl')}</p>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-raised px-2 py-1.5 font-mono text-[0.6875rem] text-muted">
        {hookCurl(url)}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={QUIET} onClick={copy}>
          {copied ? t('hook.copied') : t('hook.copy')}
        </button>
        <button type="button" className={QUIET} onClick={onDone}>
          {t('hook.done')}
        </button>
        <span aria-live="polite" className="sr-only">
          {copied ? t('hook.copied') : ''}
        </span>
      </div>
    </div>
  );
}

/** On a webhook rule: whether its address is on, a new one, or turn it off. */
export function HookControls({
  workspaceId,
  ruleId,
  on,
  onToken,
  onChanged,
}: {
  workspaceId: string;
  ruleId: string;
  on: boolean;
  onToken: (token: string) => void;
  onChanged: () => void;
}) {
  const { t } = useT();
  const rotate = useMutation({
    mutationFn: () =>
      call(contracts['automations.rotateHook'], { params: { workspaceId, ruleId } }),
    onSuccess: ({ token }) => {
      onToken(token);
      onChanged();
    },
  });
  const revoke = useMutation({
    mutationFn: () =>
      call(contracts['automations.revokeHook'], { params: { workspaceId, ruleId } }),
    onSuccess: onChanged,
  });
  const failed = rotate.error ?? revoke.error;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="text-xs text-faint">{on ? t('hook.on') : t('hook.off')}</span>
      <button
        type="button"
        className={QUIET}
        disabled={rotate.isPending}
        onClick={() => rotate.mutate()}
      >
        {t('hook.rotate')}
      </button>
      {on ? (
        <button
          type="button"
          className={QUIET}
          disabled={revoke.isPending}
          onClick={() => revoke.mutate()}
        >
          {t('hook.revoke')}
        </button>
      ) : null}
      {failed ? (
        <p role="alert" className="w-full text-xs text-danger-soft">
          {failed.message}
        </p>
      ) : null}
    </div>
  );
}
