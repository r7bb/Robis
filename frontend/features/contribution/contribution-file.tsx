'use client';

import { contracts } from '@robis/shared';
import { type ChangeEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { digestHolds, exportFileName, readRecordFile } from './contribution-model.ts';

type Asked = {
  workspaceId: string;
  user: string | undefined;
  from: string;
  to: string;
  /** The zone the page counted its days in, so the file holds the same record. */
  timeZone: string;
};

/** Take the record away as a file that names the part of the audit trail it came from. */
export function DownloadRecord({ asked, name }: { asked: Asked; name: string }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const file = await call(contracts['contribution.export'], {
        params: { workspaceId: asked.workspaceId },
        query: { user: asked.user, from: asked.from, to: asked.to, timeZone: asked.timeZone },
      });
      saveFile(
        exportFileName(name, asked.from, asked.to),
        JSON.stringify(file, null, 2),
        'application/json',
      );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="sm" onClick={download} disabled={busy}>
        {t(busy ? 'contribution.downloading' : 'contribution.download')}
      </Button>
      {failed ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('contribution.downloadFailed')}
        </p>
      ) : null}
    </div>
  );
}

type Outcome =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'ok'; count: number }
  | { state: 'broken'; seq: number }
  | { state: 'altered' }
  | { state: 'empty' }
  | { state: 'tooLarge' }
  | { state: 'notRecord' }
  | { state: 'failed' };

/** What a check of a file found: its digest first, then the trail it names. */
async function checkFile(workspaceId: string, text: string): Promise<Outcome> {
  const file = readRecordFile(text);
  if (file === null) return { state: 'notRecord' };
  if (!(await digestHolds(file))) return { state: 'altered' };
  if (file.range === null) return { state: 'empty' };
  try {
    const report = await call(contracts['contribution.verify'], {
      params: { workspaceId },
      query: file.range,
    });
    return report.ok
      ? { state: 'ok', count: report.checked }
      : { state: 'broken', seq: report.broken?.seq ?? file.range.fromSeq };
  } catch (error) {
    if (error instanceof ApiError && error.code === 'range_too_large') return { state: 'tooLarge' };
    return { state: 'failed' };
  }
}

/**
 * Check a record downloaded earlier: its digest is recomputed, to see the
 * record in it is as it was downloaded, and the part of the audit trail it
 * names is asked about, where either every event is as it was or the
 * first that is not is named. Only the categories from the trail are
 * covered by the second.
 */
export function CheckRecord({ workspaceId }: { workspaceId: string }) {
  const { t, plural } = useT();
  const inputId = useId();
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });
  const check = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setOutcome({ state: 'checking' });
    try {
      setOutcome(await checkFile(workspaceId, await picked.text()));
    } catch {
      setOutcome({ state: 'failed' });
    }
  };
  const said = (() => {
    switch (outcome.state) {
      case 'idle':
        return null;
      case 'checking':
        return t('contribution.check.checking');
      case 'ok':
        return plural('contribution.check.ok', outcome.count);
      case 'broken':
        return t('contribution.check.broken', { seq: outcome.seq });
      case 'altered':
        return t('contribution.check.altered');
      case 'empty':
        return t('contribution.check.empty');
      case 'tooLarge':
        return t('contribution.check.tooLarge');
      case 'notRecord':
        return t('contribution.check.notRecord');
      case 'failed':
        return t('contribution.check.failed');
    }
  })();
  return (
    <div className="flex flex-col items-start gap-1">
      <label
        htmlFor={inputId}
        className="inline-flex cursor-pointer items-center rounded-md border border-line bg-raised px-2.5 py-1 text-xs font-medium text-content shadow-card transition-colors hover:bg-surface focus-within:ring-2 focus-within:ring-accent-soft"
      >
        {t('contribution.check')}
        <input
          id={inputId}
          type="file"
          accept="application/json,.json"
          onChange={check}
          className="sr-only"
        />
      </label>
      <p role="status" aria-live="polite" className="text-xs text-muted">
        {said}
      </p>
    </div>
  );
}
