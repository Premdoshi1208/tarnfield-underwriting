/** Every fictional submission in the workspace. */
import type { Scenario } from '../types';
import { AWAITING_BROKER } from './awaiting-broker';
import { DECLINED } from './declined';
import { FEATURED_DUPLICATE } from './featured-duplicate';
import { FEATURED_INCOMPLETE } from './featured-incomplete';
import { FEATURED_READY } from './featured-ready';
import { NEEDS_INFO } from './needs-info';
import { QUOTED } from './quoted';
import { QUOTED_BY_SENIORS } from './quoted-by-seniors';
import { READY } from './ready';
import { RECEIVED } from './received';
import { REFERRED } from './referred';
import { RETURNED } from './returned';

export { SCENARIO_CLASSES } from './classes';
export { addBusinessHours, receivedAt } from './timeline';

/** Newest first. References rise with the time of receipt. */
export const SCENARIOS: Scenario[] = [
  ...FEATURED_READY,
  ...FEATURED_INCOMPLETE,
  ...FEATURED_DUPLICATE,
  ...RECEIVED,
  ...NEEDS_INFO,
  ...AWAITING_BROKER,
  ...READY,
  ...REFERRED,
  ...RETURNED,
  ...QUOTED,
  ...QUOTED_BY_SENIORS,
  ...DECLINED,
].sort((a, b) => b.ref.localeCompare(a.ref));
