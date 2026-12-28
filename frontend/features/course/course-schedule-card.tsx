'use client';

import { contracts, type ScheduleChange } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatDay } from '../../lib/time.ts';
import { refusalText } from '../courses/courses-model.ts';
import {
  rhythmLine,
  scheduleDay,
  scheduleKeys,
  type TeamSchedule,
  teamStanding,
} from '../courses/schedule-model.ts';

const CARD = 'rounded-xl border border-line/70 bg-raised p-4 shadow-card';
const SELECT =
  'mt-1 block min-h-10 rounded-md border border-line bg-surface px-3 py-2 text-sm text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * "Your course has a schedule", for the team's owners and admins: what the
 * course published, what adding it would do to a board they choose, and
 * one button to add it. Nothing in the team changes until they press it;
 * a changed schedule is offered again here, never applied by itself.
 */
export function CourseScheduleCard({ workspaceId }: { workspaceId: string }) {
  const boards = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const projectId = chosen ?? boards.data?.projects[0]?.id ?? null;
  const view = useQuery({
    queryKey: scheduleKeys.team(workspaceId, projectId),
    enabled: boards.isSuccess,
    queryFn: () =>
      call(contracts['course.schedule.get'], {
        params: { workspaceId },
        query: projectId ? { projectId } : {},
      }),
  });
  const data = view.data;
  if (!data?.schedule || !data.mayAdd) return null;
  return (
    <ScheduleCard
      workspaceId={workspaceId}
      data={data}
      boards={boards.data?.projects ?? []}
      projectId={projectId}
      choose={setChosen}
    />
  );
}

type Board = { id: string; name: string };

type CardProps = {
  workspaceId: string;
  data: TeamSchedule;
  boards: readonly Board[];
  projectId: string | null;
  choose: (id: string) => void;
};

const HEADINGS = {
  none: 'courseSchedule.team.title',
  new: 'courseSchedule.team.title',
  update: 'courseSchedule.team.changed',
  added: 'courseSchedule.team.added',
} as const;

function ScheduleCard(props: CardProps) {
  const { t, plural } = useT();
  const id = useId();
  const { data } = props;
  const standing = teamStanding(data);
  const schedule = data.schedule;
  if (!schedule) return null;
  return (
    <section aria-labelledby={`${id}-schedule`} className={CARD} data-course-schedule="">
      <h2 id={`${id}-schedule`} className="text-sm font-medium text-content">
        {t(HEADINGS[standing])}
      </h2>
      <p className="mt-1 max-w-[65ch] text-sm text-muted">
        {plural('courseSchedule.team.lead', schedule.items.length, {
          course: schedule.course.name,
        })}
      </p>
      {standing === 'added' && data.added ? (
        <p className="mt-2 text-sm text-content">
          {t('courseSchedule.team.addedOn', { when: formatDay(data.added.addedAt) })}
        </p>
      ) : (
        <AddPanel {...props} version={schedule.version} update={standing === 'update'} />
      )}
    </section>
  );
}

/** Choosing a board, seeing what adding does there, and adding. */
function AddPanel({
  workspaceId,
  data,
  boards,
  projectId,
  choose,
  version,
  update,
}: CardProps & { version: number; update: boolean }) {
  const { t } = useT();
  const client = useQueryClient();
  const add = useMutation({
    mutationFn: (board: string) =>
      call(contracts['course.schedule.add'], {
        params: { workspaceId },
        body: {
          projectId: board,
          version,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    onSuccess: (next, board) => client.setQueryData(scheduleKeys.team(workspaceId, board), next),
  });
  return (
    <>
      <p className="mt-1 max-w-[65ch] text-xs text-muted">{t('courseSchedule.team.consent')}</p>
      {boards.length === 0 ? (
        <p className="mt-3 text-sm text-content">{t('courseSchedule.team.noBoard')}</p>
      ) : (
        <label className="mt-3 block text-xs text-muted">
          {t('courseSchedule.team.board')}
          <select
            value={projectId ?? ''}
            onChange={(event) => choose(event.target.value)}
            className={SELECT}
          >
            {boards.map((board) => (
              <option key={board.id} value={board.id}>
                {board.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {data.board ? <Changes changes={data.board} /> : null}
      <Rhythm data={data} />
      {projectId ? (
        <div className="mt-3">
          <Button
            variant="primary"
            className="min-h-10"
            disabled={add.isPending}
            onClick={() => add.mutate(projectId)}
          >
            {t(update ? 'courseSchedule.team.update' : 'courseSchedule.team.add')}
          </Button>
        </div>
      ) : null}
      <div aria-live="polite">
        {add.error ? (
          <div className="mt-2">
            <InlineError>{refusalText(add.error, t('courseSchedule.team.failed'))}</InlineError>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** What adding does to each milestone on the chosen board, one a row. */
function Changes({ changes }: { changes: readonly ScheduleChange[] }) {
  const { t } = useT();
  if (changes.length === 0) return null;
  const said = (change: ScheduleChange) => {
    if (change.change === 'new') return t('courseSchedule.change.new');
    if (change.change === 'same') return t('courseSchedule.change.same');
    return change.from
      ? t('courseSchedule.change.moves', { from: scheduleDay(change.from) })
      : t('courseSchedule.change.gainsDay');
  };
  return (
    <ul className="mt-3 divide-y divide-line/60 rounded-lg border border-line/70">
      {changes.map((change) => (
        <li
          key={change.title}
          className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2"
        >
          <span className="w-32 shrink-0 text-xs tabular-nums text-muted">
            {scheduleDay(change.on)}
          </span>
          <span className="text-sm text-content">{change.title}</span>
          <span className="ml-auto text-xs text-faint">{said(change)}</span>
        </li>
      ))}
    </ul>
  );
}

function Rhythm({ data }: { data: TeamSchedule }) {
  const { t, locale } = useT();
  const plan = data.schedule?.checkins;
  if (!plan) return null;
  return (
    <p className="mt-3 max-w-[65ch] text-xs leading-relaxed text-content">
      {rhythmLine(plan, locale)} {t('courseSchedule.team.rhythmSets')}
    </p>
  );
}
