'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { forecastKey } from './forecast-model.ts';

/** The browser's own zone, so "today" is where the person is. */
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Two thousand runs on the server: kept a while, and redone when an issue moves. */
const FRESH_MS = 5 * 60_000;

/**
 * A release's or a cycle's forecast. `open` is part of the key, so the
 * forecast is asked again when the count of open issues changes.
 */
export function useForecast(
  workspaceId: string,
  kind: 'release' | 'cycle',
  id: string,
  open: number,
) {
  return useQuery({
    queryKey: [...forecastKey(workspaceId, kind, id), open],
    queryFn: async () => {
      const query = { timeZone: zone() };
      const answer =
        kind === 'release'
          ? await call(contracts['releases.forecast'], {
              params: { workspaceId, releaseId: id },
              query,
            })
          : await call(contracts['cycles.forecast'], {
              params: { workspaceId, cycleId: id },
              query,
            });
      return answer.forecast;
    },
    staleTime: FRESH_MS,
  });
}
