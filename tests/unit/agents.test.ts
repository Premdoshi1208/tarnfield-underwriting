import { describe, expect, it } from 'vitest';
import type { AgentId, FactCorrection, IssueResolution } from '../../src/shared/domain';
import { diffAnalyses, findDuplicates } from '../../src/worker/analysis';
import { fails, filesOf, NOW, prepare, scenarioNamed, textFile } from './agents-fixtures';

const ORDER: AgentId[] = ['intake', 'extraction', 'reconciliation', 'appetite', 'briefing', 'broker', 'verification'];

describe('seven-agent pipeline and orchestrator', () => {
  it('runs the seven agents in order, tracks model and tool calls, and skips broker drafting when nothing is open', async () => {
    const complete = await prepare('SUB-10482');
    expect(complete.run.status).toBe('complete');
    expect(complete.run.steps.map((step) => step.agent)).toEqual(ORDER);
    expect(complete.run.steps.find((step) => step.agent === 'broker')?.status).toBe('skipped');
    expect(complete.analysis.status).toBe('complete');
    expect(complete.analysis.recommendation?.action).toBe('quote_review');
    expect(complete.analysis.brokerDraft).toBeNull();
    expect(complete.progress.length).toBeGreaterThanOrEqual(ORDER.length);

    const stepCalls = complete.run.steps.reduce((sum, step) => sum + step.modelCalls.length, 0);
    const stepTools = complete.run.steps.reduce((sum, step) => sum + step.toolCalls.length, 0);
    expect(complete.run.totals.modelCalls).toBe(stepCalls);
    expect(complete.run.totals.toolCalls).toBe(stepTools);
    expect(complete.run.totals.neurons).toBeGreaterThan(0);
  });

  it('classifies attachments, reads facts from the email, and flags embedded instructions during intake', async () => {
    const attacked = await prepare('SUB-10473');
    const emailDoc = attacked.files.find((doc) => doc.record.kind === 'email');
    const emailClass = emailDoc ? attacked.classifications[emailDoc.record.id] : undefined;
    expect(emailClass?.docClass).toBe('broker_correspondence');
    expect(emailClass?.method).toBe('heuristic');

    const issues = attacked.analysis.issues.map((issue) => issue.code);
    expect(issues).toContain('embedded_instructions');
    expect(attacked.analysis.recommendation?.action).toBe('consider_referral');
  });

  it('extracts application facts, schedules and loss runs, and searches supporting files for missing facts', async () => {
    const ridgeway = await prepare('SUB-10476');
    const { analysis } = ridgeway;
    expect(analysis.totals.declaredTiv).toBe(18_900_000);
    expect(analysis.totals.scheduleTiv).toBe(22_200_000);
    expect(analysis.totals.tiv).toBe(22_200_000);
    expect(analysis.locations).toHaveLength(4);
    expect(analysis.losses.claims).toHaveLength(2);
    expect(analysis.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['tiv_mismatch', 'location_count_mismatch']),
    );

    const orrin = await prepare('SUB-10479', { withReply: true });
    expect(orrin.analysis.losses.periods.length).toBeGreaterThanOrEqual(2);
    expect(orrin.analysis.issues.filter((issue) => issue.status === 'open')).toHaveLength(0);
    expect(orrin.analysis.recommendation?.action).toBe('quote_review');
  });

  it('applies human corrections and keeps location and claim identifiers stable across versions', async () => {
    const first = await prepare('SUB-10476');
    const firstAnalysis = first.analysis;
    const claimId = firstAnalysis.losses.claims[0]!.id;

    const corrections: FactCorrection[] = [
      {
        id: 'corr-1',
        factId: 'declared_tiv',
        previousValue: 18_900_000,
        previousDisplay: '$18,900,000',
        newValue: 22_200_000,
        newDisplay: '$22,200,000',
        reason: 'Broker confirmed the schedule total is authoritative.',
        by: 'priya.raman',
        byName: 'Priya Raman',
        at: '2026-12-29T10:00:00.000Z',
      },
      {
        id: 'corr-2',
        factId: 'declared_location_count',
        previousValue: 3,
        previousDisplay: '3',
        newValue: 4,
        newDisplay: '4',
        reason: 'Broker confirmed the Turlock cold annex is the fourth location.',
        by: 'priya.raman',
        byName: 'Priya Raman',
        at: '2026-12-29T10:01:00.000Z',
      },
    ];

    const second = await prepare('SUB-10476', { earlier: [firstAnalysis], corrections });
    const secondAnalysis = second.analysis;
    expect(secondAnalysis.locations.map((loc) => loc.id)).toEqual(firstAnalysis.locations.map((loc) => loc.id));
    expect(secondAnalysis.losses.claims[0]!.id).toBe(claimId);
    expect(secondAnalysis.facts.find((fact) => fact.key === 'declared_tiv')?.status).toBe('corrected');
    expect(secondAnalysis.issues.filter((issue) => issue.status === 'open').map((issue) => issue.code)).not.toContain('tiv_mismatch');
    expect(secondAnalysis.issues.filter((issue) => issue.status === 'open').map((issue) => issue.code)).not.toContain('location_count_mismatch');

    const diff = diffAnalyses(firstAnalysis, secondAnalysis, { documents: second.files.map((f) => f.record), corrections });
    expect(diff.issuesResolved.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['tiv_mismatch', 'location_count_mismatch']),
    );
  });

  it('detects duplicate submissions and resolves them when a signed broker of record letter arrives', async () => {
    const rival = scenarioNamed('SUB-10484');
    const findSimilar = async (query: { insured: string; addresses: string[]; effectiveDate: string | null; docHashes: string[] }) =>
      findDuplicates(query, [
        {
          submissionId: rival.ref,
          insured: rival.insured.legalName,
          broker: rival.broker.company,
          addresses: rival.locations.map((loc) => `${loc.street}, ${loc.city}, ${loc.state} ${loc.zip}`),
          effectiveDate: rival.coverage.effective,
          docHashes: [],
        },
      ]);
    const before = await prepare('SUB-10465', { findSimilar });
    expect(before.analysis.duplicates).toHaveLength(1);
    expect(before.analysis.issues.filter((issue) => issue.status === 'open').map((issue) => issue.code)).toContain('duplicate_submission');

    const after = await prepare('SUB-10465', { findSimilar, withReply: true });
    expect(after.analysis.issues.filter((issue) => issue.status === 'open').map((issue) => issue.code)).not.toContain('duplicate_submission');
    expect(after.analysis.recommendation?.action).toBe('quote_review');
  });

  it('evaluates deterministic and judgment appetite rules, and enforces policy action when the model proposes an optimistic action', async () => {
    const optimistic = await prepare('SUB-10479', {
      models: {
        generate: {
          Write: (careful) => ({ ...(careful as Record<string, unknown>), action: 'quote_review' }),
        },
      },
    });
    const rec = optimistic.analysis.recommendation!;
    expect(rec.modelAction).toBe('quote_review');
    expect(rec.policyAction).toBe('request_information');
    expect(rec.action).toBe('request_information');
    expect(rec.modelAgreed).toBe(false);
  });

  it('repairs unsupported briefing statements and falls back to plain words when a broker draft leaks internal terms', async () => {
    let attempts = 0;
    const repaired = await prepare('SUB-10479', {
      models: {
        generate: {
          Write: (careful) => {
            attempts += 1;
            if (attempts > 1) return careful;
            const draft = careful as Record<string, unknown>;
            return {
              ...draft,
              concerns: [{ text: 'The total insured value is $99,000,000 across nine states.', cites: ['T:tiv'] }],
            };
          },
          'Draft the request': (careful) => ({
            ...(careful as Record<string, unknown>),
            intro: 'Our senior underwriter appetite guidelines require referral before we decline.',
          }),
        },
      },
    });
    expect(attempts).toBe(2);
    expect(repaired.analysis.verification!.repairRounds).toBe(1);
    expect(repaired.analysis.brokerDraft!.body).not.toMatch(/senior underwriter|appetite|guidelines/i);
  });

  it('degrades gracefully when all AI models are unavailable, preserving deterministic extraction, rules and standard broker text', async () => {
    const outage = await prepare('SUB-10476', {
      models: { before: fails('outage') },
    });
    expect(outage.run.status).toBe('partial');
    const { analysis } = outage;
    expect(analysis.status).toBe('partial');
    expect(analysis.totals.tiv).toBe(22_200_000);
    expect(analysis.locations).toHaveLength(4);
    expect(analysis.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['tiv_mismatch', 'location_count_mismatch', 'rules_not_checked']),
    );
    expect(analysis.rules.filter((rule) => rule.isUnchecked).length).toBeGreaterThanOrEqual(5);
    expect(analysis.brokerDraft?.generatedBy).toBe('standard_text');
    expect(analysis.brokerDraft?.model).toBeNull();
  });

  it('respects accepted issues across reruns when the underlying facts are unchanged', async () => {
    const scenario = scenarioNamed('SUB-10476');
    const files = await filesOf(scenario);
    const extra = await textFile('Note.txt', 'Additional broker note confirming current schedule.', 'supporting');
    const acceptedIssues: Record<string, IssueResolution> = {
      tiv_mismatch: {
        how: 'accepted',
        by: 'daniel.okafor',
        byName: 'Daniel Okafor',
        at: NOW.toISOString(),
        note: 'Confirmed with the broker that the schedule total governs.',
      },
    };
    const result = await prepare(scenario, { files: [...files, extra], acceptedIssues });
    const issue = result.analysis.issues.find((item) => item.id === 'tiv_mismatch');
    expect(issue?.status).toBe('accepted');
  });
});
