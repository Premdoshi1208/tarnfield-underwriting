import { Compass, PanelLeftClose, PanelLeftOpen, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { NavLink } from 'react-router';
import type { BootstrapResponse } from '../../shared/api';
import { api } from '../lib/api';
import { clearDrafts } from '../lib/drafts';
import { queryClient, useAction } from '../lib/queries';
import { useSession } from '../lib/session';
import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { LogoMark, Wordmark } from '../ui/logo';
import { Dialog, Tooltip } from '../ui/overlay';
import { DEMO_NOTICE } from './demo-badge';
import { NAV } from './nav';
import { FROM_THE_TOP } from './scroll';
import { useWalkthrough } from './walkthrough';

export function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const { data } = useSession();
  const walkthrough = useWalkthrough();
  const [confirmReset, setConfirmReset] = useState(false);
  const reset = useAction(() => api.post<BootstrapResponse>('/api/workspace/reset'), {
    success: 'Workspace restored to its starting point.',
    onSuccess: async () => {
      setConfirmReset(false);
      clearDrafts();
      await queryClient.resetQueries();
    },
  });

  const footerButton = 'flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-xs text-navy-text transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-teal-bright';

  return (
    <div className={cn('flex h-full flex-col bg-navy text-navy-text', collapsed ? 'w-14' : 'w-56')}>
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-4')}>
        <NavLink to="/" state={FROM_THE_TOP} onClick={onNavigate} aria-label="Tarnfield Underwriting Intelligence, overview" className="rounded-md focus-visible:outline-teal-bright">
          {collapsed ? <LogoMark /> : <Wordmark />}
        </NavLink>
      </div>

      <nav aria-label="Main" className="scroll-slim flex-1 overflow-y-auto px-2 py-2">
        {NAV.map((group, i) => (
          <div key={group.heading ?? i} className={i > 0 ? 'mt-4' : undefined}>
            {group.heading && !collapsed ? <p className="mb-1 px-2.5 text-2xs font-medium tracking-[0.04em] text-[#7f8fa6] uppercase">{group.heading}</p> : null}
            {group.heading && collapsed ? <div className="mx-2 mb-2 h-px bg-white/10" /> : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const count = item.countKey ? data.counts[item.countKey] : undefined;
                const link = (
                  <NavLink
                    to={item.to}
                    state={FROM_THE_TOP}
                    end={item.end ?? false}
                    onClick={onNavigate}
                    aria-label={collapsed ? item.label : undefined}
                    className={({ isActive }) => cn(
                      'relative flex h-8.5 items-center gap-2.5 rounded-md text-sm transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-teal-bright',
                      collapsed ? 'justify-center' : 'px-2.5',
                      isActive && 'bg-white/10 font-medium text-white before:absolute before:top-2 before:bottom-2 before:left-0 before:w-0.5 before:rounded-full before:bg-teal-bright',
                    )}
                  >
                    <item.icon size={16} strokeWidth={1.8} aria-hidden />
                    {collapsed ? null : <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && count ? <span className="num text-2xs font-medium text-navy-text">{count}</span> : null}
                  </NavLink>
                );
                return <li key={item.to}>{collapsed ? <Tooltip side="right" content={item.label}><span>{link}</span></Tooltip> : link}</li>;
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn('shrink-0 border-t border-white/10 px-2 py-2', collapsed && 'flex flex-col items-center')}>
        {collapsed ? null : (
          <p className="px-2.5 pt-1 pb-2 text-2xs leading-relaxed text-[#8e9cb1]">{DEMO_NOTICE}</p>
        )}
        <button type="button" onClick={() => { walkthrough.open(); onNavigate?.(); }} className={footerButton} {...(collapsed ? { 'aria-label': 'Guided walkthrough', title: 'Guided walkthrough' } : {})}>
          <Compass size={14} strokeWidth={1.8} aria-hidden />
          {collapsed ? null : <><span className="flex-1 text-left">Guided walkthrough</span><span className="num text-2xs">{walkthrough.done}/{walkthrough.total}</span></>}
        </button>
        <button type="button" onClick={() => setConfirmReset(true)} className={footerButton} {...(collapsed ? { 'aria-label': 'Reset demo', title: 'Reset demo' } : {})}>
          <RotateCcw size={14} strokeWidth={1.8} aria-hidden />
          {collapsed ? null : 'Reset demo'}
        </button>
        {onToggle ? (
          <button type="button" onClick={onToggle} className={footerButton} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
            {collapsed ? <PanelLeftOpen size={14} strokeWidth={1.8} aria-hidden /> : <PanelLeftClose size={14} strokeWidth={1.8} aria-hidden />}
            {collapsed ? null : 'Collapse'}
          </button>
        ) : null}
      </div>

      <Dialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        size="sm"
        title="Reset this workspace?"
        footer={<><Button onClick={() => setConfirmReset(false)}>Keep my work</Button><Button variant="danger" loading={reset.isPending} onClick={() => reset.mutate(undefined)}>Reset workspace</Button></>}
      >
        <p className="text-sm text-ink-2">Submissions you created, corrections, broker messages, decisions and guide versions in this browser's workspace will be deleted and the starting data restored. Other visitors are not affected.</p>
      </Dialog>
    </div>
  );
}
