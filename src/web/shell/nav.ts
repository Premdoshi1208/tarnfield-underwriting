import { ChartNoAxesColumn, ClipboardCheck, Gauge, Inbox, ListTodo, BookOpenText, Plug, ScrollText, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; countKey?: string; end?: boolean }

export const NAV: Array<{ heading: string | null; items: NavItem[] }> = [
  { heading: null, items: [
    { to: '/', label: 'Overview', icon: Gauge, end: true },
    { to: '/inbox', label: 'Submission Inbox', icon: Inbox, countKey: 'new' },
    { to: '/my-work', label: 'My Work', icon: ListTodo, countKey: 'myWork' },
    { to: '/review', label: 'Underwriting Review', icon: ClipboardCheck, countKey: 'review' },
  ] },
  { heading: 'Reference', items: [
    { to: '/guide', label: 'Appetite Guide', icon: BookOpenText },
    { to: '/audit', label: 'Audit & Compliance', icon: ScrollText },
  ] },
  { heading: 'Operations', items: [
    { to: '/performance', label: 'Performance', icon: ChartNoAxesColumn },
    { to: '/integrations', label: 'Integrations', icon: Plug },
  ] },
];
