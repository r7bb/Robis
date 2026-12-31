'use client';

import type { ReactNode } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/** The parts a meeting's dialogs share: a labelled field, the input look, and who to ask. */

/** The usual lengths on offer, in minutes. */
export const DURATIONS = [15, 30, 45, 60, 90, 120] as const;

export const INPUT =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content placeholder:text-faint outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

export function Field({
  id,
  label,
  optional,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        {label}
        {/* A real space, so the field is named "Purpose optional", not "Purposeoptional". */}
        {optional ? (
          <>
            {' '}
            <span className="font-normal text-faint">{t('meeting.optional')}</span>
          </>
        ) : null}
      </label>
      {children}
    </div>
  );
}

/** A copy of `chosen` with `userId` added, or taken out if it was there. */
export function toggled(chosen: ReadonlySet<string>, userId: string): Set<string> {
  const next = new Set(chosen);
  if (next.has(userId)) next.delete(userId);
  else next.add(userId);
  return next;
}

/** The people of the workspace to ask, the asker aside, each a checkbox. Nothing when there is nobody. */
export function AttendeePicker({
  legend,
  members,
  currentUserId,
  chosen,
  onToggle,
}: {
  legend: string;
  members: readonly Member[];
  currentUserId: string | null;
  chosen: ReadonlySet<string>;
  onToggle: (userId: string) => void;
}) {
  const invitable = members.filter((member) => member.userId !== currentUserId);
  if (invitable.length === 0) return null;
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-medium text-muted">{legend}</legend>

      <ul className="max-h-36 space-y-px overflow-y-auto rounded-lg border border-line/70 bg-surface p-1">
        {invitable.map((member) => (
          <li key={member.userId}>
            <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors hover:bg-content/5">
              <input
                type="checkbox"
                checked={chosen.has(member.userId)}
                onChange={() => onToggle(member.userId)}
                className="accent-accent"
              />
              <Avatar name={member.name} seed={member.userId} size="sm" />
              <span className="truncate text-muted">{member.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
