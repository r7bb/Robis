import { RESOLVE_TARGET_CHOICES, type ResolveTargets } from '@robis/shared';

type Priority = keyof ResolveTargets;

/**
 * The hours a target's select offers: the usual choices, and a target set
 * some other way than this list as itself, in order.
 */
export function targetChoices(current: number | undefined): readonly number[] {
  const usual: readonly number[] = RESOLVE_TARGET_CHOICES;
  if (current === undefined || usual.includes(current)) return usual;
  return [...usual, current].sort((a, b) => a - b);
}

/** Targets with one priority's set to these hours, or taken out with none. */
export function withTarget(
  targets: ResolveTargets,
  priority: Priority,
  hours: number | null,
): ResolveTargets {
  const { [priority]: _dropped, ...rest } = targets;
  return hours === null ? rest : { ...rest, [priority]: hours };
}
