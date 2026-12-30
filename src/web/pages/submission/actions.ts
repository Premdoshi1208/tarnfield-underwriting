import type { RunResponse } from '../../../shared/api';
import type { RunMode, SubmissionDetail } from '../../../shared/domain';
import { api } from '../../lib/api';
import { keys, queryClient, useAction } from '../../lib/queries';

/** Starts preparation. The run appears immediately and then updates itself as agents finish. */
export function usePrepare(id: string) {
  return useAction((mode: RunMode) => api.post<RunResponse>(`/api/submissions/${id}/analyze`, { mode }), {
    onSuccess: ({ run }) => {
      queryClient.setQueryData<SubmissionDetail>(keys.submission(id), (prev) => (prev ? { ...prev, latestRun: run ?? prev.latestRun, summary: { ...prev.summary, status: 'processing' } } : prev));
    },
  });
}
