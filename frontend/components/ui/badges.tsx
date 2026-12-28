import type { IssuePriority, IssueStatus, ProjectHealthState } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { labelTitle } from '../../lib/label-title.ts';
import { priorityLabel as priorityIn } from '../../lib/priority-names.ts';
import { statusLabel as statusIn } from '../../lib/status-names.ts';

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

/** Ascending urgency, so the eye can sort a column without reading it. */
const PRIORITY_STYLES: Record<IssuePriority, string | null> = {
  // Rendered as nothing: "nobody has triaged this" is the absence of a
  // priority, and giving it a badge would make the common case the loudest.
  NONE: null,
  // Plain words, no pill: only the two that ask for attention take a colour,
  // so a red chip on a card means overdue and nothing else.
  LOW: 'text-faint',
  MEDIUM: 'text-faint',
  HIGH: 'text-amber-300',
  URGENT: 'text-rose-300',
};

const STATUS_STYLES: Record<IssueStatus, { dot: string; text: string }> = {
  TODO: { dot: 'bg-slate-400', text: 'text-slate-300' },
  IN_PROGRESS: { dot: 'bg-sky-400', text: 'text-sky-300' },
  IN_REVIEW: { dot: 'bg-violet-400', text: 'text-violet-300' },
  DONE: { dot: 'bg-emerald-400', text: 'text-emerald-300' },
  CANCELED: { dot: 'bg-slate-600', text: 'text-faint' },
};

/** A status's name, as its column heading says it, in the chosen language. */
export const statusLabel = (status: IssueStatus, locale: Locale = 'en') => statusIn(status, locale);

/** A status's dot colour, for a list that names it beside the dot. */
export const statusDot = (status: IssueStatus) => STATUS_STYLES[status].dot;

/** A priority's name in the chosen language; the untriaged one, which has no badge, is "None". */
export const priorityLabel = (priority: IssuePriority, locale: Locale = 'en') =>
  priorityIn(priority, locale);

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  const style = PRIORITY_STYLES[priority];
  const { locale } = useT();
  if (!style) return null;

  return (
    <span className={`whitespace-nowrap text-[0.6875rem] font-medium ${style}`}>
      {priorityIn(priority, locale)}
    </span>
  );
}

export function StatusBadge({
  status,
  own,
}: {
  status: IssueStatus;
  /** One of its board's own statuses inside `status`: its name and colour. */
  own?: { name: string; colour: string } | null;
}) {
  const style = STATUS_STYLES[status];
  const { locale } = useT();

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <span
        className={`h-1.5 w-1.5 rounded-full ${own ? paletteDot(own.colour) : style.dot}`}
        aria-hidden="true"
      />
      <span className={own ? 'text-content' : style.text}>
        {own?.name ?? statusIn(status, locale)}
      </span>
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

/** The same palette as a dot, beside a label's name on a card. */
const LABEL_DOTS: Record<string, string> = {
  slate: 'bg-slate-400',
  sky: 'bg-sky-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  violet: 'bg-violet-400',
};

/** A palette colour as a dot's class: a board's own status beside its name. */
export const paletteDot = (colour: string) => LABEL_DOTS[colour] ?? LABEL_DOTS.slate;

/** A label on a card: its colour as a dot and its name, small, so the colour is never alone. */
export function LabelTag({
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
      title={labelTitle(name, description)}
      className="inline-flex min-w-0 items-center gap-1 text-[0.6875rem] text-muted"
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${LABEL_DOTS[colour] ?? LABEL_DOTS.slate}`}
      />
      <span className="max-w-[7rem] truncate">{name}</span>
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
      className={`inline-flex max-w-[12rem] items-center truncate rounded-full border px-2 py-0.5 text-[0.625rem] font-medium ${LABEL_STYLES[colour] ?? LABEL_STYLES.slate}`}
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
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium ${style.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
