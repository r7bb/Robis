'use client';

import {
  contracts,
  ISSUE_TYPE_DESCRIPTION_MAX,
  ISSUE_TYPE_ICONS,
  ISSUE_TYPE_NAME_MAX,
  type IssueTypeIcon,
  LABEL_COLOURS,
  type LabelColour,
} from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useTemplates } from '../templates/use-templates.ts';
import { TypeIcon } from './type-icon.tsx';
import { type IssueType, issueTypesKey } from './use-issue-types.ts';

const FIELD =
  'min-w-0 rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * A type's name, icon, colour, what it is for and the issue template a new
 * issue of it starts from; to add one, or change one.
 */
export function TypeForm({
  workspaceId,
  type,
  onDone,
}: {
  workspaceId: string;
  /** The type to change; none to add one. */
  type?: IssueType;
  onDone: () => void;
}) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const templates = useTemplates(workspaceId).data?.templates ?? [];
  const [name, setName] = useState(type?.name ?? '');
  const [icon, setIcon] = useState<IssueTypeIcon>(type?.icon ?? 'check');
  const [colour, setColour] = useState<LabelColour>(type?.colour ?? 'sky');
  const [description, setDescription] = useState(type?.description ?? '');
  const [templateId, setTemplateId] = useState(type?.templateId ?? '');
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        icon,
        colour,
        description,
        templateId: templateId || null,
      };
      return type
        ? call(contracts['issueTypes.update'], { params: { workspaceId, typeId: type.id }, body })
        : call(contracts['issueTypes.create'], {
            params: { workspaceId },
            body: { ...body, locale },
          });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: issueTypesKey(workspaceId) });
      onDone();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !save.isPending) save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          name="type-name"
          autoComplete="off"
          maxLength={ISSUE_TYPE_NAME_MAX}
          placeholder={type ? undefined : t('types.namePlaceholder')}
          aria-label={t('types.name')}
          className={FIELD}
        />
        <span className="flex items-center gap-1.5">
          <TypeIcon type={{ icon, colour }} size={16} />
          <select
            value={icon}
            onChange={(event) => setIcon(event.target.value as IssueTypeIcon)}
            aria-label={t('types.icon')}
            className={`${FIELD} text-muted`}
          >
            {ISSUE_TYPE_ICONS.map((choice) => (
              <option key={choice} value={choice}>
                {t(`types.icon.${choice}`)}
              </option>
            ))}
          </select>
        </span>
        <select
          value={colour}
          onChange={(event) => setColour(event.target.value as LabelColour)}
          aria-label={t('types.colour')}
          className={`${FIELD} text-muted`}
        >
          {LABEL_COLOURS.map((choice) => (
            <option key={choice} value={choice}>
              {t(`labels.colour.${choice}`)}
            </option>
          ))}
        </select>
      </div>
      <input
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        name="type-description"
        autoComplete="off"
        maxLength={ISSUE_TYPE_DESCRIPTION_MAX}
        placeholder={t('types.whatPlaceholder')}
        aria-label={t('types.what')}
        className={`${FIELD} w-full`}
      />
      <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {t('types.template')}
        <select
          value={templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          className={`${FIELD} text-muted`}
        >
          <option value="">{t('types.noTemplate')}</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-faint">{t('types.templateHint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" type="submit" disabled={save.isPending || !name.trim()}>
          {save.isPending ? t('types.saving') : type ? t('types.save') : t('types.add')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('types.cancel')}
        </Button>
        {save.error ? <InlineError>{(save.error as Error).message}</InlineError> : null}
      </div>
    </form>
  );
}
