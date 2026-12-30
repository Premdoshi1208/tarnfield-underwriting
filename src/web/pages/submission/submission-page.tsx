import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import type { AgentRun, SubmissionDetail } from '../../../shared/domain';
import { ApiError } from '../../lib/api';
import { useMediaQuery, usePageTitle } from '../../lib/hooks';
import { useRun } from '../../lib/live';
import { useSubmission } from '../../lib/queries';
import { useWalkthrough } from '../../shell/walkthrough';
import { AGENT_META, isRunning } from '../../ui/agent-run';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { submissionName } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { Segmented } from '../../ui/form';
import { Split } from '../../ui/split';
import { TabPanel, Tabs, type TabItem } from '../../ui/tabs';
import { ActivityTab } from './activity-tab';
import { BriefingTab } from './briefing-tab';
import { BrokerTab } from './broker-tab';
import { ChangesTab } from './changes-tab';
import { DecisionTab } from './decision-tab';
import { DetailsTab } from './details-tab';
import { EvidenceProvider, useEvidence } from './evidence';
import { GuideTab } from './guide-tab';
import { SubmissionHeader } from './header';
import { IssuesTab } from './issues-tab';
import { awaitsReply } from './letter';
import { useDocumentsPane } from './use-documents-pane';
import { hasEarlierVersion } from './versions';
import { useSubmissionView, ViewProvider, type View } from './view';
import { DocumentViewer } from './viewer/viewer';

export function SubmissionPage() {
  const { id = '' } = useParams();
  const { data, error, refetch } = useSubmission(id);
  usePageTitle(data ? `${submissionName(data.summary)}, ${data.summary.id}` : id || null);
  if (error instanceof ApiError && error.status === 404) return <EmptyState className="py-24" title={`${id} is not in this workspace`} action={<Button asChild variant="primary"><Link to="/inbox">Open the inbox</Link></Button>}>It may belong to another visitor's workspace, or it was removed by a reset.</EmptyState>;
  if (!data) return error ? <ErrorState className="py-24" title="This submission could not be opened" message={error.message} onRetry={() => void refetch()} /> : <Loading />;
  return <ViewProvider key={id}><Workspace detail={data} /></ViewProvider>;
}

function Workspace({ detail }: { detail: SubmissionDetail }) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const tall = useMediaQuery('(min-height: 620px)');
  const pane = useDocumentsPane();
  const { submissionId, report } = useWalkthrough();
  const run = useRun(detail.summary.id, detail.latestRun);
  const guided = submissionId === detail.summary.id;
  useAnnouncements(detail, run);

  const { open: openPane } = pane;
  const onOpen = useCallback((what: 'evidence' | 'document') => {
    if (!wide) openPane();
    if (guided && what === 'evidence') report('evidence');
  }, [wide, openPane, guided, report]);

  const head = (
    <>
      <SubmissionHeader detail={detail} run={run} />
      {run && isRunning(run) && detail.analysis ? <RunStrip run={run} /> : null}
    </>
  );
  // In a small window the header takes too much of the height, so it scrolls away with the review and only the tabs stay.
  const isHeadFixed = wide && tall;
  return (
    <EvidenceProvider onOpen={onOpen}>
      <div className="flex h-full min-h-0 flex-col">
        {isHeadFixed ? head : null}
        <Split
          storageKey="submission-split"
          label="Resize documents and review"
          only={wide ? undefined : pane.isOpen ? 'left' : 'right'}
          left={<DocumentViewer detail={detail} onBack={!wide && pane.isOpen ? pane.close : undefined} />}
          right={
            <div className="scroll-slim relative isolate h-full scroll-pt-12 overflow-y-auto bg-canvas">
              {isHeadFixed ? null : head}
              {wide ? null : <div className="flex justify-center border-b border-line bg-raised py-2"><Segmented label="Pane" value={pane.isOpen ? 'documents' : 'review'} onChange={(next) => { if (next === 'documents') openPane(); }} options={[{ value: 'review', label: 'Review' }, { value: 'documents', label: 'Documents', count: detail.documents.length }]} /></div>}
              <Review detail={detail} run={run} />
            </div>
          }
        />
      </div>
    </EvidenceProvider>
  );
}

function Review({ detail, run }: { detail: SubmissionDetail; run: AgentRun | null }) {
  const { view, go } = useSubmissionView();
  const { showDocument } = useEvidence();
  const { analysis } = detail;
  const section = useRef<HTMLElement>(null);
  // A tab starts at its top, and a header that has scrolled away stays away. This comes before the effects of the tab itself, which may scroll to the row or the item a link names.
  useLayoutEffect(() => {
    const start = section.current;
    const scroller = start?.parentElement;
    if (start && scroller) scroller.scrollTop = Math.min(scroller.scrollTop, start.offsetTop);
  }, [view]);
  // Documents that arrived after the current selection should be easy to find.
  const newest = detail.documents.filter((d) => d.source === 'broker_reply' && d.kind !== 'email').at(-1)?.id;
  useEffect(() => { if (newest) showDocument(newest); }, [newest, showDocument]);

  const open = analysis?.issues.filter((i) => i.status === 'open') ?? [];
  const triggered = analysis?.rules.filter((r) => r.outcome === 'triggered' && r.effect !== 'eligible') ?? [];
  const items: TabItem[] = [
    { value: 'briefing', label: 'Briefing' },
    ...(hasEarlierVersion(detail) ? [{ value: 'changes', label: 'What changed' }] : []),
    { value: 'issues', label: 'Issues', count: open.length, attention: open.some((i) => i.severity === 'blocking') },
    { value: 'details', label: 'Details' },
    { value: 'guide', label: 'Guide', count: triggered.length },
    { value: 'broker', label: 'Broker', count: awaitsReply(detail) ? 1 : 0 },
    { value: 'decision', label: 'Decision' },
    { value: 'activity', label: 'Activity' },
  ];
  return (
    <section ref={section} aria-label="Review" className="min-h-full">
      <Tabs label="Workspace" value={view} onValueChange={(v) => go(v as View)} items={items} listClassName={TAB_LIST}>
        <TabPanel value="briefing"><BriefingTab detail={detail} run={run} /></TabPanel>
        <TabPanel value="changes"><ChangesTab key={analysis?.version} detail={detail} /></TabPanel>
        <TabPanel value="issues"><IssuesTab detail={detail} /></TabPanel>
        <TabPanel value="details"><DetailsTab detail={detail} /></TabPanel>
        <TabPanel value="guide"><GuideTab detail={detail} /></TabPanel>
        <TabPanel value="broker"><BrokerTab detail={detail} /></TabPanel>
        <TabPanel value="decision"><DecisionTab detail={detail} /></TabPanel>
        <TabPanel value="activity"><ActivityTab detail={detail} run={run} /></TabPanel>
      </Tabs>
    </section>
  );
}

/** They stay at the top of the pane, which leaves room for them whenever it scrolls to something. That room does not count for the tabs themselves. */
const TAB_LIST = 'sticky top-0 z-20 bg-surface [&>button]:-scroll-mt-12 [&>button]:scroll-mb-12';

/** Live progress while a new version is prepared. The current version stays readable underneath. */
function RunStrip({ run }: { run: AgentRun }) {
  const { go } = useSubmissionView();
  const current = run.steps.find((s) => s.status === 'running');
  const done = run.steps.filter((s) => s.status === 'complete' || s.status === 'skipped' || s.status === 'failed').length;
  return (
    <div role="status" data-testid="run-strip" className="flex shrink-0 items-center gap-3 border-b border-teal-line bg-teal-tint px-4 py-1.5 text-xs text-ink sm:px-5">
      <span className="font-medium">Preparing version {run.analysisVersion}</span>
      <span className="hidden min-w-0 truncate text-ink-2 sm:inline">{current ? `${AGENT_META[current.agent].label}: ${AGENT_META[current.agent].role.toLowerCase()}` : 'Starting'}</span>
      <span aria-hidden className="ml-auto flex gap-0.5">{run.steps.map((s) => <span key={s.id} className={cn('h-1.5 w-5 rounded-full', s.status === 'complete' || s.status === 'skipped' ? 'bg-teal' : s.status === 'running' ? 'animate-pulse bg-teal-bright' : s.status === 'failed' ? 'bg-red' : 'bg-teal-line')} />)}</span>
      <span className="num text-ink-2">{done} of {run.steps.length}</span>
      <button type="button" onClick={() => go('activity', { part: 'agents' })} className="rounded-xs font-medium text-teal hover:underline">Watch</button>
    </div>
  );
}

/** Tells the person how a preparation ended while they are on the page. */
function useAnnouncements(detail: SubmissionDetail, run: AgentRun | null) {
  const { go } = useSubmissionView();
  const version = detail.analysis?.version ?? 0;
  const isUpdate = hasEarlierVersion(detail);
  const seen = useRef(version);
  useEffect(() => {
    if (version <= seen.current) return;
    seen.current = version;
    if (isUpdate) toast.success(`Version ${version} is ready.`, { action: { label: 'What changed', onClick: () => go('changes') } });
    else toast.success('The briefing is ready.');
  }, [version, isUpdate, go]);

  const failed = run?.status === 'failed' ? run.analysisVersion : null;
  const seenFailure = useRef(failed);
  useEffect(() => {
    if (failed === seenFailure.current) return;
    seenFailure.current = failed;
    if (failed !== null) toast.error(`Version ${failed} could not be prepared.`, { action: { label: 'See the run', onClick: () => go('activity', { part: 'agents', focus: String(failed) }) } });
  }, [failed, go]);
}

function Loading() {
  return (
    <div className="flex h-full flex-col" aria-busy="true">
      <div className="border-b border-line bg-surface px-5 py-4"><Skeleton className="h-3 w-32" /><Skeleton className="mt-2 h-6 w-72" /><Skeleton className="mt-4 h-8 w-full max-w-3xl" /></div>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2"><div className="hidden bg-sunken p-6 lg:block"><Skeleton className="mx-auto h-full max-w-xl bg-surface" /></div><div className="space-y-4 p-5"><Skeleton className="h-28" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div></div>
    </div>
  );
}
