import { contracts } from '@robis/shared';
import { queryOptions } from '@tanstack/react-query';
import { call } from './api.ts';
import { remembered } from './remembered.ts';

/**
 * The one way to ask who is signed in.
 *
 * It does more than answer: the first answer claims this device's offline
 * store for that person (`remembered('me')` calls `claimFor`), and until
 * then nothing read is kept on the device. Many screens share the `['me']`
 * query and React Query runs whichever `queryFn` mounted first, so when the
 * frame's plain copy won, the device was never claimed and an issue seen
 * online did not open offline (the offline-issue journey). So there is one
 * definition, and every caller spreads it. A 401 is a refusal and still
 * throws: a kept answer stands in only when the network is down.
 */
export function meQuery() {
  return queryOptions({
    queryKey: ['me'] as const,
    queryFn: remembered('me', () => call(contracts['auth.me'])),
  });
}
