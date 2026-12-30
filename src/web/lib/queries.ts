import { QueryClient, useMutation, useQuery, useQueryClient, type UseMutationOptions } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  AnalysisResponse, AuditEventsResponse, BootstrapResponse, BrokerReplyPreview, ChangesResponse, DecisionsResponse, DocumentResponse, GuideResponse, GuideVersionResponse, MetricsResponse,
  PolicyPreviewResponse, PolicyStatusResponse, SamplesResponse, SubmissionResponse, SubmissionsResponse, TasksResponse,
} from '../../shared/api';
import type { SubmissionDetail } from '../../shared/domain';
import { api, ApiError, errorMessage, setActingPersona } from './api';

/** A refusal stays a refusal, and after a time limit the person has waited long enough to hear about it. */
const isFinal = (error: Error): boolean => error instanceof ApiError && (error.code === 'timeout' || (error.status >= 400 && error.status < 500));

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => count < 2 && !isFinal(error),
      // A page that is opened offline says so instead of waiting, and catches up when the network is back.
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    // What cannot be sent now fails now. Otherwise it would wait in silence and go out later, even after the person went back.
    mutations: { networkMode: 'always', retry: false },
  },
});

export const keys = {
  bootstrap: ['bootstrap'] as const,
  submissions: ['submissions'] as const,
  submission: (id: string) => ['submission', id] as const,
  analysis: (id: string, version: number) => ['submission', id, 'analysis', version] as const,
  changes: (id: string, from: number, to: number) => ['submission', id, 'changes', from, to] as const,
  brokerReply: (id: string) => ['submission', id, 'broker-reply'] as const,
  policyPreview: (id: string) => ['submission', id, 'policy'] as const,
  submissionEvents: (id: string) => ['submission', id, 'events'] as const,
  document: (id: string) => ['document', id] as const,
  tasks: ['tasks'] as const,
  audit: (params: string) => ['audit', params] as const,
  decisions: ['decisions'] as const,
  guide: ['guide'] as const,
  guideVersion: (v: string) => ['guide', v] as const,
  metrics: ['metrics'] as const,
  policy: ['policy'] as const,
  samples: ['samples'] as const,
};

export const useBootstrap = () => useQuery({ queryKey: keys.bootstrap, queryFn: () => api.get<BootstrapResponse>('/api/bootstrap'), staleTime: 60_000 });
export const useSubmissions = () => useQuery({ queryKey: keys.submissions, queryFn: () => api.get<SubmissionsResponse>('/api/submissions') });
export const useSubmission = (id: string) => useQuery({ queryKey: keys.submission(id), queryFn: () => api.get<SubmissionResponse>(`/api/submissions/${id}`) });
export const useAnalysis = (id: string, version: number | null) =>
  useQuery({ queryKey: keys.analysis(id, version ?? 0), queryFn: () => api.get<AnalysisResponse>(`/api/submissions/${id}/analysis/${version}`), enabled: version !== null && version > 0, staleTime: Infinity });
export const useChanges = (id: string, from: number, to: number, enabled = true) =>
  useQuery({ queryKey: keys.changes(id, from, to), queryFn: () => api.get<ChangesResponse>(`/api/submissions/${id}/changes?from=${from}&to=${to}`), enabled: enabled && from > 0 && to > from, staleTime: Infinity });
export const useDocument = (id: string | null) =>
  useQuery({ queryKey: keys.document(id ?? ''), queryFn: () => api.get<DocumentResponse>(`/api/documents/${id}`), enabled: Boolean(id), staleTime: Infinity });
export const useBrokerReply = (id: string, enabled: boolean) => useQuery({ queryKey: keys.brokerReply(id), queryFn: () => api.get<BrokerReplyPreview>(`/api/submissions/${id}/broker-reply`), enabled });
export const usePolicyPreview = (id: string, enabled = true) => useQuery({ queryKey: keys.policyPreview(id), queryFn: () => api.get<PolicyPreviewResponse>(`/api/submissions/${id}/policy`), enabled });
export const useSubmissionEvents = (id: string, enabled = true) => useQuery({ queryKey: keys.submissionEvents(id), queryFn: () => api.get<AuditEventsResponse>(`/api/submissions/${id}/events`), enabled });
export const useTasks = () => useQuery({ queryKey: keys.tasks, queryFn: () => api.get<TasksResponse>('/api/tasks') });
export const useAudit = (params: string) => useQuery({ queryKey: keys.audit(params), queryFn: () => api.get<AuditEventsResponse>(`/api/audit/events?${params}`), placeholderData: (prev) => prev });
export const useDecisions = () => useQuery({ queryKey: keys.decisions, queryFn: () => api.get<DecisionsResponse>('/api/decisions') });
export const useGuide = () => useQuery({ queryKey: keys.guide, queryFn: () => api.get<GuideResponse>('/api/guide') });
export const useGuideVersion = (v: string | null) => useQuery({ queryKey: keys.guideVersion(v ?? ''), queryFn: () => api.get<GuideVersionResponse>(`/api/guide/versions/${v}`), enabled: Boolean(v), staleTime: Infinity });
export const useMetrics = () => useQuery({ queryKey: keys.metrics, queryFn: () => api.get<MetricsResponse>('/api/metrics') });
export const usePolicyStatus = () => useQuery({ queryKey: keys.policy, queryFn: () => api.get<PolicyStatusResponse>('/api/policy') });
export const useSamples = (enabled = true) => useQuery({ queryKey: keys.samples, queryFn: () => api.get<SamplesResponse>('/api/samples'), enabled, staleTime: Infinity });

/** Everything outside one submission that can change when a submission changes. */
export function refreshLists(client: QueryClient = queryClient): void {
  for (const key of [keys.submissions, keys.tasks, keys.metrics, keys.policy, keys.bootstrap, keys.decisions, ['audit']]) void client.invalidateQueries({ queryKey: key });
}

/** Mutation that shows server messages and keeps lists fresh. */
export function useAction<TData, TVars>(fn: (vars: TVars) => Promise<TData>, options: UseMutationOptions<TData, Error, TVars> & { success?: string | ((data: TData) => string) } = {}) {
  const client = useQueryClient();
  const { success, onSuccess, onError, ...rest } = options;
  return useMutation<TData, Error, TVars>({
    mutationFn: fn,
    ...rest,
    onSuccess: (data, ...args) => {
      refreshLists(client);
      if (success) toast.success(typeof success === 'function' ? success(data) : success);
      return onSuccess?.(data, ...args);
    },
    onError: (error, ...args) => {
      if (onError) return onError(error, ...args);
      toast.error(errorMessage(error));
    },
  });
}

/** Switches the demo identity. A session request still under way carries the previous one, so its answer is dropped. */
export const useActAs = (options: { success?: (data: BootstrapResponse) => string } = {}) =>
  useAction(async (personaId: string) => {
    const next = await api.post<BootstrapResponse>('/api/persona', { personaId });
    await queryClient.cancelQueries({ queryKey: keys.bootstrap });
    setActingPersona(next.persona.id);
    queryClient.setQueryData(keys.bootstrap, next);
    void queryClient.invalidateQueries({ queryKey: ['submission'] });
    return next;
  }, options);

/** For endpoints that return the full submission: writes it straight into the cache. */
export function useSubmissionAction<TVars>(id: string, fn: (vars: TVars) => Promise<SubmissionDetail>, options: UseMutationOptions<SubmissionDetail, Error, TVars> & { success?: string } = {}) {
  const client = useQueryClient();
  const { onSuccess, ...rest } = options;
  return useAction<SubmissionDetail, TVars>(fn, {
    ...rest,
    onSuccess: (detail, ...args) => {
      client.setQueryData(keys.submission(id), detail);
      void client.invalidateQueries({ queryKey: keys.submissionEvents(id) });
      void client.invalidateQueries({ queryKey: keys.brokerReply(id) });
      void client.invalidateQueries({ queryKey: keys.policyPreview(id) });
      return onSuccess?.(detail, ...args);
    },
  });
}
