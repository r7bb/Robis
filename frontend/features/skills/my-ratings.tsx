'use client';

import { SKILL_LEVELS, type SkillLevel } from '@robis/shared';
import { useId } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { levelWords, ratingOf } from './skills-model.ts';
import { type MatrixPerson, type MatrixSkill, useRateSkill } from './use-skills.ts';

const PILL =
  'inline-flex min-h-6 cursor-pointer items-center rounded-full border border-line px-3 py-1 text-xs text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

/**
 * Your own ratings: each skill on the list with None, Some and Strong to
 * choose from, saved as soon as chosen, and Clear to take a rating off.
 * Nobody else's ratings are set here, an owner's or admin's included.
 */
export function MyRatings({
  workspaceId,
  skills,
  me,
}: {
  workspaceId: string;
  skills: readonly MatrixSkill[];
  me: MatrixPerson;
}) {
  const { t } = useT();
  const rate = useRateSkill(workspaceId);
  return (
    <section aria-labelledby="skills-mine" className="space-y-3">
      <div>
        <h2 id="skills-mine" className="text-sm font-semibold text-content">
          {t('skills.mine')}
        </h2>
        <p className="mt-0.5 max-w-[60ch] text-pretty text-xs text-muted">{t('skills.mineLead')}</p>
      </div>
      <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
        {skills.map((skill) => (
          <SkillChoice
            key={skill.id}
            skill={skill}
            level={ratingOf(me, skill.id)}
            onRate={(level) => rate.mutate({ skillId: skill.id, level })}
          />
        ))}
      </ul>
      {rate.isError ? <InlineError>{t('skills.rateFailed')}</InlineError> : null}
    </section>
  );
}

/** One skill: its name and description, then None, Some and Strong as one choice. */
function SkillChoice({
  skill,
  level,
  onRate,
}: {
  skill: MatrixSkill;
  level: SkillLevel | null;
  onRate: (level: SkillLevel | null) => void;
}) {
  const { t, locale } = useT();
  const id = useId();
  return (
    <li className="px-4 py-3">
      <fieldset
        aria-describedby={skill.description ? `${id}-about` : undefined}
        className="m-0 min-w-0 border-0 p-0"
      >
        <legend className="text-sm font-medium text-content">{skill.name}</legend>
        {skill.description ? (
          <p id={`${id}-about`} className="text-pretty text-xs text-muted">
            {skill.description}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {SKILL_LEVELS.map((choice) => (
            <label key={choice} className={PILL}>
              <input
                type="radio"
                name={`${id}-level`}
                value={choice}
                checked={level === choice}
                onChange={() => onRate(choice)}
                className="sr-only"
              />
              {levelWords(choice, locale)}
            </label>
          ))}
          {level === null ? null : (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-6"
              aria-label={t('skills.clearNamed', { name: skill.name })}
              onClick={() => onRate(null)}
            >
              {t('skills.clear')}
            </Button>
          )}
        </div>
      </fieldset>
    </li>
  );
}
