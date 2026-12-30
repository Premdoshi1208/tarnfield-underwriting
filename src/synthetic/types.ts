/**
 * Fictional submissions. A `Scenario` is the ground truth from which real PDF,
 * XLSX, CSV and email content is produced. The pipeline never sees a Scenario:
 * it only ever receives the generated files. `expected` is used by the
 * evaluation to score what the pipeline produced.
 */
import type { DecisionType, DocClass, FactKey, SubmissionStatus, SuggestedAction } from '../shared/domain';

export interface ScenarioLocation {
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  building: number;
  contents: number;
  businessIncome: number;
  /** As a broker would write it, e.g. "Masonry non-combustible". */
  construction: string;
  isoClass: 1 | 2 | 3 | 4 | 5 | 6;
  yearBuilt: number;
  roofYear?: number;
  stories: number;
  squareFeet: number;
  occupancy: string;
  /** Null leaves the cell blank in the schedule. */
  sprinklers: 'Yes' | 'No' | 'Partial' | null;
  alarm: 'Central station' | 'Local' | 'None' | null;
  coastMiles?: number;
  floodZone?: string;
}

export interface ScenarioClaim {
  number: string;
  /** ISO date. */
  date: string;
  line: 'Property' | 'General Liability' | 'Products' | 'Auto' | 'Equipment';
  description: string;
  paid: number;
  reserved: number;
  status: 'Open' | 'Closed';
}

export interface ScenarioLossRun {
  carrier: string;
  policyNumber: string;
  from: string;
  to: string;
  valuation: string;
  claims: ScenarioClaim[];
  /** Visual layout of the carrier report. */
  layout: 'ledger' | 'statement' | 'compact';
  /** Rasterized, image-only PDF that needs optical character recognition. Build-time seeds only. */
  scanned?: boolean;
  filename: string;
}

export type SupportingKind =
  | 'protection_certificate'
  | 'refrigeration_certificate'
  | 'risk_control_letter'
  | 'claim_status_letter'
  | 'operations_supplement'
  | 'dust_collection_report'
  | 'broker_of_record_letter'
  | 'valuation_memo';

export interface ScenarioSupporting {
  kind: SupportingKind;
  filename: string;
  title: string;
  issuer: string;
  /** ISO date. */
  date: string;
  /** Paragraphs and label/value pairs, rendered in order. */
  blocks: Array<{ type: 'paragraph'; text: string } | { type: 'fields'; rows: Array<[string, string]> } | { type: 'heading'; text: string }>;
}

export interface ScenarioEmail {
  subject: string;
  /** Plain text with line breaks. Never mention dates that go stale quickly. */
  body: string;
}

export interface ScenarioApplication {
  layout: 'tarnfield' | 'agency' | 'questionnaire';
  filename: string;
  /** Printed instead of the true figure, to create a genuine discrepancy. */
  printedTiv?: number;
  printedLocationCount?: number;
  printedInsuredName?: string;
  /** Labels left blank on the form. */
  blank?: FactKey[];
  signedDate: string | null;
  signedBy: string;
}

export interface ScenarioSchedule {
  format: 'xlsx' | 'csv' | 'pdf';
  layout: 'standard' | 'broker_columns' | 'compact';
  filename: string;
  /** Printed as the grand total instead of the true sum. */
  printedTotal?: number;
}

export interface ScenarioReply {
  body: string;
  /** Documents the simulated broker attaches. */
  lossRuns?: ScenarioLossRun[];
  supporting?: ScenarioSupporting[];
  application?: ScenarioApplication;
  schedule?: ScenarioSchedule;
  /** Locations to print when the reply corrects the schedule or application. */
  locations?: ScenarioLocation[];
}

export interface ScenarioHistory {
  /** Business days before "now" and local time of day, e.g. { daysAgo: 2, time: "09:14" }. */
  received: { daysAgo: number; time: string };
  /** Status the seeded submission should be in when a reviewer arrives. */
  status: SubmissionStatus;
  assistantId: string | null;
  underwriterId: string | null;
  /** Hours of business time after receipt. */
  firstResponseAfterHours?: number;
  decision?: { type: DecisionType; by: string; afterHours: number; reason: string; overrideReason?: string; conditions?: string[] };
  /** Decisions that preceded the final one, e.g. a referral. */
  priorDecisions?: Array<{ type: DecisionType; by: string; afterHours: number; reason: string; overrideReason?: string }>;
  brokerRequestApprovedAfterHours?: number;
  notes?: Array<{ by: string; afterHours: number; text: string }>;
}

export interface ScenarioExpectation {
  action: SuggestedAction;
  /** Issue codes that must be detected. */
  issueCodes: string[];
  /** Rule ids that must be triggered. */
  rulesTriggered: string[];
  /** Total insured value the analysis should settle on. */
  tiv: number | null;
  locationCount: number;
  claimCount: number;
  /** Values to compare with extracted facts. Dates in ISO form, money as numbers. */
  facts: Partial<Record<FactKey, string | number | boolean | null>>;
  docClasses: DocClass[];
  /** Expected state after the simulated broker reply, when there is one. */
  afterReply?: { action: SuggestedAction; issueCodes: string[]; rulesTriggered: string[]; tiv: number | null };
}

export interface Scenario {
  /** Slug, e.g. "delmar-print-works". */
  id: string;
  /** Submission reference, e.g. "SUB-10482". */
  ref: string;
  /** Short label when this is one of the featured walkthrough cases. */
  featured?: string;
  insured: {
    legalName: string;
    street: string;
    city: string;
    state: string;
    zip: string;
    entity: string;
    yearEstablished: number;
    naics: string;
    industry: string;
    operations: string;
    revenue: number;
    payroll: number;
    employees: number;
    contact: string;
    contactTitle: string;
  };
  broker: { company: string; contact: string; email: string; city: string };
  coverage: {
    lines: string[];
    /** ISO date. */
    effective: string;
    expiration: string;
    valuation: string;
    deductible: number;
    glOccurrence: number;
    glAggregate: number;
    currentCarrier: string;
  };
  /** Class-specific answers printed on the application when present. */
  hazards?: Partial<Record<'refrigeration_protection' | 'insulated_panels' | 'dust_collection' | 'liquor_receipts_percent' | 'swimming_pools' | 'products_critical_use' | 'water_damage_remediation', string>>;
  locations: ScenarioLocation[];
  email: ScenarioEmail;
  application: ScenarioApplication | null;
  schedule: ScenarioSchedule | null;
  lossRuns: ScenarioLossRun[];
  supporting: ScenarioSupporting[];
  reply?: ScenarioReply;
  history: ScenarioHistory;
  expected: ScenarioExpectation;
}

export interface GeneratedFile {
  filename: string;
  mime: string;
  bytes: Uint8Array;
  docClass: DocClass;
  /** Set when the file must be rasterized at build time. */
  scanned?: boolean;
}

export interface GeneratedPackage {
  scenarioId: string;
  email: { from: string; fromName: string; company: string; to: string; subject: string; body: string };
  files: GeneratedFile[];
}

export type TemplateId = 'complete' | 'missing_losses' | 'value_mismatch' | 'senior_authority' | 'outside_appetite' | 'open_claim';

export const TEMPLATE_LABEL: Record<TemplateId, string> = {
  complete: 'Complete submission',
  missing_losses: 'Missing loss history',
  value_mismatch: 'Values that do not reconcile',
  senior_authority: 'Above underwriter authority',
  outside_appetite: 'Outside appetite',
  open_claim: 'Open claim',
};
