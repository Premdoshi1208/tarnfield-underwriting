/** What corrections and accepted items share: both settle something in the version of the analysis that a person has read. */
import { useState } from 'react';
import type { SubmissionDetail } from '../../../shared/domain';
import { api, ApiError, errorMessage, isRefusal } from '../../lib/api';
import { keys, queryClient, useSubmissionAction } from '../../lib/queries';

export interface ReviewedChange {
  /** What the person decides on: the file as it was when the dialog opened, or its newest state once the server has turned the change down. */
  file: SubmissionDetail;
  isRefreshed: boolean;
  /** By field. What belongs to no field is under `form`. */
  errors: Record<string, string>;
  setErrors: (errors: Record<string, string>) => void;
  send: (change: Record<string, string>) => void;
  isPending: boolean;
}

export function useReviewedChange(detail: SubmissionDetail, path: string, options: { success: string; onSuccess: () => void }): ReviewedChange {
  const { id } = detail.summary;
  const [opened] = useState(detail);
  const [isRefreshed, setRefreshed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const file = isRefreshed ? detail : opened;
  const { mutate, isPending } = useSubmissionAction(
    id,
    (change: Record<string, string>) => api.post<SubmissionDetail>(`/api/submissions/${id}/${path}`, { ...change, analysisVersion: file.analysis!.version }),
    {
      ...options,
      onError: async (error) => {
        if (error instanceof ApiError && Object.keys(error.fields).length > 0) return setErrors(error.fields);
        if (!isRefusal(error)) return setErrors({ form: errorMessage(error) });
        await queryClient.refetchQueries({ queryKey: keys.submission(id), exact: true });
        setRefreshed(true);
        setErrors({ form: `${errorMessage(error)} This page has already been refreshed. What is on file now is shown below.` });
      },
    },
  );
  return { file, isRefreshed, errors, setErrors, send: mutate, isPending };
}
