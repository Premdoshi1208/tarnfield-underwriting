/** Reads what the broker says about the business in a message. */
import type { FactKey } from '../../../shared/domain';
import type { ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import type { FieldGroup } from '../extraction/application-groups';
import { checkValues } from '../extraction/check-values';
import { readFields } from '../extraction/read-fields';
import type { Statement } from '../extraction/statement';

const MESSAGE: FieldGroup = {
  id: 'message',
  title: 'the request',
  instructions: `What a broker writes about a business that wants insurance. insured_name: name of that business. effective_date: day on which the new policy starts, with its year. total_insured_value: the amount for all locations together. locations: how many there are. each_occurrence and general_aggregate: liability limits in dollars. brokerage: company of the sender, without its town. broker_contact: person who sent the message. Copy each value exactly as printed, and use null for one that is not given.`,
  properties: {
    insured_name: 'named_insured', effective_date: 'effective_date', total_insured_value: 'declared_tiv', locations: 'declared_location_count',
    each_occurrence: 'gl_each_occurrence', general_aggregate: 'gl_general_aggregate', brokerage: 'broker_company', broker_contact: 'broker_contact',
  },
};

/** People use other words in a message than forms do. */
const WORDS_IN_MESSAGES: Partial<Record<FactKey, string[]>> = {
  effective_date: ['effective', 'inception', 'renewal', 'start', 'from', 'date'],
  declared_tiv: ['total insured value', 'insured value', 'values', 'tiv', 'total'],
  declared_location_count: ['location', 'site', 'premises', 'building', 'store', 'shop', 'plant', 'warehouse', 'facilit', 'hotel', 'restaurant', 'clinic', 'office', 'campus'],
  gl_each_occurrence: ['occurrence', 'liability', 'limit'],
  gl_general_aggregate: ['aggregate', 'liability', 'limit'],
};

export async function readEmail(document: CaseDocument, models: ModelGateway): Promise<Statement[]> {
  const statements = await readFields(document, MESSAGE, document.parsed.text, models, WORDS_IN_MESSAGES);
  return checkValues(document, statements, models);
}
