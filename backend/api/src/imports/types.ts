import { issueTypes, type Tx } from '@robis/database';
import {
  ISSUE_TYPE_ICONS,
  ISSUE_TYPE_NAME_MAX,
  type IssueTypeIcon,
  LABEL_COLOURS,
  roomForTypes,
  typeNamed,
} from '@robis/shared';
import { asc, eq, max } from 'drizzle-orm';
import { startTypes } from '../issues/types.ts';
import type { ImportedIssue } from './model.ts';

/**
 * The workspace's issue types imported issues are given, by the name they
 * came with (a Jira issue type, a Linear Bug or Feature label, a Robis
 * export's type): matched whatever the case, a starting type also by its
 * name in another language; made where the workspace has none of that
 * name, while fewer than the most in use. A workspace with no types yet
 * gets the starting three first, as when someone makes one. A name it
 * cannot make leaves those issues with no type.
 */

/** An imported type's name, as it is kept and looked up. */
export const importedTypeName = (name: string) => name.trim().slice(0, ISSUE_TYPE_NAME_MAX).trim();

/** The icon a made type shows: a bug for a bug, otherwise the next of the set in turn. */
function iconFor(name: string, made: number): IssueTypeIcon {
  if (/bug|defect|error/i.test(name)) return 'bug';
  if (/feature|story/i.test(name)) return 'sparkle';
  if (/task|chore/i.test(name)) return 'check';
  return ISSUE_TYPE_ICONS[(made + 3) % ISSUE_TYPE_ICONS.length]!;
}

/** Type ids by the imported name, lower case. */
export async function importTypeIds(
  tx: Tx,
  workspaceId: string,
  wanted: readonly ImportedIssue[],
): Promise<Map<string, string>> {
  const asked = new Map<string, string>();
  for (const issue of wanted) {
    const name = importedTypeName(issue.type ?? '');
    if (name && !asked.has(name.toLowerCase())) asked.set(name.toLowerCase(), name);
  }
  if (asked.size === 0) return new Map();
  // Takes the types' lock, so the counts below hold for the rest of the import.
  await startTypes(tx, workspaceId);
  const have = await tx
    .select({ id: issueTypes.id, name: issueTypes.name, archived: issueTypes.archived })
    .from(issueTypes)
    .where(eq(issueTypes.workspaceId, workspaceId))
    .orderBy(asc(issueTypes.position));
  const ids = new Map<string, string>();
  const missing: string[] = [];
  for (const [lower, name] of asked) {
    const found = typeNamed(have, name);
    if (found) ids.set(lower, found.id);
    else missing.push(name);
  }
  let room = roomForTypes(have.filter((type) => !type.archived).length, have.length);
  let made = 0;
  for (const name of missing) {
    if (room <= 0) break;
    const [{ last } = { last: null }] = await tx
      .select({ last: max(issueTypes.position) })
      .from(issueTypes)
      .where(eq(issueTypes.workspaceId, workspaceId));
    const [row] = await tx
      .insert(issueTypes)
      .values({
        workspaceId,
        name,
        icon: iconFor(name, made),
        colour: LABEL_COLOURS[made % LABEL_COLOURS.length]!,
        position: last === null ? 0 : last + 1,
      })
      .returning({ id: issueTypes.id });
    ids.set(name.toLowerCase(), row!.id);
    made += 1;
    room -= 1;
  }
  return ids;
}
