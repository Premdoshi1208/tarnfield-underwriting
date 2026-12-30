import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { LiveProvider } from './lib/live';
import { queryClient } from './lib/queries';
import { SessionProvider } from './lib/session';
import { AppShell } from './shell/app-shell';
import { lazyPage } from './shell/lazy-page';
import { StartScreen } from './shell/start-screen';
import { WalkthroughProvider } from './shell/walkthrough';
import { TooltipProvider } from './ui/overlay';

const OverviewPage = lazyPage(() => import('./pages/overview/overview-page').then((m) => m.OverviewPage));
const InboxPage = lazyPage(() => import('./pages/inbox/inbox-page').then((m) => m.InboxPage));
const MyWorkPage = lazyPage(() => import('./pages/my-work/my-work-page').then((m) => m.MyWorkPage));
const ReviewPage = lazyPage(() => import('./pages/review/review-page').then((m) => m.ReviewPage));
const SubmissionPage = lazyPage(() => import('./pages/submission/submission-page').then((m) => m.SubmissionPage));
const GuidePage = lazyPage(() => import('./pages/guide/guide-page').then((m) => m.GuidePage));
const AuditPage = lazyPage(() => import('./pages/audit/audit-page').then((m) => m.AuditPage));
const PerformancePage = lazyPage(() => import('./pages/performance/performance-page').then((m) => m.PerformancePage));
const IntegrationsPage = lazyPage(() => import('./pages/integrations/integrations-page').then((m) => m.IntegrationsPage));
const NotFoundPage = lazyPage(() => import('./pages/not-found').then((m) => m.NotFoundPage));

const renderStartScreen = (state: Parameters<typeof StartScreen>[0]) => <StartScreen {...state} />;

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={250} skipDelayDuration={100}>
        <BrowserRouter>
          <SessionProvider fallback={renderStartScreen}>
            <LiveProvider enabled>
              <WalkthroughProvider>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="inbox" element={<InboxPage />} />
                    <Route path="my-work" element={<MyWorkPage />} />
                    <Route path="review" element={<ReviewPage />} />
                    <Route path="submissions" element={<Navigate to="/inbox" replace />} />
                    <Route path="submissions/:id" element={<SubmissionPage />} />
                    <Route path="guide" element={<GuidePage />} />
                    <Route path="audit" element={<AuditPage />} />
                    <Route path="performance" element={<PerformancePage />} />
                    <Route path="integrations" element={<IntegrationsPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Routes>
              </WalkthroughProvider>
            </LiveProvider>
          </SessionProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
