'use client';

import {
  contracts,
  LABEL_COLOURS,
  LABEL_DESCRIPTION_MAX,
  type LabelColour,
  type ResponseOf,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { LabelChip } from '../../components/ui/badges.tsx';
import { Button, ErrorState, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { findLabels, type LabelOrder } from '../../lib/label-filter.ts';
import { labelCascade, labelRules, labelUse, renameRules } from '../../lib/label-title.ts';
import { LabelIssues } from './label-issues.tsx';
import { MergePanel } from './merge-label.tsx';

type Label = ResponseOf<(typeof contracts)['labels.list']>['labels'][number];

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1.5 text-sm outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Every label in the workspace, with what each is for. Those who make labels
 * rename, recolour, describe and delete them here; everyone else reads.
 */
export function LabelsView({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const labels = useQuery({
    // Its own key: only this page asks for the rules naming each label.
    queryKey: ['labels', workspaceId, 'with-rules'],
    queryFn: () =>
      call(contracts['labels.list'], { params: { workspaceId }, query: { with: 'rules' } }),
  });
  const { t, locale } = useT();
  if (labels.error) return <ErrorState message={(labels.error as Error).message} locale={locale} />;
  if (!labels.data) return <p className="text-sm text-muted">{t('labels.loading')}</p>;
  return (
    <div className="space-y-4">
      {canEdit ? <NewLabel workspaceId={workspaceId} /> : null}
      {labels.data.labels.length === 0 ? (
        <p className="text-sm text-muted">
          {t('labels.noneYet')} {canEdit ? t('labels.addHint') : t('labels.membersAdd')}
        </p>
      ) : (
        <LabelList workspaceId={workspaceId} labels={labels.data.labels} canEdit={canEdit} />
      )}
    </div>
  );
}

/** From this many labels, the page offers a box to find one and a choice of order. */
const FIND_FROM = 6;

/** The labels, found and ordered as asked once there are enough to need it. */
function LabelList({
  workspaceId,
  labels,
  canEdit,
}: {
  workspaceId: string;
  labels: readonly Label[];
  canEdit: boolean;
}) {
  const [find, setFind] = useState('');
  const [order, setOrder] = useState<LabelOrder>('name');
  const shown = findLabels(labels, find, order);
  const { t } = useT();
  return (
    <div className="space-y-3">
      {labels.length >= FIND_FROM ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="search"
            value={find}
            onChange={(event) => setFind(event.target.value)}
            placeholder={t('labels.findPlaceholder')}
            aria-label={t('labels.find')}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
          />
          <select
            value={order}
            onChange={(event) => setOrder(event.target.value as LabelOrder)}
            aria-label={t('labels.order')}
            className={`${FIELD} text-muted`}
          >
            <option value="name">{t('labels.byName')}</option>
            <option value="use">{t('labels.mostUsed')}</option>
          </select>
        </div>
      ) : null}
      {shown.length === 0 ? (
        <p className="rounded-xl border border-line/70 bg-raised px-4 py-6 text-center text-sm text-faint shadow-card">
          {t('labels.noMatch')}
        </p>
      ) : (
        <ul className="divide-y divide-line/60 rounded-xl border border-line/70 bg-raised shadow-card">
          {shown.map((label) => (
            <LabelRow
              key={label.id}
              workspaceId={workspaceId}
              label={label}
              others={labels.filter((other) => other.id !== label.id)}
              canEdit={canEdit}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** A new label: a button, then its name, colour and what it is for. */
function NewLabel({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!open) {
    return (
      <Button size="sm" variant="primary" onClick={() => setOpen(true)}>
        {t('labels.new')}
      </Button>
    );
  }
  return (
    <div className="rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <LabelForm workspaceId={workspaceId} onDone={() => setOpen(false)} />
    </div>
  );
}

function LabelRow({
  workspaceId,
  label,
  others,
  canEdit,
}: {
  workspaceId: string;
  label: Label;
  /** The other labels, to merge this one into. */
  others: readonly Label[];
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const [showing, setShowing] = useState(false);
  const { t, locale } = useT();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['labels', workspaceId] });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['labels.delete'], { params: { workspaceId, labelId: label.id } }),
    onSuccess: refresh,
  });

  return (
    <li className="px-4 py-3">
      {editing ? (
        <LabelForm workspaceId={workspaceId} label={label} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <LabelChip name={label.name} colour={label.colour} />
              <LabelUse
                issues={label.issues}
                open={showing}
                onToggle={() => setShowing((was) => !was)}
              />
              <RulesNaming workspaceId={workspaceId} rules={label.rules} />
            </span>
            <p className="mt-1 text-sm text-muted">
              {label.description ?? <span className="text-faint">{t('labels.noDescription')}</span>}
            </p>
          </div>
          {canEdit ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
                {t('labels.editOne')}
              </Button>
              {others.length > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setMerging(true)}>
                  {t('labels.merge')}
                </Button>
              ) : null}
              <DeleteButton
                allowed
                kind="label"
                name={label.name}
                cascade={labelCascade(label.issues, locale, label.rules)}
                onConfirm={() => remove.mutateAsync()}
              />
            </div>
          ) : null}
        </div>
      )}
      {showing && label.issues > 0 ? (
        <LabelIssues workspaceId={workspaceId} labelId={label.id} />
      ) : null}
      {merging ? (
        <MergePanel
          workspaceId={workspaceId}
          label={label}
          others={others}
          onDone={() => setMerging(false)}
        />
      ) : null}
    </li>
  );
}

/**
 * How much a label is used; when it is on something, a button that opens
 * the list of those issues under the row.
 */
function LabelUse({
  issues,
  open,
  onToggle,
}: {
  issues: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { locale } = useT();
  const text = labelUse(issues, locale);
  if (issues === 0) return <span className="text-xs text-faint">{text}</span>;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="rounded text-xs tabular-nums text-faint underline decoration-line underline-offset-2 transition-colors hover:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      {text}
    </button>
  );
}

/**
 * How many automation rules name the label, a link to them; rules name a
 * label by its words, so renaming or merging it changes them too.
 */
function RulesNaming({ workspaceId, rules }: { workspaceId: string; rules: number }) {
  const { locale } = useT();
  const text = labelRules(rules, locale);
  if (!text) return null;
  return (
    <Link
      href={`/workspaces/${workspaceId}/automations`}
      className="rounded text-xs tabular-nums text-faint underline decoration-line underline-offset-2 transition-colors hover:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      {text}
    </Link>
  );
}

function LabelForm({
  workspaceId,
  label,
  onDone,
}: {
  workspaceId: string;
  /** The label to change; none to make a new one. */
  label?: Label;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(label?.name ?? '');
  const [colour, setColour] = useState<LabelColour>(label?.colour ?? 'sky');
  const [description, setDescription] = useState(label?.description ?? '');
  const { t, locale } = useT();
  const follows = label ? renameRules(label.rules, locale) : null;
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), colour, description };
      return label
        ? call(contracts['labels.update'], { params: { workspaceId, labelId: label.id }, body })
        : call(contracts['labels.create'], { params: { workspaceId }, body });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['labels', workspaceId] });
      onDone();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) save.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_auto_1fr]">
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        name="label-name"
        autoComplete="off"
        maxLength={40}
        placeholder={label ? undefined : t('labels.namePlaceholder')}
        aria-label={t('labels.name')}
        className={FIELD}
      />
      <select
        value={colour}
        onChange={(event) => setColour(event.target.value as LabelColour)}
        aria-label={t('labels.colourField')}
        className={`${FIELD} text-muted`}
      >
        {LABEL_COLOURS.map((c) => (
          <option key={c} value={c}>
            {t(`labels.colour.${c}`)}
          </option>
        ))}
      </select>
      <input
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        name="label-description"
        autoComplete="off"
        maxLength={LABEL_DESCRIPTION_MAX}
        placeholder={t('labels.whatPlaceholder')}
        aria-label={t('labels.what')}
        className={FIELD}
      />
      {follows && name.trim() !== label?.name ? (
        <p className="text-xs text-faint sm:col-span-3">{follows}</p>
      ) : null}
      <div className="flex items-center gap-2 sm:col-span-3">
        <Button size="sm" variant="primary" type="submit" disabled={save.isPending || !name.trim()}>
          {save.isPending ? t('labels.saving') : label ? t('labels.save') : t('labels.add')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('labels.cancel')}
        </Button>
        {save.error ? <InlineError>{(save.error as Error).message}</InlineError> : null}
      </div>
    </form>
  );
}
