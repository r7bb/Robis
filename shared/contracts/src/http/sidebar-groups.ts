import { z } from 'zod';
import { SIDEBAR_GROUPS } from '../sidebar-groups.ts';
import { contract } from './contract.ts';

/** The longest group name read back; anything longer is not a group. */
const GROUP_ID_MAX = 20;

/**
 * Groups since folded into the rail's main list. A page open from before
 * may still save one; it is taken and dropped (`readSidebarGroups`), so
 * the save does not fail.
 */
const RETIRED_GROUPS = ['talk'] as const;

/**
 * As saved: groups the API knows (or once knew), each once. As read back, any short
 * name, so a page open from before a group was added or removed still
 * reads the answer; the sidebar keeps only the groups it knows
 * (`readSidebarGroups`).
 */
const savedList = z
  .array(z.enum([...SIDEBAR_GROUPS, ...RETIRED_GROUPS]))
  .max(SIDEBAR_GROUPS.length + RETIRED_GROUPS.length)
  .refine((list) => new Set(list).size === list.length, {
    message: 'Each group can be listed once',
  });
const readList = z.array(z.string().max(GROUP_ID_MAX)).max(SIDEBAR_GROUPS.length * 2);

const groupsResponse = z.object({ open: readList, hidden: readList });

/** Your own sidebar's groups, kept with your account so every device shows the same. */
export const sidebarGroupsContracts = {
  'sidebarGroups.get': contract({
    method: 'GET',
    path: '/auth/me/sidebar-groups',
    summary:
      'Which of the sidebar’s groups (Plan, Know) you keep open and which you hid. Both empty until you change them. Nobody else reads it.',
    response: groupsResponse,
  }),
  'sidebarGroups.set': contract({
    method: 'PUT',
    path: '/auth/me/sidebar-groups',
    summary:
      'Choose which of the sidebar’s groups are open and which are hidden. A group left out of both is folded and shown.',
    body: z.object({ open: savedList, hidden: savedList }),
    response: groupsResponse,
  }),
} as const;
