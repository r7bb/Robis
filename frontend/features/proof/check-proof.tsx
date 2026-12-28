'use client';

import { contracts, PROOF_KEYS_PATH, type ResponseOf } from '@robis/shared';
import { type ChangeEvent, useId, useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import {
  categoryName,
  NAMES_NOTE,
  proofDay,
  proofFigure,
  proofTitle,
  sourceWords,
  workspaceSize,
} from './proof-words.ts';

type Answer = ResponseOf<(typeof contracts)['proofs.check']>;
type Outcome =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'notJson' }
  | { state: 'failed' }
  | { state: 'answered'; answer: Answer };

/** Why a file did not check, in plain words. */
const REASONS: Record<Extract<Answer, { ok: false }>['reason'], string> = {
  not_file: 'This is not a Robis proof of work file.',
  not_canonical:
    'The summary in this file has been reformatted or edited, so it is not the text that was signed.',
  not_summary: 'The summary in this file is not one Robis writes.',
  unknown_key: 'This file names a key this site does not list, so it cannot be checked here.',
  bad_signature:
    'The signature does not match the summary: the file was changed after it was signed.',
  key_retired:
    'The key that signed this file was retired before the date the file names, so this site no longer vouches for it.',
};

/**
 * Check a downloaded proof of work file: choose it or paste it, and this
 * site says whether its summary is exactly what one of its listed keys
 * signed, and shows the summary as it was signed.
 */
export function CheckProof() {
  const pasteId = useId();
  const fileId = useId();
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });

  const check = async (raw: string) => {
    let file: unknown;
    try {
      file = JSON.parse(raw);
    } catch {
      setOutcome({ state: 'notJson' });
      return;
    }
    setOutcome({ state: 'checking' });
    try {
      setOutcome({
        state: 'answered',
        answer: await call(contracts['proofs.check'], { body: { file } }),
      });
    } catch {
      setOutcome({ state: 'failed' });
    }
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    const raw = await picked.text();
    setText(raw);
    await check(raw);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={fileId}
          className="inline-flex min-h-10 cursor-pointer items-center rounded-md border border-line bg-raised px-3 text-sm font-medium text-content shadow-card transition-colors hover:bg-surface focus-within:ring-2 focus-within:ring-accent-soft"
        >
          Choose a file
          <input
            id={fileId}
            type="file"
            accept="application/json,.json"
            onChange={pick}
            className="sr-only"
          />
        </label>
        <span className="text-sm text-muted">or paste it below.</span>
      </div>
      <div>
        <label htmlFor={pasteId} className="block text-xs text-muted">
          The file’s contents
        </label>
        <textarea
          id={pasteId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={6}
          spellCheck={false}
          className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 font-mono text-xs text-content outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        />
      </div>
      <Button
        variant="primary"
        onClick={() => void check(text)}
        disabled={!text.trim() || outcome.state === 'checking'}
      >
        {outcome.state === 'checking' ? 'Checking…' : 'Check this file'}
      </Button>
      <div role="status" aria-live="polite">
        <Result outcome={outcome} />
      </div>
    </div>
  );
}

function Result({ outcome }: { outcome: Outcome }) {
  switch (outcome.state) {
    case 'idle':
    case 'checking':
      return null;
    case 'notJson':
      return <p className="text-sm text-danger-soft">This is not a JSON file.</p>;
    case 'failed':
      return (
        <p className="text-sm text-danger-soft">The check could not run. Try again in a moment.</p>
      );
    case 'answered':
      return outcome.answer.ok ? (
        <Signed answer={outcome.answer} />
      ) : (
        <p className="text-sm text-danger-soft">{REASONS[outcome.answer.reason]}</p>
      );
  }
}

function Signed({ answer }: { answer: Extract<Answer, { ok: true }> }) {
  const { summary } = answer;
  return (
    <div className="rounded-xl border border-accent/40 bg-raised p-4">
      <p className="text-sm font-medium text-content">
        The signature matches. Robis issued this summary, unchanged, on{' '}
        {proofDay(summary.publishedAt.slice(0, 10))}, signed with key {answer.keyId} (listed at{' '}
        <a className="underline underline-offset-2" href={PROOF_KEYS_PATH}>
          {PROOF_KEYS_PATH}
        </a>
        ).
      </p>
      <p className="mt-3 text-sm text-content">{proofTitle(summary)}</p>
      <p className="text-xs text-muted">
        {proofDay(summary.period.from)} to {proofDay(summary.period.to)}, in{' '}
        {workspaceSize(summary.workspace.members)}
      </p>
      <p className="mt-1 text-xs text-faint">{NAMES_NOTE}</p>
      <ul className="mt-3 divide-y divide-line/50">
        {summary.categories.map((entry) => (
          <li
            key={entry.category}
            className="flex min-h-9 items-center justify-between gap-3 text-sm"
          >
            <span className="text-muted">
              {categoryName(entry.category)}{' '}
              <span className="text-xs text-faint">({sourceWords(entry).badge})</span>
            </span>
            <span className="font-semibold tabular-nums text-content">{proofFigure(entry)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        The signature shows who issued the summary and that it is unchanged. It does not say more
        than the summary does: Verifiable counts come from the audit trail, Editable counts from
        things members can edit.
      </p>
    </div>
  );
}
