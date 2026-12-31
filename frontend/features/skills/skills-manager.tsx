'use client';

import { SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX, SKILLS_MAX } from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { templateSkills } from './skills-model.ts';
import { type MatrixSkill, useAddSkills, useRemoveSkill, useSaveSkill } from './use-skills.ts';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm';
const LABEL = 'mb-1 block text-xs font-medium text-muted';

/**
 * The list of skills, for owners and admins: start from the board
 * template while it is empty, add a skill, rename or describe one, or
 * take one off with everyone's ratings of it, asked first.
 */
export function SkillsManager({
  workspaceId,
  skills,
}: {
  workspaceId: string;
  skills: readonly MatrixSkill[];
}) {
  const { t, locale } = useT();
  const [adding, setAdding] = useState(false);
  const template = useAddSkills(workspaceId);
  const room = skills.length < SKILLS_MAX;
  return (
    <section aria-labelledby="skills-manage" className="space-y-3">
      <div>
        <h2 id="skills-manage" className="text-sm font-semibold text-content">
          {t('skills.manage.heading')}
        </h2>
        <p className="mt-0.5 max-w-[60ch] text-pretty text-xs text-muted">
          {t('skills.manage.lead', { max: SKILLS_MAX })}
        </p>
      </div>
      {skills.length > 0 ? (
        <ul className="divide-y divide-line/50 overflow-hidden rounded-xl border border-line/70 bg-raised shadow-card">
          {skills.map((skill) => (
            <SkillLine key={skill.id} workspaceId={workspaceId} skill={skill} />
          ))}
        </ul>
      ) : null}
      {adding ? <SkillForm workspaceId={workspaceId} onDone={() => setAdding(false)} /> : null}
      <div className="flex flex-wrap gap-2">
        {skills.length === 0 ? (
          <Button
            variant="primary"
            disabled={template.isPending}
            onClick={() => template.mutate(templateSkills(locale))}
          >
            {t(template.isPending ? 'skills.manage.templating' : 'skills.manage.template')}
          </Button>
        ) : null}
        {room && !adding ? (
          <Button onClick={() => setAdding(true)}>{t('skills.manage.add')}</Button>
        ) : null}
      </div>
      {template.isError ? <InlineError>{t('skills.manage.templateFailed')}</InlineError> : null}
    </section>
  );
}

/** One skill on the list, with Edit and Remove; Remove asks first. */
function SkillLine({ workspaceId, skill }: { workspaceId: string; skill: MatrixSkill }) {
  const { t } = useT();
  const [mode, setMode] = useState<'read' | 'edit' | 'remove'>('read');
  const remove = useRemoveSkill(workspaceId);
  if (mode === 'edit') {
    return (
      <li className="p-3 sm:p-4">
        <SkillForm workspaceId={workspaceId} skill={skill} onDone={() => setMode('read')} />
      </li>
    );
  }
  const name = skill.name;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="break-words text-sm font-medium text-content">{name}</p>
        {skill.description ? (
          <p className="mt-0.5 text-pretty break-words text-xs text-muted">{skill.description}</p>
        ) : null}
      </div>
      {mode === 'remove' ? (
        <div className="basis-full space-y-2">
          <p className="text-sm text-content">{t('skills.manage.removeAsk', { name })}</p>
          <div className="flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="danger"
              disabled={remove.isPending}
              aria-label={t('skills.manage.removeYesNamed', { name })}
              onClick={() => remove.mutate(skill.id)}
            >
              {t('skills.manage.removeYes')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode('read')}>
              {t('skills.manage.keep')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('skills.manage.editNamed', { name })}
            onClick={() => setMode('edit')}
          >
            {t('skills.manage.edit')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('skills.manage.removeNamed', { name })}
            onClick={() => setMode('remove')}
          >
            {t('skills.manage.remove')}
          </Button>
        </div>
      )}
      {remove.isError ? (
        <div className="basis-full">
          <InlineError>{t('skills.manage.removeFailed')}</InlineError>
        </div>
      ) : null}
    </li>
  );
}

/** What went wrong with a save, in words: the list full, the name taken, or anything else. */
function failedKey(code: string | null) {
  if (code === 'skills_full') return 'skills.form.full' as const;
  if (code === 'skill_exists') return 'skills.form.exists' as const;
  return 'skills.form.failed' as const;
}

/** The submit button's words, while saving or not. */
function submitKey(editing: boolean, saving: boolean) {
  if (editing) return saving ? ('skills.form.saving' as const) : ('skills.form.save' as const);
  return saving ? ('skills.form.adding' as const) : ('skills.form.add' as const);
}

/** Add a skill, or change one: its name and a short description. */
function SkillForm({
  workspaceId,
  skill,
  onDone,
}: {
  workspaceId: string;
  /** The skill to change; a new one when not given. */
  skill?: MatrixSkill;
  onDone: () => void;
}) {
  const { t } = useT();
  const id = useId();
  const [name, setName] = useState(skill?.name ?? '');
  const [description, setDescription] = useState(skill?.description ?? '');
  const save = useSaveSkill(workspaceId, skill?.id);
  const saving = save.isPending;
  const editing = Boolean(skill);
  const blank = name.trim() === '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving || blank) return;
    save.mutate({ name, description }, { onSuccess: onDone });
  };
  const code = save.error instanceof ApiError ? save.error.code : null;
  return (
    <form
      onSubmit={submit}
      aria-label={t(editing ? 'skills.form.editLabel' : 'skills.form.addLabel')}
      className="space-y-3 rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <div>
        <label htmlFor={`${id}-name`} className={LABEL}>
          {t('skills.form.name')}
        </label>
        <input
          id={`${id}-name`}
          required
          maxLength={SKILL_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor={`${id}-description`} className={LABEL}>
          {t('skills.form.description')}
        </label>
        <input
          id={`${id}-description`}
          maxLength={SKILL_DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={FIELD}
        />
      </div>
      {save.isError ? <InlineError>{t(failedKey(code), { max: SKILLS_MAX })}</InlineError> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={saving || blank}>
          {t(submitKey(editing, saving))}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t('skills.form.cancel')}
        </Button>
      </div>
    </form>
  );
}
