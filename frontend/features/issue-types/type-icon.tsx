'use client';

import {
  BookOpenIcon,
  BugIcon,
  CheckSquareIcon,
  FlaskIcon,
  type Icon,
  LifebuoyIcon,
  LightningIcon,
  PaintBrushIcon,
  QuestionIcon,
  RocketIcon,
  ShieldCheckIcon,
  SparkleIcon,
  WrenchIcon,
} from '@phosphor-icons/react';
import type { IssueTypeIcon } from '@robis/shared';
import { useIssueTypes } from './use-issue-types.ts';

/** Each icon a type may show, drawn from the set the app already uses. */
const TYPE_ICONS: Readonly<Record<IssueTypeIcon, Icon>> = {
  check: CheckSquareIcon,
  bug: BugIcon,
  sparkle: SparkleIcon,
  lightning: LightningIcon,
  book: BookOpenIcon,
  wrench: WrenchIcon,
  flask: FlaskIcon,
  question: QuestionIcon,
  shield: ShieldCheckIcon,
  paintbrush: PaintBrushIcon,
  lifebuoy: LifebuoyIcon,
  rocket: RocketIcon,
};

/** The label palette as an icon's ink, which the light scheme darkens like the chips'. */
const INK: Readonly<Record<string, string>> = {
  // The neutral swatch is the theme's own muted ink.
  slate: 'text-muted',
  sky: 'text-sky-300',
  emerald: 'text-emerald-300',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
  violet: 'text-violet-300',
};

/**
 * A type's icon in its colour. Decorative unless given a label: the type's
 * name is written beside it, or is the label.
 */
export function TypeIcon({
  type,
  size = 14,
  label,
  className = '',
}: {
  type: { icon: IssueTypeIcon; colour: string };
  size?: number;
  /** Said for the icon alone, where no name stands beside it (a card, a row). */
  label?: string;
  className?: string;
}) {
  const Drawn = TYPE_ICONS[type.icon] ?? CheckSquareIcon;
  return (
    <Drawn
      size={size}
      weight="bold"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      className={`shrink-0 ${INK[type.colour] ?? INK.slate} ${className}`}
    />
  );
}

/**
 * An issue's type as its icon alone, labelled with the type's name, for a
 * row or a card; nothing for an issue with no type.
 */
export function TypeMark({
  workspaceId,
  typeId,
  size = 12,
}: {
  workspaceId: string;
  typeId: string | null | undefined;
  size?: number;
}) {
  const type = useIssueTypes(workspaceId).byId.get(typeId ?? '');
  return type ? <TypeIcon type={type} size={size} label={type.name} /> : null;
}
