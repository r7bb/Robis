'use client';

import type { SkillBoard, SkillCover } from '@robis/shared';
import { Button, Pill } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { coverWords, levelWords, ratingOf, type SkillsFilter } from './skills-model.ts';
import type { MatrixPerson, MatrixSkill } from './use-skills.ts';

const BOX = 'rounded-xl border border-line/70 bg-raised shadow-card';

/** Each button is at least 24px high, as WCAG 2.2 asks of a target. */
const ACTION = 'min-h-6';

const FILTERS: readonly SkillsFilter[] = ['voting_seats', 'everyone'];

/** Voting seat holders only, or everyone: offered only when someone holds a voting seat. */
export function SkillsFilterChoice({
  filter,
  onFilter,
}: {
  filter: SkillsFilter;
  onFilter: (filter: SkillsFilter) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0">
      <legend className="sr-only">{t('skills.filter.label')}</legend>
      {FILTERS.map((choice) => (
        <Button
          key={choice}
          size="sm"
          className={ACTION}
          variant={choice === filter ? 'secondary' : 'ghost'}
          aria-pressed={choice === filter}
          onClick={() => onFilter(choice)}
        >
          {t(choice === 'voting_seats' ? 'skills.filter.voting' : 'skills.filter.everyone')}
        </Button>
      ))}
    </fieldset>
  );
}

/**
 * Each skill's cover among the people shown, "2 strong, 1 some", and a
 * Thin cover mark in words where nobody the board counts rates themselves
 * Strong. A list, so it reads on a phone without scrolling sideways.
 */
export function CoverList({
  skills,
  covers,
  board,
}: {
  skills: readonly MatrixSkill[];
  covers: ReadonlyMap<string, SkillCover>;
  board: SkillBoard;
}) {
  const { t, locale } = useT();
  return (
    <section aria-labelledby="skills-cover" className="space-y-2">
      <h2 id="skills-cover" className="text-sm font-semibold text-content">
        {t('skills.cover.heading')}
      </h2>
      <p className="max-w-[60ch] text-pretty text-xs text-muted">
        {t(board === 'voting_seats' ? 'skills.cover.thinVoting' : 'skills.cover.thinEveryone')}
      </p>
      <ul className={`divide-y divide-line/50 ${BOX}`} data-skills-cover>
        {skills.map((skill) => {
          const cover = covers.get(skill.id);
          return (
            <li
              key={skill.id}
              className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2.5"
            >
              <span className="min-w-0 break-words text-sm font-medium text-content">
                {skill.name}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted">
                {cover ? coverWords(cover, locale) : null}
                {skill.thin ? <Pill tone="accent">{t('skills.cover.thin')}</Pill> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * People as rows and skills as columns, each cell the level in words. On
 * a narrow screen the table scrolls sideways within itself and the names
 * stay put at the left.
 */
export function MatrixTable({
  skills,
  people,
}: {
  skills: readonly MatrixSkill[];
  people: readonly MatrixPerson[];
}) {
  const { t, locale } = useT();
  return (
    <section aria-labelledby="skills-matrix" className="space-y-2">
      <h2 id="skills-matrix" className="text-sm font-semibold text-content">
        {t('skills.matrix.heading')}
      </h2>
      <p className="text-xs text-faint sm:hidden">{t('skills.matrix.scroll')}</p>
      {people.length === 0 ? (
        <p className="text-sm text-muted">{t('skills.matrix.nobody')}</p>
      ) : (
        <section
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls sideways is reached by keyboard to scroll it
          tabIndex={0}
          aria-label={t('skills.matrix.caption')}
          className={`overflow-x-auto overscroll-x-contain ${BOX} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
          data-skills-matrix
        >
          <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
            <caption className="sr-only">{t('skills.matrix.caption')}</caption>
            <thead className="text-xs text-muted">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 border-b border-line/60 bg-raised px-3 py-2 font-medium"
                >
                  {t('skills.matrix.member')}
                </th>
                {skills.map((skill) => (
                  <th
                    key={skill.id}
                    scope="col"
                    className="min-w-[6.5rem] max-w-[10rem] border-b border-line/60 px-3 py-2 align-bottom font-medium"
                  >
                    {skill.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.userId}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 max-w-[9rem] border-b border-line/50 bg-raised px-3 py-2 align-top font-medium text-content"
                  >
                    <span className="block break-words">{person.name}</span>
                    {person.votingSeat ? (
                      <span className="block text-xs font-normal text-muted">
                        {t('skills.matrix.votingSeat')}
                      </span>
                    ) : null}
                  </th>
                  {skills.map((skill) => {
                    const level = ratingOf(person, skill.id);
                    return (
                      <td
                        key={skill.id}
                        className={`border-b border-line/50 px-3 py-2 align-top ${level === 2 ? 'font-medium text-content' : level === null ? 'text-faint' : 'text-muted'}`}
                      >
                        {level === null ? t('skills.notRated') : levelWords(level, locale)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}
