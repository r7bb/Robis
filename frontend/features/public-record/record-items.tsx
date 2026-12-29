import { motionMethodWords } from '@robis/shared';
import type { PublicRecord } from '../../lib/server-api.ts';
import { MarkdownView } from '../documents/markdown-view.tsx';
import { CheckItem } from './check-item.tsx';
import { isoOf, recordDay, VOTE_WORDS } from './record-words.ts';

/**
 * One item of each kind on an organization's public record (O6): an
 * adopted motion, approved minutes and a decision, each as the record
 * holds it, by seat and never by person, with Verify beside it.
 */

type Motion = PublicRecord['motions'][number];
type Minutes = PublicRecord['minutes'][number];
type Decision = PublicRecord['decisions'][number];

const ITEM = 'border-t border-line pt-6';
const META = 'text-xs text-muted';
/** A seat as the record names it: "the President", or one since removed. */
const seatPhrase = (name: string | null) => (name ? `the ${name}` : 'a seat since removed');

/** The id a decision's article carries, for a motion's link to it. */
const decisionAnchor = (key: string) => `decision-${key}`;

function voteLine(motion: Motion): string {
  const how = motionMethodWords(motion.method, 'en');
  if (!motion.totals) return `Adopted by ${how}. Too few votes to show a breakdown.`;
  const { yes, no, abstain } = motion.totals;
  return `Adopted by ${how}: ${yes} yes, ${no} no, ${abstain} abstaining.`;
}

export function MotionItem({ motion, token }: { motion: Motion; token: string }) {
  const mover = seatPhrase(motion.movedBy.seatName);
  const seconder = motion.secondedBy ? seatPhrase(motion.secondedBy.seatName) : null;
  return (
    <li className={ITEM}>
      <p className={META}>
        {motion.meeting.title} ·{' '}
        <time dateTime={isoOf(motion.meeting.startsAt)}>{recordDay(motion.meeting.startsAt)}</time>
      </p>
      <blockquote className="mt-3 border-l-2 border-accent/50 pl-4 text-[0.9375rem] leading-relaxed text-content">
        {motion.text}
      </blockquote>
      <ul className="mt-3 space-y-1 text-sm text-muted">
        <li>
          Moved by {mover}
          {seconder ? `; seconded by ${seconder}.` : '; not seconded.'}
        </li>
        {motion.originalText !== motion.text ? (
          <li>As amended; first moved as: {motion.originalText}</li>
        ) : null}
        <li>{voteLine(motion)}</li>
        {motion.rollCall && motion.rollCall.length > 0 ? (
          <li>
            {motion.rollCall.map((one) => `${one.seatName}: ${VOTE_WORDS[one.vote]}`).join('; ')}.
          </li>
        ) : null}
      </ul>
      {motion.decision ? (
        <div className="mt-4 space-y-2">
          <p className={META}>
            Recorded as{' '}
            <a
              href={`#${decisionAnchor(motion.decision.key)}`}
              className="text-content underline underline-offset-2"
            >
              {motion.decision.key}
            </a>
            , and checked through it.
          </p>
          <CheckItem token={token} kind="decision" id={motion.decision.id} />
        </div>
      ) : null}
    </li>
  );
}

export function MinutesItem({ minutes, token }: { minutes: Minutes; token: string }) {
  return (
    <li className={ITEM}>
      <h3 className="text-balance text-lg font-semibold tracking-tight text-content">
        {minutes.meeting.title}
      </h3>
      <p className={`mt-1 ${META}`}>
        Met{' '}
        <time dateTime={isoOf(minutes.meeting.startsAt)}>
          {recordDay(minutes.meeting.startsAt)}
        </time>{' '}
        · approved <time dateTime={isoOf(minutes.approvedAt)}>{recordDay(minutes.approvedAt)}</time>
        {minutes.version > 1 ? ` · version ${minutes.version}, as corrected` : ''}
      </p>
      <details className="mt-4 rounded-lg border border-line/70 bg-raised px-4 py-3">
        <summary className="cursor-pointer text-sm text-content">Read the minutes</summary>
        <MarkdownView text={minutes.text} links="inert" className="mt-4 max-w-[70ch]" />
      </details>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
        <dt className="text-muted">SHA-256</dt>
        <dd className="break-all font-mono text-content">
          <span title={minutes.contentHash}>{minutes.contentHash}</span>
        </dd>
        <dt className="text-muted">Signed</dt>
        <dd className="text-content">
          {minutes.signature
            ? `with key ${minutes.signature.keyId}`
            : 'No, this site had no signing key'}
        </dd>
      </dl>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-muted">
          {minutes.signature
            ? 'The exact text, the statement signed and the signature'
            : 'The exact text'}
        </summary>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/70 bg-raised p-3 leading-relaxed text-muted">
          {minutes.text}
        </pre>
        {minutes.signature ? (
          <>
            <pre className="mt-2 overflow-x-auto rounded-lg border border-line/70 bg-raised p-3 leading-relaxed text-muted">
              {minutes.statement}
            </pre>
            <p className="mt-2 break-all font-mono text-muted">{minutes.signature.value}</p>
          </>
        ) : null}
      </details>
      <div className="mt-4">
        <CheckItem token={token} kind="minutes" id={minutes.id} />
      </div>
    </li>
  );
}

const STATUS_WORDS: Record<Decision['status'], string | null> = {
  proposed: null,
  decided: null,
  superseded: 'Since superseded by a later decision.',
  reversed: 'Since reversed by a later decision.',
};

export function DecisionItem({ decision, token }: { decision: Decision; token: string }) {
  const later = STATUS_WORDS[decision.status];
  return (
    <li id={decisionAnchor(decision.key)} className={`${ITEM} scroll-mt-6`}>
      <p className={META}>
        {decision.key} · decided{' '}
        <time dateTime={isoOf(decision.decidedAt)}>{recordDay(decision.decidedAt)}</time>
        {decision.ownerSeat ? ` · owned by the ${decision.ownerSeat}` : ''}
      </p>
      <h3 className="mt-2 text-balance text-lg font-semibold tracking-tight text-content">
        {decision.title}
      </h3>
      {decision.statement !== decision.title ? (
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-content">{decision.statement}</p>
      ) : null}
      {decision.rationale ? (
        <p className="mt-2 text-sm leading-relaxed text-muted">{decision.rationale}</p>
      ) : null}
      {decision.options.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm">
          {decision.options.map((option) => (
            <li key={option.label} className="text-muted">
              <span className="font-medium text-content">
                {option.chosen ? 'Chosen' : 'Set aside'}:
              </span>{' '}
              {option.label}
              {option.reason ? `. ${option.reason}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
      {later ? <p className="mt-3 text-sm text-muted">{later}</p> : null}
      <p className={`mt-3 break-all font-mono ${META}`}>SHA-256 {decision.contentHash}</p>
      <div className="mt-3">
        <CheckItem token={token} kind="decision" id={decision.id} />
      </div>
    </li>
  );
}
