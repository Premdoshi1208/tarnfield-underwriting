import type { IssueResolution } from '../../../shared/domain';
import { formatDateTime } from '../../lib/time';

const HOW = { new_evidence: 'Resolved by new documents', correction: 'Corrected', accepted: 'Accepted' } as const;

/** "Accepted by Priya Raman, Dec 30, 9:12 AM. Confirmed by phone." */
export const resolutionNote = ({ how, byName, at, note }: IssueResolution): string => `${HOW[how]}${byName ? ` by ${byName}` : ''}, ${formatDateTime(at)}. ${note}`;
