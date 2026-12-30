/** How much of the daily model allowance is left. */
import type { UsageLimits } from '../contracts';

export type UsageState = 'available' | 'half_used' | 'used_up';

/** The limit that is closest to its end counts: that of the workspace, of its network or of everyone. */
export function usageState(used: UsageLimits, limits: UsageLimits): UsageState {
  const share = Math.max(used.workspace / limits.workspace, used.global / limits.global, (used.network ?? 0) / (limits.network ?? Infinity));
  return share >= 1 ? 'used_up' : share >= 0.5 ? 'half_used' : 'available';
}
