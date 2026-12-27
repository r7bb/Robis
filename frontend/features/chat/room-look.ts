import type { RoomTab } from './room-tabs.ts';

/**
 * How a room looks in the tabs and in the list of rooms, pure so the rule
 * is tested without a browser. The open room gets the strongest look: a
 * fill in the selection tint (`accent/15`, as every selection in the app)
 * with its name in `content`. A room with news gets only a bold name and
 * its count badge, never a fill or the accent on its name, so it never
 * reads as the one that is open. Muted rooms step down to `faint`.
 */

/** A tab's classes: the open room filled, news bold, quiet rooms muted. */
export function tabInk(tab: Pick<RoomTab, 'here' | 'waiting' | 'muted'>): string {
  if (tab.here) return 'bg-accent/15 font-semibold text-content';
  if (tab.waiting > 0) return 'font-semibold text-content hover:bg-content/5';
  if (tab.muted) return 'text-faint hover:bg-content/5 hover:text-muted';
  return 'text-muted hover:bg-content/5 hover:text-content';
}

/** A row's classes in the list of rooms, by the same rule as the tabs. */
export function railLook(tab: Pick<RoomTab, 'here' | 'waiting' | 'muted'>) {
  const news = tab.waiting > 0;
  const name = news || tab.here ? 'font-semibold text-content' : 'text-content';
  return {
    row: tab.here ? 'bg-accent/15' : 'hover:bg-content/[0.04]',
    mark: tab.here ? 'bg-accent/20 text-content' : 'bg-content/[0.06] text-faint',
    name: tab.muted && !news ? 'text-faint' : name,
    when: news ? 'font-medium text-content' : 'text-faint',
    line: news ? 'text-muted' : 'text-faint',
  };
}
