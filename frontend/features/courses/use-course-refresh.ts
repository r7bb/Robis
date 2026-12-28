'use client';

import { useQueryClient } from '@tanstack/react-query';
import { coursesKeys } from './courses-model.ts';

/** After a change: the course read again (its health with it), and the list. */
export function useRefresh(courseId: string) {
  const client = useQueryClient();
  return async () => {
    await client.invalidateQueries({ queryKey: coursesKeys.detail(courseId) });
    await client.invalidateQueries({ queryKey: coursesKeys.list, exact: true });
  };
}
