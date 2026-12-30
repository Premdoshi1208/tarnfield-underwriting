import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { SubmissionSummary, Task } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { personName, ROLE_LABEL } from '../../../shared/people';
import { isDecided } from '../../../shared/workflow';
import { useNow, usePageTitle } from '../../lib/hooks';
import { attentionReason } from '../../lib/inbox';
import { openTasksOf, workGroups, type WorkGroup } from '../../lib/my-work';
import { useSubmissions, useTasks } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDay } from '../../lib/time';
import { Button } from '../../ui/button';
import { Money, StatusPill, SubmissionName, SuggestionTag } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { Page, PageHeader, Panel, PanelHeader } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { Due } from '../overview/overview-page';

export function MyWorkPage() {
  usePageTitle('My work');
  const { persona } = useSession();
  const submissions = useSubmissions();
  const tasks = useTasks();
  const now = useNow();
  const failed = [submissions, tasks].filter((query) => query.error && !query.data);
  if (failed[0]) return <ErrorState className="py-24" message={failed[0].error?.message} onRetry={() => failed.forEach((query) => void query.refetch())} />;
  if (!submissions.data || !tasks.data) return <Page><Skeleton className="h-10 w-60" /><Skeleton className="h-64" /><Skeleton className="h-48" /></Page>;
  const own = openTasksOf(persona, tasks.data.tasks);
  const groups = workGroups(persona, submissions.data.submissions, own, now);
  const waiting = groups.filter((g) => g.waiting);
  const others = groups.filter((g) => !g.waiting);
  const count = waiting.reduce((n, g) => n + g.rows.length, 0);
  return (
    <Page>
      <PageHeader title="My work" description={`${persona.name}, ${ROLE_LABEL[persona.role].toLowerCase()}. ${count === 0 ? 'Nothing is waiting for you.' : `${plural(count, 'submission is', 'submissions are')} waiting for you.`}`} />
      {groups.length === 0 ? <Panel><EmptyState icon={CircleCheck} title="Your queue is clear" action={<Button asChild><Link to="/inbox">Look at the full inbox</Link></Button>}>New work appears here when it is assigned to you.</EmptyState></Panel> : null}
      {waiting.map((g) => <Group key={g.id} group={g} tasks={own} now={now} />)}
      {others.length > 0 ? <h2 className="eyebrow pt-2">For information</h2> : null}
      {others.map((g) => <Group key={g.id} group={g} tasks={own} now={now} />)}
    </Page>
  );
}

function Group({ group, tasks, now }: { group: WorkGroup; tasks: Task[]; now: Date }) {
  const { persona } = useSession();
  const navigate = useNavigate();
  const { rows } = group;
  const href = (s: SubmissionSummary) => `/submissions/${s.id}${group.tab ? `?tab=${group.tab}` : ''}`;
  const why = (s: SubmissionSummary): ReactNode => {
    const task = tasks.find((t) => t.submissionId === s.id);
    if (!task) return isDecided(s.status) ? (s.overridden ? 'Overridden with an explanation' : `Decided ${s.decidedAt ? formatDay(s.decidedAt) : ''}`) : attentionReason(s);
    const from = task.createdBy === persona.id ? null : `From ${personName(task.createdBy, 'the system')}`;
    const open = task.assigneeId === null ? `for any ${ROLE_LABEL[task.assigneeRole].toLowerCase()}` : null;
    return <><span className="block text-ink">{task.detail}</span>{from || open ? <span className="text-xs text-muted">{[from, open].filter(Boolean).join(', ')}</span> : null}</>;
  };
  return (
    <Panel data-testid={`group-${group.id}`}>
      <PanelHeader title={<>{group.title} <span className="num ml-1 font-normal text-muted">{rows.length}</span></>} description={group.description} />
      <TableWrap className="hidden sm:block">
        <Table>
          <TableCaption>{group.title}</TableCaption>
          <thead><tr><Th className="w-[27%]">Submission</Th><Th>What is needed</Th><Th align="right" className="w-28">Insured value</Th><Th className="w-48">Suggestion</Th><Th align="right" className="w-28">Response</Th><Th className="w-28"><span className="sr-only">Action</span></Th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <Tr key={s.id} interactive onClick={() => void navigate(href(s))}>
                <Td className="max-w-60"><Link to={href(s)} onClick={(e) => e.stopPropagation()} className="block truncate rounded-xs font-medium hover:text-teal"><SubmissionName of={s} /></Link><span className="block truncate text-xs text-muted"><span className="ref">{s.id}</span> · {s.broker.company}</span></Td>
                <Td className="max-w-80 text-ink-2">{why(s)}</Td>
                <Td align="right"><Money value={s.tiv} compact /></Td>
                <Td>{isDecided(s.status) ? <StatusPill status={s.status} /> : <SuggestionTag action={s.suggestion} />}</Td>
                <Td align="right"><Due s={s} now={now} /></Td>
                <Td align="right"><Button size="sm" asChild><Link to={href(s)} onClick={(e) => e.stopPropagation()}>{group.action}</Link></Button></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
      <ul className="divide-y divide-line sm:hidden">{rows.map((s) => <li key={s.id}><Link to={href(s)} className="block px-4 py-3"><span className="flex items-center justify-between gap-3"><span className="truncate font-medium"><SubmissionName of={s} /></span><Due s={s} now={now} /></span><span className="mt-0.5 block text-xs text-muted">{why(s)}</span></Link></li>)}</ul>
    </Panel>
  );
}
