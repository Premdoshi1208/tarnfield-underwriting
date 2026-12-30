/**
 * The sibling modules that read files, call models or write PDFs. The pure
 * insurance logic in `analysis` has nothing to replace and is imported directly.
 *
 * `wiring.ts` connects the real ones and the tests connect fakes. All calls are
 * asynchronous, because the real modules are loaded when they are first used.
 */
import type { Message, ParsedDocument, RunMode } from '../../shared/domain';
import type { GeneratedPackage, Scenario, TemplateId } from '../../synthetic/types';
import type { AgentsModule, InferenceStore, ModelGateway, ParseInput, ParseResult, UsageLimits } from '../contracts';

export interface ModelAccess {
  mode: RunMode;
  /** Asked before every call, so that the simulated outage also affects a run that is under way. */
  isOutage: () => boolean;
}

export interface Modules {
  documents: {
    parseDocument(input: ParseInput): Promise<ParseResult>;
    parseEmail(message: Pick<Message, 'from' | 'to' | 'subject' | 'body' | 'at'>): Promise<ParsedDocument>;
  };
  agents: AgentsModule;
  ai: {
    open(access: ModelAccess): Promise<ModelGateway>;
    usage: InferenceStore['usage'];
    limits: UsageLimits;
    /** Deletes recorded answers that have been kept long enough. */
    forgetOldAnswers(): Promise<void>;
  };
  synthetic: {
    scenario(template: TemplateId | null): Promise<Scenario>;
    submission(scenario: Scenario): Promise<GeneratedPackage>;
    reply(scenario: Scenario): Promise<GeneratedPackage | null>;
  };
  /** Handed over whole. It writes PDF files, so it is only loaded for exports and figures. */
  reporting(): Promise<typeof import('../reporting')>;
}
