import { FlaskConical } from 'lucide-react';
import { Tooltip } from '../ui/overlay';

export const DEMO_NOTICE = 'Demonstration workspace. Synthetic submissions and simulated identities.';

/** Stays in view when the sidebar with the same note is collapsed or closed. */
export function DemoBadge() {
  return (
    <Tooltip tap side="bottom" align="end" content={DEMO_NOTICE}>
      <button type="button" data-testid="demo-badge" className="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm border border-line-strong px-1.5 text-2xs font-medium whitespace-nowrap text-ink-2">
        <FlaskConical size={11} strokeWidth={2} aria-hidden className="max-sm:hidden" />
        Demo data
      </button>
    </Tooltip>
  );
}
