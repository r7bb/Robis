'use client';

import type { CourseAnswer, Role } from '@robis/shared';
import { can } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import {
  COURSE_RECORDED,
  COURSE_SEEN_BY,
  type CourseState,
  mineLine,
  shouldAsk,
} from './course-model.ts';
import { useAnswerCourse, useCourse } from './use-course.ts';

/** What course mode records and who can see it, as everyone reads it before answering. */
export function CourseExplainer() {
  const { t } = useT();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ExplainList title={t('course.explain.recorded')} lines={COURSE_RECORDED.map((k) => t(k))} />
      <ExplainList title={t('course.explain.who')} lines={COURSE_SEEN_BY.map((k) => t(k))} />
    </div>
  );
}

function ExplainList({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-content">{title}</h3>
      <ul className="mt-2 space-y-1.5">
        {lines.map((line) => (
          <li key={line} className="flex gap-2 text-xs leading-relaxed text-muted">
            <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" />
            <span className="text-pretty">{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Yes or no, to the words as the page shows them; refused politely if they changed. */
function AnswerButtons({
  workspaceId,
  state,
  onAnswered,
}: {
  workspaceId: string;
  state: CourseState;
  onAnswered?: () => void;
}) {
  const { t } = useT();
  const answer = useAnswerCourse(workspaceId);
  const give = (value: CourseAnswer) =>
    answer.mutate({ answer: value, version: state.version }, { onSuccess: () => onAnswered?.() });
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={answer.isPending} onClick={() => give('yes')}>
          {answer.isPending ? t('course.ask.saving') : t('course.ask.yes')}
        </Button>
        <Button size="sm" disabled={answer.isPending} onClick={() => give('no')}>
          {t('course.ask.no')}
        </Button>
      </div>
      {answer.error ? (
        <div className="mt-2">
          <InlineError>
            {answer.error instanceof ApiError && answer.error.code === 'words_changed'
              ? t('course.ask.changed')
              : answer.error instanceof ApiError
                ? answer.error.message
                : t('course.notChanged')}
          </InlineError>
        </div>
      ) : null}
    </>
  );
}

/** The session's "later": asked again on the next visit, never kept anywhere else. */
const LATER_KEY = (workspaceId: string) => `course-later:${workspaceId}`;

function laterChosen(workspaceId: string): boolean {
  try {
    return sessionStorage.getItem(LATER_KEY(workspaceId)) === '1';
  } catch {
    return false;
  }
}

/**
 * The question at the top of the workspace for a member who has not
 * answered course mode as it reads now: what is recorded and who can see
 * it, then yes or no. "Later" puts it away until the next visit.
 */
export function CoursePrompt({ workspaceId, role }: { workspaceId: string; role?: Role }) {
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const on = workspace.data?.workspace.courseMode === true;
  const inTeam = role !== undefined && can(role, 'contribution:read_own');
  const course = useCourse(workspaceId, on && inTeam);
  const [later, setLater] = useState(() => laterChosen(workspaceId));
  if (later || !shouldAsk(course.data) || !course.data) return null;
  const putAway = () => {
    try {
      sessionStorage.setItem(LATER_KEY(workspaceId), '1');
    } catch {
      // Without storage it is put away for as long as the page is open.
    }
    setLater(true);
  };
  return (
    <section
      aria-labelledby="course-ask"
      data-course-prompt=""
      className="mx-auto mt-4 w-full max-w-4xl px-4 md:px-6"
    >
      <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5">
        <h2 id="course-ask" className="text-sm font-semibold text-content">
          {t('course.ask.title')}
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm text-muted">{t('course.ask.lead')}</p>
        <div className="mt-4 border-t border-line/60 pt-4">
          <CourseExplainer />
          <p className="mt-4 max-w-[65ch] text-xs leading-relaxed text-faint">
            {t('course.explain.no')}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <AnswerButtons workspaceId={workspaceId} state={course.data} />
          <Button variant="ghost" size="sm" onClick={putAway}>
            {t('course.ask.later')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/**
 * A member's own answer on the Contribution page, where they can change it
 * at any time: what they said and when, and the question again on asking.
 */
export function CourseAnswerCard({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const on = workspace.data?.workspace.courseMode === true;
  const course = useCourse(workspaceId, on);
  const [changing, setChanging] = useState(false);
  const state = course.data;
  if (!on || !state?.on || !state.me.asked) return null;
  const when = state.me.answeredAt ? formatDay(state.me.answeredAt) : '';
  return (
    <section
      aria-labelledby="course-mine"
      className="mb-6 rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="course-mine" className="text-sm font-medium text-content">
            {t('course.mine.title')}
          </h2>
          <p role="status" className="mt-1 max-w-[65ch] text-sm text-muted">
            {t(mineLine(state), { when })}
          </p>
        </div>
        {changing ? null : (
          <Button size="sm" variant="ghost" onClick={() => setChanging(true)}>
            {t('course.mine.change')}
          </Button>
        )}
      </div>
      {changing ? (
        <div className="mt-4 border-t border-line/60 pt-4">
          <CourseExplainer />
          <p className="mt-4 max-w-[65ch] text-xs leading-relaxed text-faint">
            {t('course.explain.no')}
          </p>
          <div className="mt-4">
            <AnswerButtons
              workspaceId={workspaceId}
              state={state}
              onAnswered={() => setChanging(false)}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
