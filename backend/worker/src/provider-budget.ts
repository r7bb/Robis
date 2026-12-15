/**
 * The day's bound on calls to the operator's language model, per
 * workspace, shared by everything in the worker that calls it in the
 * background: triage summaries (B5) and the weekly update's rewording
 * (agent workflows, slice 6). One count, so turning rewording on spends
 * from the bound that already held, not a new one beside it.
 *
 * Kept in the worker's memory; a restart starts the day's count again,
 * which the provider key's own spend limit backs.
 */
export type ProviderBudget = {
  /** Spend one call for this workspace today; false when the day's calls are used up. */
  take(workspaceId: string): boolean;
};

export function dailyBudget(perDay: number, clock: () => Date = () => new Date()): ProviderBudget {
  const used = new Map<string, { day: string; count: number }>();
  return {
    take(workspaceId) {
      const day = clock().toISOString().slice(0, 10);
      const spent = used.get(workspaceId);
      const count = spent?.day === day ? spent.count : 0;
      if (count >= perDay) return false;
      used.set(workspaceId, { day, count: count + 1 });
      return true;
    },
  };
}
