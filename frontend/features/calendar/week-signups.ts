import type { contracts, ResponseOf } from '@robis/shared';

export type WeekSignupSheet = ResponseOf<
  (typeof contracts)['calendar.week']
>['signupSheets'][number];

/** The week's sign-up sheets held on one day, YYYY-MM-DD; none before the week is read. */
export function sheetsOn(
  sheets: readonly WeekSignupSheet[] | undefined,
  day: string,
): WeekSignupSheet[] {
  return (sheets ?? []).filter((sheet) => sheet.heldOn === day);
}

/** Where a sheet is on the sign-ups page. */
export function signupSheetHref(workspaceId: string, sheetId: string): string {
  return `/workspaces/${workspaceId}/seats/signups#sheet-${sheetId}`;
}
