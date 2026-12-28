'use client';

import { COURSE_NAME_MAX, contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type CourseDetail, coursesKeys, type Proposal, refusalText } from './courses-model.ts';
import { FIELD } from './courses-view.tsx';
import {
  coverage,
  DAY_WORDS,
  defaultNames,
  movePerson,
  outsideSizes,
  teamsToMake,
} from './form-teams-model.ts';

/**
 * The proposed teams, to arrange by hand: rename a team, move anyone to
 * another with a plain select (keyboard and screen reader alike), see what
 * each covers, then make them or discard the roster.
 */
export function ProposalEditor({ data, proposal }: { data: CourseDetail; proposal: Proposal }) {
  const { t, plural } = useT();
  const client = useQueryClient();
  const courseId = data.course.id;
  const [teams, setTeams] = useState(() => proposal.teams.map((team) => [...team]));
  const [names, setNames] = useState(() => defaultNames(data.course.name, proposal.teams.length));
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: coursesKeys.detail(courseId) });
    await client.invalidateQueries({ queryKey: coursesKeys.list, exact: true });
  };
  const create = useMutation({
    mutationFn: () =>
      call(contracts['courses.roster.createTeams'], {
        params: { courseId },
        body: {
          teams: teamsToMake(teams, names),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          // The number shown beside the button, sent back as confirmed.
          confirmInvitations: proposal.people.length,
        },
      }),
    onSuccess: refresh,
  });
  const discard = useMutation({
    mutationFn: () => call(contracts['courses.roster.discard'], { params: { courseId } }),
    onSuccess: refresh,
  });
  const busy = create.isPending || discard.isPending;
  const nameOf = new Map(proposal.people.map((person) => [person.id, person]));
  return (
    <div className="mt-4 space-y-4">
      <div>
        <h3 className="text-sm font-medium text-content">{t('formTeams.proposal')}</h3>
        <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-muted">
          {t('formTeams.proposalLead')}
        </p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2">
        {teams.map((team, index) => (
          <TeamCard
            // Teams keep their places as people move, so the place is the team.
            // biome-ignore lint/suspicious/noArrayIndexKey: a team is its place in the list
            key={index}
            index={index}
            team={team}
            teams={teams.length}
            name={names[index] ?? ''}
            proposal={proposal}
            nameOf={nameOf}
            onRename={(next) => setNames(names.map((one, at) => (at === index ? next : one)))}
            onMove={(personId, to) => setTeams(movePerson(teams, personId, to))}
          />
        ))}
      </ol>
      <div className="max-w-[65ch] space-y-1 text-xs leading-relaxed">
        <p className="font-medium text-content">
          {plural('formTeams.confirm', proposal.people.length)}
        </p>
        <p className="text-muted">{t('formTeams.limits')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => create.mutate()}>
          {create.isPending ? t('formTeams.creating') : t('formTeams.create')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => discard.mutate()}>
          {t('formTeams.discard')}
        </Button>
      </div>
      <div aria-live="polite">
        {create.error || discard.error ? (
          <InlineError>
            {refusalText(create.error ?? discard.error, t('courses.failed'))}
          </InlineError>
        ) : null}
      </div>
    </div>
  );
}

function TeamCard({
  index,
  team,
  teams,
  name,
  proposal,
  nameOf,
  onRename,
  onMove,
}: {
  index: number;
  team: string[];
  teams: number;
  name: string;
  proposal: Proposal;
  nameOf: Map<string, Proposal['people'][number]>;
  onRename: (next: string) => void;
  onMove: (personId: string, to: number) => void;
}) {
  const { t, plural } = useT();
  const covered = coverage(team, proposal.people);
  const hours = covered.runs
    .map((run) => t('formTeams.hours', { day: t(DAY_WORDS[run.day]!), from: run.from, to: run.to }))
    .join(', ');
  return (
    <li className="rounded-lg border border-line bg-surface p-3">
      <label className="block text-xs text-muted">
        <span className="sr-only">{t('formTeams.teamName', { n: index + 1 })}</span>
        <input
          value={name}
          maxLength={COURSE_NAME_MAX}
          onChange={(event) => onRename(event.target.value)}
          className={`${FIELD} font-medium`}
        />
      </label>
      <p className="mt-2 text-xs tabular-nums text-faint">
        {plural('formTeams.people', team.length)}
      </p>
      <ul className="mt-2 space-y-1">
        {team.map((personId) => {
          const person = nameOf.get(personId);
          if (!person) return null;
          return (
            <li key={personId} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate text-content">
                {person.name}
                {person.skills.length > 0 ? (
                  <span className="text-xs text-faint"> · {person.skills.join(', ')}</span>
                ) : null}
              </span>
              <label className="shrink-0 text-xs text-muted">
                <span className="sr-only">{t('formTeams.moveTo', { name: person.name })}</span>
                <select
                  value={index}
                  onChange={(event) => onMove(personId, Number(event.target.value))}
                  className="min-h-9 rounded-md border border-line bg-raised px-2 text-xs text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  {Array.from({ length: teams }, (_, to) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: teams are their places
                    <option key={to} value={to}>
                      {t('formTeams.teamN', { n: to + 1 })}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          );
        })}
      </ul>
      <dl className="mt-3 space-y-1 text-xs text-muted">
        <div>
          <dt className="sr-only">{t('formTeams.skillsLabel')}</dt>
          <dd>
            {covered.skills.length > 0
              ? t('formTeams.skills', { skills: covered.skills.join(', ') })
              : t('formTeams.noSkills')}
          </dd>
        </div>
        <div>
          <dt className="sr-only">{t('formTeams.hoursLabel')}</dt>
          <dd>{hours ? t('formTeams.shared', { hours }) : t('formTeams.noShared')}</dd>
        </div>
      </dl>
      {covered.alone > 0 ? (
        <p className="mt-2 text-xs text-danger-soft">{plural('formTeams.alone', covered.alone)}</p>
      ) : null}
      {team.length > 0 && outsideSizes(team.length, proposal) ? (
        <p className="mt-1 text-xs text-danger-soft">
          {t('formTeams.outside', { min: proposal.min, max: proposal.max })}
        </p>
      ) : null}
    </li>
  );
}
