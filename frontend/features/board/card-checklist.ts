import { checklistProgress } from '@robis/shared';

type Progress = { done: number; total: number };

/**
 * A card's checklist count. The board list sends the count, not the words;
 * a card changed here carries its new description, which then counts first.
 */
export function cardChecklist(issue: {
  description?: string | null;
  checklist?: Progress | null;
}): Progress | null {
  if (issue.description !== undefined) return checklistProgress(issue.description);
  return issue.checklist ?? null;
}
