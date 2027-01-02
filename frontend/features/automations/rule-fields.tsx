'use client';

import {
  CONDITION_OPS,
  conditionFieldsFor,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type RuleTrigger,
  SCHEDULE_HOURS,
} from '@robis/shared';
import { type ReactNode, useId } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { actionHint } from './rule-draft.ts';
import {
  type ActionDraft,
  type ActionKind,
  blankAction,
  type ConditionDraft,
  firstValue,
  namesNoLabel,
  type ScheduleDraft,
} from './rule-editor.ts';
import { weekdayName } from './rule-model.ts';
import { FIELD, LABEL } from './rule-styles.ts';
import type { RuleOptions } from './use-rule-options.ts';

/**
 * The rule editor's fields: a condition, an action of any kind with its
 * own fields, and a schedule. Each is a plain row of labelled controls
 * that wraps on a phone.
 */

const FIELD_KEYS: Record<NonNullable<ConditionDraft['field']>, MessageKey> = {
  '': 'ruleForm.noCondition',
  status: 'rule.field.status',
  priority: 'rule.field.priority',
  assignee: 'rule.field.assignee',
  label: 'rule.field.label',
  title: 'rule.field.title',
  payload: 'ruleForm.payloadField',
};

const OP_KEYS: Record<ConditionDraft['op'], MessageKey> = {
  is: 'rule.op.is',
  is_not: 'rule.op.isNot',
  contains: 'rule.op.contains',
};

const KIND_KEYS: Record<ActionKind, MessageKey> = {
  set_priority: 'ruleForm.setPriority',
  set_status: 'ruleForm.setStatus',
  assign: 'ruleForm.assign',
  comment: 'rule.action.comment',
  notify: 'ruleForm.notify',
  webhook: 'ruleForm.webhook',
  post_to_channel: 'ruleForm.post',
  file_issue: 'ruleForm.fileIssue',
  comment_by_key: 'ruleForm.commentByKey',
  move_matching: 'ruleForm.moveMatching',
};

function Labelled({
  label,
  children,
  wide,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: every caller puts its control inside
    <label className={`${LABEL} ${wide ? 'sm:col-span-2' : ''}`}>
      {label}
      {children}
    </label>
  );
}

function StatusSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  return (
    <select className={FIELD} value={value} onChange={(e) => onChange(e.target.value)}>
      {ISSUE_STATUSES.map((status) => (
        <option key={status} value={status}>
          {t(`status.${status}` as MessageKey)}
        </option>
      ))}
    </select>
  );
}

function PrioritySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  return (
    <select className={FIELD} value={value} onChange={(e) => onChange(e.target.value)}>
      {ISSUE_PRIORITIES.map((priority) => (
        <option key={priority} value={priority}>
          {t(`priority.${priority}` as MessageKey)}
        </option>
      ))}
    </select>
  );
}

/** A label's name, with the workspace's labels offered, and a word when none is called that. */
function LabelValue({
  value,
  labels,
  onChange,
}: {
  value: string;
  labels: readonly string[] | null;
  onChange: (value: string) => void;
}) {
  const { t } = useT();
  const id = useId();
  const unknown = namesNoLabel(value, labels);
  return (
    <>
      <input
        className={FIELD}
        list={`${id}-labels`}
        required
        maxLength={200}
        autoComplete="off"
        aria-describedby={unknown ? `${id}-none` : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={`${id}-labels`}>
        {(labels ?? []).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {unknown ? (
        <span id={`${id}-none`} className="mt-1 block">
          {t('ruleForm.noSuchLabel', { name: value.trim() })}
        </span>
      ) : null}
    </>
  );
}

function ConditionValue({
  condition,
  options,
  set,
}: {
  condition: ConditionDraft;
  options: RuleOptions;
  set: (fields: Partial<ConditionDraft>) => void;
}) {
  const { t } = useT();
  const change = (value: string) => set({ value });
  if (condition.field === 'status') {
    return <StatusSelect value={condition.value} onChange={change} />;
  }
  if (condition.field === 'priority') {
    return <PrioritySelect value={condition.value} onChange={change} />;
  }
  if (condition.field === 'label') {
    return <LabelValue value={condition.value} labels={options.labels} onChange={change} />;
  }
  if (condition.field === 'assignee') {
    return (
      <select className={FIELD} value={condition.value} onChange={(e) => change(e.target.value)}>
        <option value="nobody">{t('rule.nobody')}</option>
        {options.members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.name}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      className={FIELD}
      disabled={!condition.field}
      required={condition.field !== ''}
      maxLength={200}
      value={condition.value}
      onChange={(e) => change(e.target.value)}
    />
  );
}

export function ConditionFields({
  trigger,
  condition,
  options,
  onChange,
  label,
  allowNone = true,
}: {
  trigger: RuleTrigger;
  condition: ConditionDraft;
  options: RuleOptions;
  onChange: (next: ConditionDraft) => void;
  label: string;
  /** False where a condition must be given (moving what matches). */
  allowNone?: boolean;
}) {
  const { t } = useT();
  const fields = conditionFieldsFor(trigger === 'schedule' ? 'issue.created' : trigger);
  const set = (fields: Partial<ConditionDraft>) => onChange({ ...condition, ...fields });
  const ops = CONDITION_OPS.filter((op) => condition.field !== 'label' || op !== 'contains');
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Labelled label={label}>
        <select
          className={FIELD}
          value={condition.field}
          onChange={(e) => {
            const field = e.target.value as ConditionDraft['field'];
            set({ field, value: firstValue(field), op: 'is' });
          }}
        >
          {allowNone ? <option value="">{t('ruleForm.noCondition')}</option> : null}
          {fields.map((field) => (
            <option key={field} value={field}>
              {t(FIELD_KEYS[field])}
            </option>
          ))}
        </select>
      </Labelled>
      {condition.field === 'payload' ? (
        <Labelled label={t('ruleForm.path')}>
          <input
            className={`${FIELD} font-mono`}
            placeholder="alert.level"
            required
            maxLength={100}
            spellCheck={false}
            value={condition.path}
            onChange={(e) => set({ path: e.target.value })}
          />
        </Labelled>
      ) : null}
      <Labelled label={t('ruleForm.how')}>
        <select
          className={FIELD}
          disabled={!condition.field}
          value={condition.op}
          onChange={(e) => set({ op: e.target.value as ConditionDraft['op'] })}
        >
          {ops.map((op) => (
            <option key={op} value={op}>
              {t(OP_KEYS[op])}
            </option>
          ))}
        </select>
      </Labelled>
      <Labelled label={t('ruleForm.value')}>
        <ConditionValue condition={condition} options={options} set={set} />
      </Labelled>
    </div>
  );
}

function Choose({
  label,
  value,
  onChange,
  items,
  none,
  required,
}: {
  label: string;
  value: string;
  onChange: (id: string) => void;
  items: { id: string; name: string }[];
  none: string;
  required?: boolean;
}) {
  return (
    <Labelled label={label}>
      <select
        className={FIELD}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{none}</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </Labelled>
  );
}

function PathInput({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <Labelled label={label}>
      <input
        className={`${FIELD} font-mono`}
        placeholder={placeholder}
        required={required}
        maxLength={100}
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Labelled>
  );
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
  max,
  wide,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  max: number;
  wide?: boolean;
  required?: boolean;
}) {
  return (
    <Labelled label={label} wide={wide}>
      <input
        className={FIELD}
        placeholder={placeholder}
        required={required}
        maxLength={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Labelled>
  );
}

/** The fields of one kind of action. */
function ActionDetails({
  trigger,
  action,
  options,
  set,
}: {
  trigger: RuleTrigger;
  action: ActionDraft;
  options: RuleOptions;
  set: (fields: Partial<ActionDraft>) => void;
}) {
  const { t, locale } = useT();
  const text = (v: string) => set({ text: v });
  const fromWebhook = trigger === 'webhook.received';
  switch (action.kind) {
    case 'set_status':
      return (
        <Labelled label={t('ruleForm.to')}>
          <StatusSelect value={action.text} onChange={text} />
        </Labelled>
      );
    case 'set_priority':
      return (
        <Labelled label={t('ruleForm.to')}>
          <PrioritySelect value={action.text} onChange={text} />
        </Labelled>
      );
    case 'assign':
      return (
        <Choose
          label={t('ruleForm.to')}
          value={action.text}
          onChange={text}
          none={t('rule.nobody')}
          items={options.members.map((m) => ({ id: m.userId, name: m.name }))}
        />
      );
    case 'notify':
      return (
        <>
          <Labelled label={t('ruleForm.who')}>
            <select
              className={FIELD}
              value={action.who}
              onChange={(e) => set({ who: e.target.value as ActionDraft['who'] })}
            >
              <option value="assignee">{t('ruleForm.whoAssignee')}</option>
              <option value="reporter">{t('ruleForm.whoReporter')}</option>
            </select>
          </Labelled>
          <TextInput
            label={t('ruleForm.with')}
            value={action.text}
            onChange={text}
            placeholder={actionHint('notify', locale)}
            max={200}
            required
          />
        </>
      );
    case 'comment':
    case 'webhook':
      return (
        <TextInput
          label={t('ruleForm.with')}
          value={action.text}
          onChange={text}
          placeholder={actionHint(action.kind, locale)}
          max={action.kind === 'webhook' ? 500 : 2000}
          wide
          required
        />
      );
    case 'post_to_channel':
      return (
        <>
          <Choose
            label={t('ruleForm.room')}
            value={action.channelId}
            onChange={(channelId) => set({ channelId })}
            none={t('ruleForm.chooseRoom')}
            items={options.rooms}
            required
          />
          <TextInput
            label={t('ruleForm.message')}
            value={action.text}
            onChange={text}
            max={500}
            required
          />
        </>
      );
    case 'file_issue':
      return (
        <>
          <Choose
            label={t('ruleForm.board')}
            value={action.projectId}
            onChange={(projectId) => set({ projectId })}
            none={t('ruleForm.chooseBoard')}
            items={options.boards}
            required
          />
          <Choose
            label={t('ruleForm.template')}
            value={action.templateId}
            onChange={(templateId) => set({ templateId })}
            none={t('ruleForm.noTemplate')}
            items={options.templates}
          />
          <TextInput label={t('ruleForm.title')} value={action.text} onChange={text} max={200} />
          {fromWebhook ? (
            <>
              <PathInput
                label={t('ruleForm.titlePath')}
                value={action.titlePath}
                onChange={(titlePath) => set({ titlePath })}
                placeholder="alert.title"
              />
              <PathInput
                label={t('ruleForm.descriptionPath')}
                value={action.descriptionPath}
                onChange={(descriptionPath) => set({ descriptionPath })}
                placeholder="alert.details"
              />
            </>
          ) : null}
        </>
      );
    case 'comment_by_key':
      return (
        <>
          <PathInput
            label={t('ruleForm.keyPath')}
            value={action.keyPath}
            onChange={(keyPath) => set({ keyPath })}
            placeholder="issue.key"
            required
          />
          <PathInput
            label={t('ruleForm.bodyPath')}
            value={action.bodyPath}
            onChange={(bodyPath) => set({ bodyPath })}
            placeholder="message"
          />
          <TextInput label={t('ruleForm.words')} value={action.text} onChange={text} max={2000} />
        </>
      );
    case 'move_matching':
      return (
        <>
          <Choose
            label={t('ruleForm.board')}
            value={action.projectId}
            onChange={(projectId) => set({ projectId })}
            none={t('ruleForm.chooseBoard')}
            items={options.boards}
            required
          />
          <Labelled label={t('ruleForm.moveTo')}>
            <StatusSelect
              value={action.status}
              onChange={(status) => set({ status: status as ActionDraft['status'] })}
            />
          </Labelled>
        </>
      );
  }
}

export function ActionFields({
  trigger,
  kinds,
  action,
  options,
  label,
  onChange,
  extra,
}: {
  trigger: RuleTrigger;
  kinds: readonly ActionKind[];
  action: ActionDraft;
  options: RuleOptions;
  label: string;
  onChange: (next: ActionDraft) => void;
  /** Beside the kind, for an action that can be taken away. */
  extra?: ReactNode;
}) {
  const { t } = useT();
  const set = (fields: Partial<ActionDraft>) => onChange({ ...action, ...fields });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Labelled label={label}>
          <select
            className={FIELD}
            value={action.kind}
            onChange={(e) => onChange(blankAction(e.target.value as ActionKind))}
          >
            {kinds.map((kind) => (
              <option key={kind} value={kind}>
                {t(KIND_KEYS[kind])}
              </option>
            ))}
          </select>
        </Labelled>
        <ActionDetails trigger={trigger} action={action} options={options} set={set} />
      </div>
      {action.kind === 'move_matching' ? (
        <ConditionFields
          trigger="issue.created"
          condition={action.match}
          options={options}
          label={t('ruleForm.whereIts')}
          allowNone={false}
          onChange={(match) => set({ match })}
        />
      ) : null}
      {extra ? <div className="flex justify-end">{extra}</div> : null}
    </div>
  );
}

const EVERY_KEYS: Record<ScheduleDraft['every'], MessageKey> = {
  day: 'ruleForm.every.day',
  weekday: 'ruleForm.every.weekday',
  week: 'ruleForm.every.week',
  hours: 'ruleForm.every.hours',
};

let zonesKnown: string[] | null = null;

/** Every IANA zone the browser knows, for the zone field's suggestions; read once. */
function knownZones(): string[] {
  if (zonesKnown) return zonesKnown;
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    zonesKnown = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zonesKnown = [];
  }
  return zonesKnown;
}

export function ScheduleFields({
  id,
  schedule,
  onChange,
}: {
  id: string;
  schedule: ScheduleDraft;
  onChange: (next: ScheduleDraft) => void;
}) {
  const { t, plural, locale } = useT();
  const set = (fields: Partial<ScheduleDraft>) => onChange({ ...schedule, ...fields });
  const zones = `${id}-zones`;
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-4">
        <Labelled label={t('ruleForm.every')}>
          <select
            className={FIELD}
            value={schedule.every}
            onChange={(e) => set({ every: e.target.value as ScheduleDraft['every'] })}
          >
            {(Object.keys(EVERY_KEYS) as ScheduleDraft['every'][]).map((every) => (
              <option key={every} value={every}>
                {t(EVERY_KEYS[every])}
              </option>
            ))}
          </select>
        </Labelled>
        {schedule.every === 'hours' ? (
          <Labelled label={t('ruleForm.howOften')}>
            <select
              className={FIELD}
              value={schedule.hours}
              onChange={(e) => set({ hours: Number(e.target.value) })}
            >
              {SCHEDULE_HOURS.map((hours) => (
                <option key={hours} value={hours}>
                  {plural('rule.schedule.hours', hours)}
                </option>
              ))}
            </select>
          </Labelled>
        ) : (
          <>
            {schedule.every === 'week' ? (
              <Labelled label={t('ruleForm.on')}>
                <select
                  className={FIELD}
                  value={schedule.weekday}
                  onChange={(e) => set({ weekday: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                    <option key={day} value={day}>
                      {weekdayName(day, locale)}
                    </option>
                  ))}
                </select>
              </Labelled>
            ) : null}
            <Labelled label={t('ruleForm.at')}>
              <input
                type="time"
                className={FIELD}
                required
                value={schedule.time}
                onChange={(e) => set({ time: e.target.value.slice(0, 5) })}
              />
            </Labelled>
          </>
        )}
        <Labelled label={t('ruleForm.timeZone')}>
          <input
            className={FIELD}
            list={zones}
            required
            maxLength={64}
            spellCheck={false}
            value={schedule.timeZone}
            onChange={(e) => set({ timeZone: e.target.value })}
          />
          <datalist id={zones}>
            {knownZones().map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
        </Labelled>
      </div>
      {schedule.every === 'hours' ? (
        <p className="text-xs text-faint">{t('ruleForm.hoursNote')}</p>
      ) : null}
    </div>
  );
}
