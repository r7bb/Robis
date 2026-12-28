'use client';

import { charterVersion } from '@robis/shared';
import { useEffect, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { type CharterPerson, readCharter } from './charter-model.ts';
import { useAgreeToCharter, useCharter } from './use-charter.ts';

/**
 * The version of the words on the page, worked out as they change; null
 * until the live text has arrived, so an empty page before it loads is
 * never read as changed words.
 */
function useLiveVersion(text: string, connected: boolean): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!connected) return;
    let current = true;
    void charterVersion(text).then((next) => {
      if (current) setVersion(next);
    });
    return () => {
      current = false;
    };
  }, [text, connected]);
  return connected ? version : null;
}

/**
 * The team charter's bar, on the charter itself (D4): how many in the
 * team have agreed to it as it reads now, the reader's own standing with
 * an I agree button, and who has agreed and who has not yet. Worked out
 * from the words on the page, so a change shows as it is typed; the
 * server checks the same words again when someone agrees.
 */
export function CharterBar({
  workspaceId,
  documentId,
  text,
  connected,
}: {
  workspaceId: string;
  documentId: string;
  /** The document's live text. */
  text: string;
  connected: boolean;
}) {
  const { t } = useT();
  const state = useCharter(workspaceId, documentId);
  const me = useMyId();
  const live = useLiveVersion(text, connected);
  const agree = useAgreeToCharter(workspaceId, documentId);

  const charter = state.data?.charter;
  if (!charter) return null;
  const version = live ?? charter.version;
  const reading = readCharter(charter.people, version, me);
  const mayAgree = state.data?.mayAgree ?? false;
  const standing = mayAgree ? (reading.mine ?? 'not_yet') : null;

  return (
    <section
      data-print-hide=""
      data-charter-bar=""
      aria-label={t('charter.label')}
      className="mt-4 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* The title's Team charter badge already names it; the box leads with where the team stands. */}
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium tabular-nums text-content">
            <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            {charter.people.length === 0
              ? t('charter.nobodyAsked')
              : t('charter.tally', {
                  agreed: reading.agreed.length,
                  asked: charter.people.length,
                })}
          </p>
        </div>
        {standing && standing !== 'agreed' ? (
          <Button
            size="sm"
            variant="primary"
            data-charter-agree=""
            disabled={agree.isPending || live === null}
            onClick={() => agree.mutate(version)}
          >
            {agreeWords(standing, agree.isPending, t)}
          </Button>
        ) : null}
      </div>

      <p
        role="status"
        className={`mt-2 text-xs ${standing === 'changed' ? 'text-content' : 'text-muted'}`}
      >
        {standingLine(standing, reading.myAgreedAt, t)}
      </p>

      {agree.error ? (
        <div className="mt-2">
          <InlineError>
            {agree.error instanceof ApiError ? agree.error.message : t('charter.failed')}
          </InlineError>
        </div>
      ) : null}

      {charter.people.length > 0 ? <WhoAgreed workspaceId={workspaceId} reading={reading} /> : null}
    </section>
  );
}

type Say = ReturnType<typeof useT>['t'];

/** The button's words: saving, agreeing again to changed words, or agreeing. */
function agreeWords(standing: 'changed' | 'not_yet', saving: boolean, t: Say): string {
  if (saving) return t('charter.agreeing');
  return t(standing === 'changed' ? 'charter.agreeAgain' : 'charter.agree');
}

/** Who has agreed and who has not yet, folded until asked for. */
function WhoAgreed({
  workspaceId,
  reading,
}: {
  workspaceId: string;
  reading: ReturnType<typeof readCharter>;
}) {
  const { t } = useT();
  return (
    <details className="group mt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [&::-webkit-details-marker]:hidden">
        {t('charter.who')}
        <span
          aria-hidden="true"
          className="inline-block motion-safe:transition-transform motion-safe:duration-[var(--micro)] group-open:rotate-90"
        >
          ›
        </span>
      </summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <PeopleList
          workspaceId={workspaceId}
          title={t('charter.agreedList')}
          empty={t('charter.noneYet')}
          people={reading.agreed}
        />
        <PeopleList
          workspaceId={workspaceId}
          title={t('charter.waitingList')}
          empty={t('charter.allAgreed')}
          people={reading.waiting}
        />
      </div>
    </details>
  );
}

/** The reader's own line: agreed and when, changed since, asked, or not asked at all. */
function standingLine(
  standing: ReturnType<typeof readCharter>['mine'],
  agreedAt: string | Date | null,
  t: Say,
): string {
  if (standing === 'agreed' && agreedAt)
    return t('charter.agreedOn', { when: formatDay(agreedAt) });
  if (standing === 'changed') return t('charter.changedSince');
  if (standing === 'not_yet') return t('charter.askedToAgree');
  return t('charter.notAsked');
}

function PeopleList({
  workspaceId,
  title,
  empty,
  people,
}: {
  workspaceId: string;
  title: string;
  empty: string;
  people: readonly (CharterPerson & { changed?: boolean })[];
}) {
  const { t } = useT();
  const { people: members } = usePeople(workspaceId);
  return (
    <div className="min-w-0">
      <h3 className="text-[0.6875rem] font-medium text-faint">
        {title} <span className="tabular-nums">{people.length}</span>
      </h3>
      {people.length === 0 ? (
        <p className="mt-1.5 text-xs text-muted">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {people.map((person) => (
            <li key={person.userId} className="flex min-w-0 items-center gap-2">
              <Avatar
                name={person.name}
                seed={person.userId}
                avatar={members.get(person.userId)?.avatar ?? null}
                size="sm"
              />
              <span className="min-w-0 truncate text-sm text-content">{person.name}</span>
              {person.changed ? (
                <span className="shrink-0 text-[0.6875rem] text-faint">
                  {t('charter.changedMark')}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
