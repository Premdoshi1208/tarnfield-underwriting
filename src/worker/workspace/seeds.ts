/**
 * The synthetic history every workspace starts from.
 *
 * Seed files are static and shared by all visitors. This class reads them,
 * moves their timestamps to the day the workspace was created and links their
 * audit events. It never writes.
 */
import type { AuditEvent, Decision, PolicySyncAttempt, SubmissionSummary, Task } from '../../shared/domain';
import type { SeedCase, SeedEvent, SeedIndex } from '../../shared/seed';
import type { OtherSubmission } from '../analysis';
import type { AssetReader } from './assets';
import { chainSeedEvents } from './events';
import { deriveAgain } from './seed-derived';
import { similarityProfile } from './similar';
import { createTimeShift, shiftTimestamps, type TimeShift } from './time-shift';

const CACHED_CASES = 6;
const PARALLEL_READS = 6;

/** What is needed from every case at once. Reading all case files is slow, so callers keep the result. */
export interface SeedSurvey {
  chain: AuditEvent[];
  tasks: Task[];
  decisions: Decision[];
  policyAttempts: PolicySyncAttempt[];
  profiles: OtherSubmission[];
  /** Submission id by document id. */
  documents: Record<string, string>;
}

export class SeedHistory {
  private readonly summaries: Map<string, SubmissionSummary>;
  private readonly cases = new Map<string, Promise<SeedCase>>();
  private surveyed: Promise<SeedSurvey> | null = null;

  private constructor(private readonly assets: AssetReader, private readonly shift: TimeShift, readonly index: SeedIndex) {
    this.summaries = new Map(index.summaries.map((summary) => [summary.id, summary]));
  }

  static async load(assets: AssetReader, createdAt: Date): Promise<SeedHistory> {
    const index = await assets.json<SeedIndex>('/seed/index.json');
    const shift = createTimeShift(index.anchor, createdAt, lastActivity(index));
    return new SeedHistory(assets, shift, shiftTimestamps(index, shift));
  }

  summary(id: string): SubmissionSummary | null {
    return this.summaries.get(id) ?? null;
  }

  /** The most recently used cases stay in memory. */
  case(id: string): Promise<SeedCase> {
    const loading = this.cases.get(id) ?? this.read(id);
    this.cases.delete(id);
    this.cases.set(id, loading);
    const [oldest] = this.cases.keys();
    if (this.cases.size > CACHED_CASES && oldest !== undefined) this.cases.delete(oldest);
    loading.catch(() => this.cases.delete(id));
    return loading;
  }

  survey(): Promise<SeedSurvey> {
    this.surveyed ??= this.readAll().catch((error: unknown) => {
      this.surveyed = null;
      throw error;
    });
    return this.surveyed;
  }

  private async read(id: string): Promise<SeedCase> {
    const { parsed, ...workflow } = await this.assets.json<SeedCase>(`/seed/cases/${id}.json`);
    // Parsed documents are content, not workflow. A date printed in a spreadsheet must stay as printed.
    return { ...deriveAgain(workflow, shiftTimestamps(workflow, this.shift)), parsed };
  }

  private async readAll(): Promise<SeedSurvey> {
    const survey: Omit<SeedSurvey, 'chain'> = { tasks: [], decisions: [], policyAttempts: [], profiles: [], documents: {} };
    const events: SeedEvent[] = [];
    const ids = [...this.summaries.keys()];
    // In batches, so that only a few parsed case files are in memory at any time.
    for (let start = 0; start < ids.length; start += PARALLEL_READS) {
      for (const seed of await Promise.all(ids.slice(start, start + PARALLEL_READS).map((id) => this.read(id)))) {
        events.push(...seed.events);
        survey.tasks.push(...seed.tasks);
        survey.decisions.push(...seed.decisions);
        survey.policyAttempts.push(...(seed.policyAttempts ?? []));
        survey.profiles.push(similarityProfile(seed.summary, seed.analyses.at(-1) ?? null, seed.documents));
        for (const document of seed.documents) survey.documents[document.id] = seed.summary.id;
      }
    }
    return { ...survey, chain: chainSeedEvents(events) };
  }
}

/** The latest moment in the index that lies before the anchor. Due dates lie after it and do not count. */
function lastActivity(index: SeedIndex): string {
  const moments = index.summaries.flatMap((s) => [s.receivedAt, s.updatedAt, s.firstResponseAt, s.decidedAt]);
  const past = moments.filter((at): at is string => at !== null && Date.parse(at) <= Date.parse(index.anchor));
  return past.sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1) ?? index.anchor;
}
