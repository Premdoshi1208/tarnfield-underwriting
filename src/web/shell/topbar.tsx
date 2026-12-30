import { ChevronsUpDown, CircleCheck, FlaskConical, Menu as MenuIcon, Plus } from 'lucide-react';
import type { AiStatus } from '../../shared/domain';
import { formatCompactMoney } from '../../shared/format';
import { ROLE_LABEL } from '../../shared/people';
import { useActAs } from '../lib/queries';
import { useSession } from '../lib/session';
import { Button, IconButton } from '../ui/button';
import { cn } from '../ui/cn';
import { Avatar } from '../ui/domain';
import { Meter } from '../ui/feedback';
import { Menu, MenuItem, MenuLabel, Popover } from '../ui/overlay';
import { DemoBadge } from './demo-badge';
import { QuickFind } from './quick-find';

const AI_STATE: Record<AiStatus['state'], { label: string; dot: string; note: string }> = {
  available: { label: 'AI available', dot: 'bg-teal', note: 'Preparation runs on live model calls.' },
  limited: { label: 'AI limited', dot: 'bg-[#c07a10]', note: "Today's free model allowance is used up. Earlier results stay available and new documents can still be reviewed by hand." },
  outage_simulated: { label: 'AI outage (simulated)', dot: 'bg-red', note: 'An outage is being simulated from the Integrations page. Preparation keeps the evidence it can read and hands the rest to a person.' },
};

function AiStatusButton({ ai }: { ai: AiStatus }) {
  const state = AI_STATE[ai.state];
  const used = ai.budget.workspaceUsed;
  return (
    <Popover
      align="end"
      className="w-80"
      trigger={
        <button type="button" className="hidden h-8 items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink-2 transition-colors hover:bg-sunken lg:inline-flex">
          <span aria-hidden className={cn('size-1.5 rounded-full', state.dot)} />
          {state.label}
        </button>
      }
    >
      <p className="text-sm font-semibold">{state.label}</p>
      <p className="mt-0.5 text-xs text-muted">{state.note}</p>
      <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
        {ai.models.map((m) => (
          <li key={m.id} className="flex items-baseline justify-between gap-3 text-xs">
            <span className="text-muted">{m.task}</span>
            <span className="ref truncate text-ink-2" title={m.id}>{m.label}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 border-t border-line pt-3">
        <div className="flex justify-between text-xs text-muted"><span>Your allowance today</span><span className="num">{Math.round(used).toLocaleString('en-US')} of {ai.budget.workspaceLimit.toLocaleString('en-US')} units</span></div>
        <Meter className="mt-1.5" value={used} max={ai.budget.workspaceLimit} tone={used / ai.budget.workspaceLimit > 0.85 ? 'amber' : 'teal'} label="Share of today's model allowance used by this workspace" />
      </div>
    </Popover>
  );
}

function PersonaSwitcher() {
  const { data, persona } = useSession();
  const change = useActAs({ success: ({ persona: next }) => `You are acting as ${next.name}, ${ROLE_LABEL[next.role]}.` });
  return (
    <Menu
      className="w-72"
      trigger={
        <button type="button" data-testid="persona-switcher" aria-label={`Acting as ${persona.name}, ${ROLE_LABEL[persona.role]}. Switch demo identity`} className="flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface py-1 pr-2 pl-1.5 text-left max-[380px]:pr-1.5 shadow-card transition-colors hover:border-faint">
          <Avatar person={persona} size={24} />
          <span className="hidden leading-tight sm:block">
            <span className="block text-xs font-medium text-ink">{persona.name}</span>{' '}
            <span className="block text-2xs text-muted">{ROLE_LABEL[persona.role]}</span>
          </span>
          <ChevronsUpDown size={13} className="text-muted max-[380px]:hidden" aria-hidden />
        </button>
      }
    >
      <MenuLabel>Demo identity</MenuLabel>
      {data.personas.map((p) => (
        <MenuItem key={p.id} onSelect={() => { if (p.id !== persona.id) change.mutate(p.id); }} data-testid={`persona-${p.role}`} className="py-2">
          <Avatar person={p} size={26} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block font-medium">{p.name}</span>
            <span className="block text-xs text-muted">{ROLE_LABEL[p.role]}{p.authorityLimit ? `, up to ${formatCompactMoney(p.authorityLimit)}` : ''}</span>
          </span>
          {p.id === persona.id ? <CircleCheck size={15} className="text-teal" aria-label="Current" /> : null}
        </MenuItem>
      ))}
      <p className="flex items-start gap-1.5 border-t border-line px-2 pt-2 pb-1.5 text-2xs leading-relaxed text-muted">
        <FlaskConical size={12} className="mt-0.5 shrink-0" aria-hidden />
        Simulated people. The server checks what each role may do. A production deployment would use your single sign-on.
      </p>
    </Menu>
  );
}

export function Topbar({ onMenu, onNewSubmission }: { onMenu: () => void; onNewSubmission: () => void }) {
  const { data, can } = useSession();
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-canvas/95 px-3 backdrop-blur-sm sm:px-5">
      <IconButton icon={MenuIcon} label="Open navigation" className="lg:hidden" onClick={onMenu} />
      <QuickFind />
      <div className="ml-auto flex items-center gap-2">
        <AiStatusButton ai={data.ai} />
        {can('submission.create') ? (
          <Button variant="primary" icon={Plus} onClick={onNewSubmission} data-testid="new-submission">
            <span className="hidden md:inline">Try a new submission</span>
            <span className="max-[380px]:sr-only md:hidden">New</span>
          </Button>
        ) : null}
        <DemoBadge />
        <PersonaSwitcher />
      </div>
    </header>
  );
}
