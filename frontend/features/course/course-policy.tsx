'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../lib/links.ts';
import { charterTemplate } from '../charter/charter-model.ts';
import { CourseExplainer } from './course-consent.tsx';
import { CourseLinkCard } from './course-link.tsx';
import { type CourseState, splitTeam } from './course-model.ts';
import { useCourse, useSetCourse, useSetObserver } from './use-course.ts';

/**
 * An admin's setting "This team is for a course" (D5): one switch that turns
 * on the charter prompt, check ins, contribution records and an observer
 * together. On, it shows what everyone is told, who has agreed so far, the
 * team charter, and the guests who could be the observer.
 */
export function CoursePolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const course = useCourse(workspaceId);
  const set = useSetCourse(workspaceId);
  const state = course.data;
  const on = state?.on === true;

  return (
    <section
      aria-labelledby="course-policy"
      data-course-policy=""
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="course-policy" className="text-sm font-medium text-content">
            {t('course.title')}
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            {on ? t('course.policy.on') : t('course.policy.off')}
          </p>
        </div>
        <Switch
          checked={on}
          onChange={(next) => set.mutate(next)}
          disabled={!state || set.isPending}
          labelledBy="course-policy"
        />
      </div>
      {on && state ? <CourseOn workspaceId={workspaceId} state={state} /> : null}
      {on ? (
        <p className="mt-4 max-w-[60ch] text-xs leading-relaxed text-faint">
          {t('course.policy.offNote')}
        </p>
      ) : null}
      <div aria-live="polite">
        {set.error ? (
          <div className="mt-3">
            <InlineError>
              {set.error instanceof ApiError ? set.error.message : t('course.notChanged')}
            </InlineError>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function CourseOn({ workspaceId, state }: { workspaceId: string; state: CourseState }) {
  const { t } = useT();
  const { agreed, notYet } = splitTeam(state.people);
  return (
    <div className="mt-4 space-y-5 border-t border-line pt-4">
      <CourseLinkCard workspaceId={workspaceId} />
      <CourseExplainer />
      <div>
        <p className="text-sm tabular-nums text-content">
          {state.people.length === 0
            ? t('course.policy.nobody')
            : t('course.policy.tally', { agreed: agreed.length, asked: state.people.length })}
        </p>
        {state.people.length > 0 ? (
          <details className="group mt-2">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft [&::-webkit-details-marker]:hidden">
              {t('course.policy.who')}
              <span
                aria-hidden="true"
                className="inline-block motion-safe:transition-transform motion-safe:duration-[var(--micro)] group-open:rotate-90"
              >
                ›
              </span>
            </summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Names
                title={t('course.policy.agreedList')}
                empty={t('course.policy.noneYet')}
                names={agreed.map((p) => p.name)}
              />
              <Names
                title={t('course.policy.notYetList')}
                empty={t('course.policy.allAgreed')}
                names={notYet.map((p) => p.name)}
              />
            </div>
          </details>
        ) : null}
      </div>
      <p className="text-xs text-muted">
        {state.checkinsOn ? t('course.policy.checkinsOn') : t('course.policy.checkinsOff')}
      </p>
      <CharterLine workspaceId={workspaceId} documentId={state.charterDocumentId} />
      <Observers workspaceId={workspaceId} state={state} />
    </div>
  );
}

function Names({ title, empty, names }: { title: string; empty: string; names: string[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-[0.6875rem] font-medium text-faint">
        {title} <span className="tabular-nums">{names.length}</span>
      </h3>
      {names.length === 0 ? (
        <p className="mt-1.5 text-xs text-muted">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {names.map((name) => (
            <li key={name} className="truncate text-xs text-content">
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The team charter: open it, or start one from the ready made template,
 * made the charter at once, so everyone is asked to agree.
 */
function CharterLine({
  workspaceId,
  documentId,
}: {
  workspaceId: string;
  documentId: string | null;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const client = useQueryClient();
  const start = useMutation({
    mutationFn: async () => {
      const starter = charterTemplate(locale);
      const { templates } = await call(contracts['documentTemplates.list'], {
        params: { workspaceId },
      });
      const kept = templates.find(
        (template) =>
          template.name.trim().toLocaleLowerCase(locale) === starter.name.toLocaleLowerCase(locale),
      );
      const templateId =
        kept?.id ??
        (
          await call(contracts['documentTemplates.create'], {
            params: { workspaceId },
            body: starter,
          })
        ).template.id;
      const { document } = await call(contracts['documentTemplates.start'], {
        params: { workspaceId, templateId },
        body: {},
      });
      await call(contracts['charter.choose'], {
        params: { workspaceId, documentId: document.id },
      });
      return document.id;
    },
    onSuccess: async (id) => {
      await client.invalidateQueries({ queryKey: ['course', workspaceId] });
      router.push(documentHref(workspaceId, id));
    },
  });
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="max-w-[55ch] text-xs text-muted">
        {documentId ? t('course.policy.charterSet') : t('course.policy.charterNone')}
      </p>
      {documentId ? (
        <Link
          href={documentHref(workspaceId, documentId)}
          className="shrink-0 rounded text-xs font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('course.policy.charterOpen')}
        </Link>
      ) : (
        <Button size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
          {start.isPending ? t('course.policy.charterStarting') : t('course.policy.charterStart')}
        </Button>
      )}
      {start.error ? (
        <InlineError>
          {start.error instanceof ApiError ? start.error.message : t('course.notChanged')}
        </InlineError>
      ) : null}
    </div>
  );
}

/** The guests here, each with a switch to make them the observer. */
function Observers({ workspaceId, state }: { workspaceId: string; state: CourseState }) {
  const { t } = useT();
  const set = useSetObserver(workspaceId);
  const observing = new Set(state.observers.map((person) => person.userId));
  return (
    <div>
      <h3 className="text-xs font-medium text-content">{t('course.policy.observer')}</h3>
      <p className="mt-1 max-w-[60ch] text-xs leading-relaxed text-muted">
        {t('course.policy.observerLead')}
      </p>
      {state.guests.length === 0 ? (
        <p className="mt-2 text-xs text-faint">{t('course.policy.noGuests')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/60">
          {state.guests.map((guest) => {
            const labelId = `observer-${guest.userId}`;
            return (
              <li key={guest.userId} className="flex items-center justify-between gap-3 py-2">
                <span id={labelId} className="min-w-0 truncate text-sm text-content">
                  <span className="sr-only">{t('course.policy.observer')}: </span>
                  {guest.name}
                </span>
                <Switch
                  checked={observing.has(guest.userId)}
                  onChange={(next) => set.mutate({ userId: guest.userId, observer: next })}
                  disabled={set.isPending}
                  labelledBy={labelId}
                />
              </li>
            );
          })}
        </ul>
      )}
      {set.error ? (
        <div className="mt-2">
          <InlineError>
            {set.error instanceof ApiError ? set.error.message : t('course.notChanged')}
          </InlineError>
        </div>
      ) : null}
    </div>
  );
}
