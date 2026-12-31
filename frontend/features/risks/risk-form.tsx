'use client';

import {
  RISK_STATUSES,
  RISK_TEXT_MAX,
  RISK_TITLE_MAX,
  type RiskStatus,
  riskBand,
  riskScore,
} from '@robis/shared';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { usePeople } from '../../lib/use-people.ts';
import { Field, INPUT } from '../meetings/meeting-form-parts.tsx';
import { type Risk, useSaveRisk } from './use-risks.ts';

const RATINGS = [1, 2, 3, 4, 5] as const;
type Rating = (typeof RATINGS)[number];

type Values = {
  title: string;
  description: string;
  likelihood: Rating;
  impact: Rating;
  ownerId: string;
  mitigation: string;
  status: RiskStatus;
  reviewOn: string;
};

const asRating = (n: number): Rating => (RATINGS.find((r) => r === n) ?? 3) as Rating;

/** What the form starts from: the risk as it is, or a new one rated in the middle. */
function startingValues(risk: Risk | null): Values {
  return {
    title: risk?.title ?? '',
    description: risk?.description ?? '',
    likelihood: asRating(risk?.likelihood ?? 3),
    impact: asRating(risk?.impact ?? 3),
    ownerId: risk?.ownerId ?? '',
    mitigation: risk?.mitigation ?? '',
    status: risk?.status ?? 'open',
    reviewOn: risk?.reviewOn ?? '',
  };
}

/** The body the API takes: blanks as none. */
function bodyOf(values: Values) {
  return {
    title: values.title,
    description: values.description || null,
    likelihood: values.likelihood,
    impact: values.impact,
    ownerId: values.ownerId || null,
    mitigation: values.mitigation || null,
    status: values.status,
    reviewOn: values.reviewOn || null,
  };
}

/** The submit button's words, at rest and while it saves. */
const SUBMIT_WORDS = {
  create: ['risks.create', 'risks.creating'],
  save: ['risks.save', 'risks.saving'],
} as const;

function failure(error: unknown, fallback: string): string | null {
  if (!error) return null;
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * A risk's fields, to add one or to change one: its title, what could
 * happen, its likelihood and impact with the score they make, its owner
 * (a person in the workspace), what is being done, its status and a day
 * to review it.
 */
export function RiskForm({
  workspaceId,
  risk,
  onDone,
  onCancel,
}: {
  workspaceId: string;
  risk: Risk | null;
  onDone: (saved: Risk) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const [values, setValues] = useState<Values>(() => startingValues(risk));
  const [tried, setTried] = useState(false);
  const save = useSaveRisk(workspaceId);
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));
  const blankTitle = values.title.trim() === '';

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (save.isPending || blankTitle) return;
    const body = bodyOf(values);
    save.mutate(risk ? { riskId: risk.id, body } : { riskId: null, body }, {
      onSuccess: (answer) => onDone(answer.risk),
    });
  }

  const error = failure(save.error, t('risks.failed'));
  const busy = save.isPending;
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <TextField
        label={t('risks.field.title')}
        value={values.title}
        max={RISK_TITLE_MAX}
        onChange={(title) => set({ title })}
      />
      {tried && blankTitle ? <InlineError>{t('risks.titleNeeded')}</InlineError> : null}
      <TextField
        label={t('risks.field.description')}
        value={values.description}
        max={RISK_TEXT_MAX}
        long
        optional
        onChange={(description) => set({ description })}
      />
      <Ratings values={values} onChange={set} />
      <OwnerField workspaceId={workspaceId} value={values.ownerId} onChange={set} />
      <TextField
        label={t('risks.field.mitigation')}
        value={values.mitigation}
        max={RISK_TEXT_MAX}
        long
        optional
        onChange={(mitigation) => set({ mitigation })}
      />
      <StatusAndReview values={values} onChange={set} />
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex justify-end gap-2 border-t border-line/60 pt-3">
        <Button variant="ghost" onClick={onCancel}>
          {t('risks.cancel')}
        </Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {t(SUBMIT_WORDS[risk ? 'save' : 'create'][busy ? 1 : 0])}
        </Button>
      </div>
    </form>
  );
}

function TextField({
  label,
  value,
  max,
  long = false,
  optional = false,
  onChange,
}: {
  label: string;
  value: string;
  max: number;
  long?: boolean;
  optional?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} optional={optional}>
      {long ? (
        <textarea
          id={id}
          value={value}
          maxLength={max}
          rows={3}
          onChange={(event) => onChange(event.target.value)}
          className={`${INPUT} resize-y`}
        />
      ) : (
        <input
          id={id}
          value={value}
          maxLength={max}
          onChange={(event) => onChange(event.target.value)}
          className={INPUT}
        />
      )}
    </Field>
  );
}

/** Likelihood and impact, each 1 to 5 with its word, and the score they make. */
function Ratings({
  values,
  onChange,
}: {
  values: Values;
  onChange: (change: Partial<Values>) => void;
}) {
  const { t } = useT();
  const likelihoodId = useId();
  const impactId = useId();
  const score = riskScore(values);
  return (
    <div className="space-y-1.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={likelihoodId} label={t('risks.field.likelihood')}>
          <select
            id={likelihoodId}
            value={values.likelihood}
            onChange={(event) => onChange({ likelihood: asRating(Number(event.target.value)) })}
            className={INPUT}
          >
            {RATINGS.map((n) => (
              <option key={n} value={n}>
                {t(`risks.likelihood.${n}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={impactId} label={t('risks.field.impact')}>
          <select
            id={impactId}
            value={values.impact}
            onChange={(event) => onChange({ impact: asRating(Number(event.target.value)) })}
            className={INPUT}
          >
            {RATINGS.map((n) => (
              <option key={n} value={n}>
                {t(`risks.impact.${n}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p aria-live="polite" className="text-xs tabular-nums text-muted">
        {t('risks.scorePreview', { score, band: t(`risks.band.${riskBand(score)}`) })}
      </p>
    </div>
  );
}

/** Who owns it: a person in the workspace (never an agent), or nobody. */
function OwnerField({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string;
  value: string;
  onChange: (change: Partial<Values>) => void;
}) {
  const { t } = useT();
  const id = useId();
  const { list: members } = usePeople(workspaceId);
  return (
    <Field id={id} label={t('risks.field.owner')} optional>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange({ ownerId: event.target.value })}
        className={INPUT}
      >
        <option value="">{t('risks.noOwner')}</option>
        {members
          .filter((member) => member.kind === 'human')
          .map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
      </select>
    </Field>
  );
}

function StatusAndReview({
  values,
  onChange,
}: {
  values: Values;
  onChange: (change: Partial<Values>) => void;
}) {
  const { t } = useT();
  const statusId = useId();
  const reviewId = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field id={statusId} label={t('risks.field.status')}>
        <select
          id={statusId}
          value={values.status}
          onChange={(event) => onChange({ status: event.target.value as RiskStatus })}
          className={INPUT}
        >
          {RISK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`risks.status.${status}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={reviewId} label={t('risks.field.reviewOn')} optional>
        <input
          id={reviewId}
          type="date"
          value={values.reviewOn}
          onChange={(event) => onChange({ reviewOn: event.target.value })}
          className={INPUT}
        />
      </Field>
    </div>
  );
}
