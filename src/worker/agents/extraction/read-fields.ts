/** Asks the extraction model for one group of values and keeps those that are really in the document. */
import type { FactKey } from '../../../shared/domain';
import { EXTRACTION_MODEL } from '../../ai';
import type { ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import type { FieldGroup } from './application-groups';
import { fieldFor } from './application-groups';
import { FACTS } from './fact-catalog';
import { groundValue } from './ground-value';
import type { Statement } from './statement';

export async function readFields(document: CaseDocument, group: FieldGroup, state: string, models: ModelGateway, labels: Partial<Record<FactKey, string[]>> = {}): Promise<Statement[]> {
  const { value, record } = await models.extract({ purpose: `Read ${group.title} from ${document.record.filename}`, state, fields: { [group.id]: fieldFor(group) } });
  const answers = (value[group.id]?.value ?? {}) as Record<string, unknown>;
  const { model } = record;
  const method = model === EXTRACTION_MODEL ? 'extraction_model' : 'language_model';
  return Object.entries(group.properties).flatMap(([name, key]): Statement[] => {
    const grounded = groundValue(document, key, answers[name], labels[key] ?? FACTS[key].printedAs);
    return grounded ? [{ key, value: grounded.value, sources: [grounded.source], confidence: null, method, model }] : [];
  });
}
