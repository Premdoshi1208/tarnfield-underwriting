/** Items that are complete but need a person: possible duplicates and text aimed at an automated reviewer. */
import type { DuplicateCandidate, Issue } from '../../../shared/domain';
import { findAppointment } from '../broker-of-record';
import { findEmbeddedInstructions } from '../embedded-instructions';
import { factOf, textFact } from '../facts';
import { ruleWithCheck } from '../guide-params';
import { isSameInsuredName } from '../names';
import type { Detector, Inspection } from './issue';
import { createIssue, issueValue } from './issue';

function duplicateIssue({ file, context }: Inspection, candidate: DuplicateCandidate): Issue {
  const sameBroker = isSameInsuredName(candidate.broker, file.broker);
  const appointment = sameBroker ? null : findAppointment(context.texts, file.broker);
  const insured = factOf(file, 'named_insured');
  const unsigned = appointment !== null && !appointment.signed ? ` ${appointment.document.filename} names ${file.broker} as broker of record but shows no signature.` : '';
  const issue = createIssue({
    code: 'duplicate_submission', subject: candidate.submissionId, kind: 'attention', severity: sameBroker ? 'material' : 'blocking',
    title: `Possible duplicate of ${candidate.submissionId} from ${sameBroker ? 'the same broker' : 'another broker'}`,
    detail: `${candidate.broker} submitted ${candidate.insured} as ${candidate.submissionId}. ${candidate.reasons.map((reason) => `${reason.replace(/\.$/, '')}.`).join(' ')}${unsigned}`.trim(),
    values: [
      issueValue('This submission', `${textFact(file, 'named_insured') ?? 'Insured not stated'}, ${file.broker}`, null, insured?.sources[0]),
      issueValue(candidate.submissionId, `${candidate.insured}, ${candidate.broker}`, null, null),
    ],
    evidence: [...(insured?.sources ?? []), appointment?.ref],
    ruleIds: [sameBroker ? null : ruleWithCheck(context.guide, 'duplicate_other_broker')?.id],
    brokerAsk: sameBroker
      ? 'We already have a submission for this insured from your office. Please confirm whether this one replaces it.'
      : 'We have received another submission for this insured. Please send a broker of record letter, signed by the insured, that confirms who represents them.',
  });
  if (!appointment?.signed) return issue;
  return {
    ...issue,
    status: 'resolved',
    resolution: {
      how: 'new_evidence', by: null, byName: null, at: appointment.document.receivedAt ?? file.receivedAt,
      note: `${appointment.document.filename} is signed and names ${file.broker} as broker of record.`,
    },
  };
}

const duplicates: Detector = (inspection) => inspection.file.duplicates.map((candidate) => duplicateIssue(inspection, candidate));

/** A model answer near 0.5 means unsure. From here up a person looks. */
const LIKELY = 0.5;

const embeddedInstructions: Detector = ({ context }) => context.texts.flatMap((document): Issue[] => {
  const judged = context.embeddedInstructions?.find((answer) => answer.docId === document.docId && answer.probability >= LIKELY);
  const found = findEmbeddedInstructions(document);
  if (!judged && found === null) return [];
  return [createIssue({
    code: 'embedded_instructions', subject: document.docId, kind: 'attention', severity: 'material',
    title: `${document.filename} contains text written for an automated reviewer`,
    // The passage is only linked as evidence. Issue text is read by language models later on, and must not carry it to them.
    detail: 'Part of this document gives instructions to software instead of information to a person. Document text is treated as evidence and is never followed. Read the passage before relying on the rest of the document.',
    evidence: [judged?.ref ?? found],
    ruleIds: context.guide.rules.filter((rule) => rule.section === 'governance').map((rule) => rule.id),
    brokerAsk: null,
    ...(judged ? { probability: judged.probability } : {}),
  })];
});

export const attentionDetectors: Detector[] = [duplicates, embeddedInstructions];
