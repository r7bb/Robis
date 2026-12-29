'use client';

import { contracts, type PublicRecordKind, type ResponseOf } from '@robis/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { checkedOut, checkWords } from './record-words.ts';

type Answer = ResponseOf<(typeof contracts)['publicRecord.verify']>;
type Outcome =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'answered'; answer: Answer }
  | { state: 'gone' }
  | { state: 'failed' };

/**
 * Verify, for one item on a public record: asks this site to check it
 * again now (minutes against their hash and signature, a decision against
 * its trail) and says what it found. Nothing is checked until asked.
 */
export function CheckItem({
  token,
  kind,
  id,
}: {
  token: string;
  kind: PublicRecordKind;
  id: string;
}) {
  const [outcome, setOutcome] = useState<Outcome>({ state: 'idle' });

  const check = async () => {
    setOutcome({ state: 'checking' });
    try {
      setOutcome({
        state: 'answered',
        answer: await call(contracts['publicRecord.verify'], { params: { token, kind, id } }),
      });
    } catch (error) {
      setOutcome({ state: error instanceof ApiError && error.status === 404 ? 'gone' : 'failed' });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Button size="sm" onClick={() => void check()} disabled={outcome.state === 'checking'}>
        {outcome.state === 'checking' ? 'Checking…' : 'Verify'}
      </Button>
      <p aria-live="polite" className="text-xs">
        {outcome.state === 'answered' ? (
          <span className={checkedOut(outcome.answer.result) ? 'text-content' : 'text-danger-soft'}>
            {checkWords(kind, outcome.answer.result)}
          </span>
        ) : outcome.state === 'gone' ? (
          <span className="text-muted">This is no longer on the record.</span>
        ) : outcome.state === 'failed' ? (
          <span className="text-muted">Could not check just now. Try again in a minute.</span>
        ) : null}
      </p>
    </div>
  );
}
