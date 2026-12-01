import { type contracts, durationText, type ResponseOf } from '@robis/shared';

type BoardWeek = ResponseOf<(typeof contracts)['boards.week']>['boards'][number];

/** "1 issue" or "3 issues". */
export const issuesWord = (count: number) => (count === 1 ? '1 issue' : `${count} issues`);

/** The week of one board in a line: "4 shipped · 1 slipped · 2 blocked · 6 filed · 12h logged". */
export function weekLine(board: BoardWeek): string {
  const parts = [
    `${board.shipped.count} shipped`,
    ...(board.slipped.count ? [`${board.slipped.count} slipped`] : []),
    ...(board.blocked.count ? [`${board.blocked.count} blocked`] : []),
    `${board.filed} filed`,
    ...(board.loggedMinutes ? [`${durationText(board.loggedMinutes)} logged`] : []),
  ];
  return parts.join(' · ');
}
