import type { IssueStatus } from '@robis/shared';

/** Each status by the name its column heading says, for screens and sentences alike. */
export const STATUS_NAMES: Record<IssueStatus, string> = {
  TODO: 'Todo',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
  CANCELED: 'Canceled',
};
