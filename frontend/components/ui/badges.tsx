import type { IssuePriority, IssueStatus, ProjectHealthState } from '@robis/shared';
import { labelTitle } from '../../lib/label-title.ts';
import { STATUS_NAMES } from '../../lib/status-names.ts';

/**
 * Colour that carries information.
 *
 * The board used to paint every priority the same amber, so `LOW` and
 * `URGENT` were visually identical and the colour meant nothing except
 * "this row has a priority". Worse, it was the same amber as the "Unsynced"
 * badge, which does mean something, so the one signal on the card competed
 * with four non-signals.
 *
 * These hues are literal rather than themed, for the reason the danger
 * colour already is: red means the same thing in every workspace, and a red
 * that shifts with the theme is a red nobody learns to read.
 */

type Style = { label: string; className: string };

/** Ascending urgency, so the eye can sort a column without reading it. */
const PRIORITY_STYLES: Record<IssuePriority, Style | null> = {
  // Rendered as nothing: "nobody has triaged this" is the absence of a
  // priority, and giving it a badge would make the common case the loudest.
  NONE: null,
  LOW: { label: 'Low', className: 'border-slate-400/30 bg-slate-400/10 text-slate-300' },
  MEDIUM: { label: 'Medium', className: 'border-sky-400/30 bg-sky-400/10 text-sky-300' },
  HIGH: { label: 'High', className: 'border-amber-400/35 bg-amber-400/10 text-amber-300' },
  URGENT: { label: 'Urgent', className: 'border-rose-400/40 bg-rose-400/15 text-rose-300' },
};

const STATUS_STYLES: Record<IssueStatus, { dot: string; text: string }> = {
  TODO: { dot: 'bg-slate-400', text: 'text-slate-300' },
  IN_PROGRESS: { dot: 'bg-sky-400', text: 'text-sky-300' },
  IN_REVIEW: { dot: 'bg-violet-400', text: 'text-violet-300' },
  DONE: { dot: 'bg-emerald-400', text: 'text-emerald-300' },
  CANCELED: { dot: 'bg-slate-600', text: 'text-faint' },
};

/** A status's name, as its column heading says it. */
export const statusLabel = (status: IssueStatus) => STATUS_NAMES[status];

/** A status's dot colour, for a list that names it beside the dot. */
export const statusDot = (status: IssueStatus) => STATUS_STYLES[status].dot;

/** A priority's name; the untriaged one, which has no badge, is "None". */
export const priorityLabel = (priority: IssuePriority) =>
  PRIORITY_STYLES[priority]?.label ?? 'None';

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  const style = PRIORITY_STYLES[priority];
  if (!style) return null;

  return (
    <span
      className={`whitespace-nowrap rounded-full border px-1.5 py-px text-[11px] font-medium ${style.className}`}
    >
      {style.label}
    </span>
  );
}

/** The heading of a board column: a coloured dot, a name, and a count. */
export function StatusHeading({
  status,
  count,
  limit,
}: {
  status: IssueStatus;
  count: number;
  /** Its work-in-progress limit, if it has one: shown as count / limit, amber once past it. */
  limit?: { most: number; over: boolean };
}) {
  const style = STATUS_STYLES[status];

  return (
    <h2
      title={STATUS_NAMES[status]}
      className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm font-semibold"
    >
      {/* Decorative: the column name beside it already says which status
          this is, so a screen reader would only hear it twice. */}
      <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      <span className={`truncate ${style.text}`}>{STATUS_NAMES[status]}</span>
      <span
        className={`shrink-0 text-xs font-normal tabular-nums ${
          limit?.over ? 'rounded bg-amber-400/15 px-1 font-medium text-amber-200' : 'text-faint'
        }`}
      >
        {count}
        {limit ? ` / ${limit.most}` : null}
        {limit?.over ? <span className="sr-only">, over its limit of {limit.most}</span> : null}
      </span>
    </h2>
  );
}

export function StatusBadge({ status }: { status: IssueStatus }) {
  const style = STATUS_STYLES[status];

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span className={style.text}>{STATUS_NAMES[status]}</span>
    </span>
  );
}

/** The fixed label palette (C1), as literal hues like the priority colours. */
const LABEL_STYLES: Record<string, string> = {
  slate: 'border-slate-400/30 bg-slate-400/10 text-slate-300',
  sky: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  emerald: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  amber: 'border-amber-400/35 bg-amber-400/10 text-amber-300',
  rose: 'border-rose-400/40 bg-rose-400/15 text-rose-300',
  violet: 'border-violet-400/35 bg-violet-400/10 text-violet-300',
};

/** The same palette as a dot, for a card that only hints at its labels. */
const LABEL_DOTS: Record<string, string> = {
  slate: 'bg-slate-400',
  sky: 'bg-sky-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  violet: 'bg-violet-400',
};

export function LabelDot({
  name,
  colour,
  description,
}: {
  name: string;
  colour: string;
  description?: string | null;
}) {
  const title = labelTitle(name, description);
  return (
    <span title={title} className="inline-flex">
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${LABEL_DOTS[colour] ?? LABEL_DOTS.slate}`}
      />
      <span className="sr-only">{name}</span>
    </span>
  );
}

export function LabelChip({
  name,
  colour,
  description,
}: {
  name: string;
  colour: string;
  description?: string | null;
}) {
  return (
    <span
      title={description ? labelTitle(name, description) : undefined}
      className={`inline-flex max-w-[12rem] items-center truncate rounded-full border px-2 py-0.5 text-[10px] font-medium ${LABEL_STYLES[colour] ?? LABEL_STYLES.slate}`}
    >
      {name}
    </span>
  );
}

/**
 * A project's health on the Feed (Phase 2c), on the same scale as the
 * statuses: rose needs a look, sky is moving, slate is quiet, emerald is
 * done. The label always says it, so the colour is never the only sign.
 */
const HEALTH_STYLES: Record<ProjectHealthState, { dot: string; className: string }> = {
  needs_a_look: {
    dot: 'bg-rose-400',
    className: 'border-rose-400/40 bg-rose-400/15 text-rose-300',
  },
  on_track: { dot: 'bg-sky-400', className: 'border-sky-400/30 bg-sky-400/10 text-sky-300' },
  quiet: { dot: 'bg-slate-400', className: 'border-slate-400/30 bg-slate-400/10 text-slate-300' },
  finished: {
    dot: 'bg-emerald-400',
    className: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  },
};

/** The bar's fill for a state, from the same scale. */
export const healthFill = (state: ProjectHealthState) => HEALTH_STYLES[state].dot;

export function HealthBadge({ state, label }: { state: ProjectHealthState; label: string }) {
  const style = HEALTH_STYLES[state];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
