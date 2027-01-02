import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

/** A label as it reads in full: its name, and what it is for when that is written. */
export function labelTitle(name: string, description?: string | null): string {
  return description ? `${name}: ${description}` : name;
}

/** How much a label is used, beside it on the Labels page. */
export function labelUse(issues: number, locale: Locale = 'en'): string {
  if (issues === 0) return translate(locale, 'labels.unused');
  return translatePlural(locale, 'labels.use', issues);
}

/** How many automation rules name a label, beside it on the Labels page; null for none. */
export function labelRules(rules: number, locale: Locale = 'en'): string | null {
  return rules > 0 ? translatePlural(locale, 'labels.rules', rules) : null;
}

/** Said while a label named in rules is renamed: the rules follow. */
export function renameRules(rules: number, locale: Locale = 'en'): string | null {
  return rules > 0 ? translatePlural(locale, 'labels.renameRules', rules) : null;
}

/** What deleting a label takes with it, said before it goes, rules naming it too. */
export function labelCascade(issues: number, locale: Locale = 'en', rules = 0): string {
  const onIssues =
    issues === 0
      ? translate(locale, 'labels.cascadeNone')
      : translatePlural(locale, 'labels.cascade', issues);
  if (rules === 0) return onIssues;
  return `${onIssues} ${translatePlural(locale, 'labels.cascadeRules', rules)}`;
}

/** What merging one label into another does, said before it is done. */
export function mergeSentence(
  from: string,
  into: string,
  issues: number,
  locale: Locale = 'en',
  rules = 0,
): string {
  const onIssues =
    issues === 0
      ? translate(locale, 'labels.mergeNone', { from })
      : translatePlural(locale, 'labels.mergeSentence', issues, { from, into });
  if (rules === 0) return onIssues;
  return `${onIssues} ${translatePlural(locale, 'labels.mergeRules', rules, { from, into })}`;
}

/** Under a label's list of issues when it stops short: how many it leaves out. */
export function moreIssues(total: number, shown: number, locale: Locale = 'en'): string | null {
  const left = total - shown;
  if (left <= 0) return null;
  return translatePlural(locale, 'labels.more', left);
}
