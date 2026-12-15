/** A label as it reads in full: its name, and what it is for when that is written. */
export function labelTitle(name: string, description?: string | null): string {
  return description ? `${name}: ${description}` : name;
}

/** How much a label is used, beside it on the Labels page. */
export function labelUse(issues: number): string {
  if (issues === 0) return 'Not on any issue';
  return `On ${issues} ${issues === 1 ? 'issue' : 'issues'}`;
}

/** What deleting a label takes with it, said before it goes. */
export function labelCascade(issues: number): string {
  if (issues === 0) return 'No issue has it, so nothing else changes.';
  if (issues === 1) return 'It comes off the one issue that has it.';
  return `It comes off the ${issues} issues that have it.`;
}

/** What merging one label into another does, said before it is done. */
export function mergeSentence(from: string, into: string, issues: number): string {
  if (issues === 0) return `No issue has ${from}, so it is simply deleted.`;
  if (issues === 1)
    return `The one issue with ${from} gets ${into} instead, and ${from} is deleted.`;
  return `The ${issues} issues with ${from} get ${into} instead, and ${from} is deleted.`;
}

/** Under a label's list of issues when it stops short: how many it leaves out. */
export function moreIssues(total: number, shown: number): string | null {
  const left = total - shown;
  if (left <= 0) return null;
  return `and ${left} more ${left === 1 ? 'issue' : 'issues'}`;
}
