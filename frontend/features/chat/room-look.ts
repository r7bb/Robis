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
    // Faint on the selection tint is under 4.5:1, so the open room steps up to muted.
    name: tab.muted && !news && !tab.here ? 'text-faint' : name,
    when: news ? 'font-medium text-content' : tab.here ? 'text-muted' : 'text-faint',
    line: news || tab.here ? 'text-muted' : 'text-faint',
  };
}

/**
 * A row's name for a screen reader, in the order the row shows it: the
 * room, when its newest message came, that message (or the draft or
 * topic), then the unread count its badge shows, then the rest of its
 * state. Every word the row shows is in its name, in order (WCAG 2.5.3).
 */
export function railRowName(
  tab: Pick<RoomTab, 'label' | 'name' | 'badge'>,
  when: string,
  line: string,
): string {
  const facts = tab.label.slice(`#${tab.name}`.length).split(', ').filter(Boolean);
  const unread = tab.badge ? facts.pop() : undefined;
  return [`#${tab.name}`, when, line, unread, ...facts]
    .filter((part): part is string => Boolean(part))
    .join(', ');
}
