'use client';

import { QUORUM_COUNT_MAX, type QuorumKind, type QuorumRule } from '@robis/shared';
import Link from 'next/link';
import { type FormEvent, useId, useState } from 'react';
import { Button } from '../../../components/ui/primitives.tsx';
import type { Member } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { quorumLine } from './motion-model.ts';
import { type Board, type MotionStep, useSetQuorumRule } from './use-motions.ts';

/**
 * Who is here, and the quorum it makes. Everyone sees the count and the
 * names; the chair ticks who is present; an admin may change the rule.
 */
export function Attendance({
  workspaceId,
  board,
  members,
  busy,
  mayManageQuorum,
  onStep,
}: {
  workspaceId: string;
  board: Board;
  members: readonly Member[];
  busy: boolean;
  mayManageQuorum: boolean;
  onStep: (step: MotionStep) => void;
}) {
  const { t } = useT();
  const { quorum } = board;
  const line = quorumLine(quorum);
  const here = new Set(board.present.map((person) => person.userId));
  // People attend; an agent is never marked present.
  const people = members.filter((member) => member.kind === 'human');
  return (
    <div className="space-y-1.5">
      <p className="text-xs tabular-nums text-muted">
        <span className={quorum.met ? 'font-medium text-accent-soft' : 'font-medium text-content'}>
          {t(line.lead)}
        </span>{' '}
        {t(line.detail, {
          present: quorum.present,
          seats: quorum.votingSeats,
          needed: quorum.needed,
        })}
        {quorum.votingSeats === 0 && mayManageQuorum ? (
          <>
            {' '}
            <Link
              href={`/workspaces/${workspaceId}/seats`}
              className="font-medium text-content underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('motion.quorumFillSeats')}
            </Link>
          </>
        ) : null}
      </p>
      {board.you.chair ? (
        <details className="text-xs">
          <summary className="inline-flex min-h-6 cursor-pointer items-center rounded-md px-1.5 text-muted hover:bg-content/5 hover:text-content">
            {t('motion.whoIsHere', { count: board.present.length })}
          </summary>
          <fieldset className="mt-1.5 grid gap-1 sm:grid-cols-2">
            <legend className="sr-only">{t('motion.markPresent')}</legend>
            {people.map((member) => (
              <label
                key={member.userId}
                className="flex min-h-6 items-center gap-2 rounded px-1.5 text-content hover:bg-content/5"
              >
                <input
                  type="checkbox"
                  checked={here.has(member.userId)}
                  disabled={busy}
                  onChange={(event) =>
                    onStep({
                      kind: 'presence',
                      userId: member.userId,
                      present: event.target.checked,
                    })
                  }
                  className="size-4 accent-accent"
                />
                <span className="min-w-0 truncate">{member.name}</span>
              </label>
            ))}
          </fieldset>
        </details>
      ) : board.present.length > 0 ? (
        <p className="text-[0.6875rem] text-faint">
          {t('motion.presentList', { names: board.present.map((p) => p.name).join(', ') })}
        </p>
      ) : null}
      {mayManageQuorum ? <QuorumRuleForm workspaceId={workspaceId} rule={quorum.rule} /> : null}
    </div>
  );
}

const KINDS: QuorumKind[] = ['majority', 'count', 'share'];

/** The workspace's quorum, for an admin: a majority of voting seats, a number, or a share. */
function QuorumRuleForm({ workspaceId, rule }: { workspaceId: string; rule: QuorumRule }) {
  const { t } = useT();
  const id = useId();
  const save = useSetQuorumRule(workspaceId);
  const [kind, setKind] = useState<QuorumKind>(rule.kind);
  const [value, setValue] = useState(rule.kind === 'majority' ? 2 : rule.value);
  const max = kind === 'share' ? 100 : QUORUM_COUNT_MAX;

  function submit(event: FormEvent) {
    event.preventDefault();
    const next: QuorumRule =
      kind === 'majority' ? { kind } : { kind, value: Math.min(max, Math.max(1, value)) };
    save.mutate(next);
  }

  return (
    <details className="text-xs">
      <summary className="inline-flex min-h-6 cursor-pointer items-center rounded-md px-1.5 text-muted hover:bg-content/5 hover:text-content">
        {t('motion.quorumRule')}
      </summary>
      <form onSubmit={submit} className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <label htmlFor={`${id}-kind`} className="sr-only">
          {t('motion.quorumRule')}
        </label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value as QuorumKind)}
          className="min-h-6 rounded-md border border-line bg-raised px-1.5 py-1 text-xs text-content"
        >
          {KINDS.map((one) => (
            <option key={one} value={one}>
              {t(`motion.quorumKind.${one}`)}
            </option>
          ))}
        </select>
        {kind !== 'majority' ? (
          <>
            <label htmlFor={`${id}-value`} className="sr-only">
              {t(kind === 'share' ? 'motion.quorumShare' : 'motion.quorumSeats')}
            </label>
            <input
              id={`${id}-value`}
              type="number"
              inputMode="numeric"
              min={1}
              max={max}
              value={value}
              onChange={(event) => setValue(Number(event.target.value) || 1)}
              className="min-h-6 w-16 rounded-md border border-line bg-raised px-1.5 py-1 text-base tabular-nums text-content sm:text-xs"
            />
            <span className="text-muted">
              {t(kind === 'share' ? 'motion.quorumShare' : 'motion.quorumSeats')}
            </span>
          </>
        ) : null}
        <Button size="sm" type="submit" disabled={save.isPending}>
          {t('motion.quorumSave')}
        </Button>
        {save.isError ? (
          <span role="alert" className="basis-full text-danger-soft">
            {(save.error as Error).message}
          </span>
        ) : null}
      </form>
    </details>
  );
}
