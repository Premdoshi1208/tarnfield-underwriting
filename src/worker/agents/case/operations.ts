/** What the business does, in the words of the documents. */
import type { SourceRef } from '../../../shared/domain';
import { isBlank } from '../../analysis/text';
import type { CaseFile } from '../../contracts';
import { oneLine, shorten } from '../run/prompt';
import type { CaseDocument } from './case-documents';

const MESSAGE_LENGTH = 1_000;

/** Without an application, the broker's message has to do. */
export function describeOperations({ facts, locations }: CaseFile, documents: CaseDocument[]): string {
  const valueOf = (key: string) => facts.find((fact) => fact.key === key)?.value;
  const [description, naics] = [valueOf('business_description'), valueOf('naics')];
  const message = documents.find(({ docClass }) => docClass === 'broker_correspondence');
  return [
    description ? `Description of operations: ${oneLine(String(description))}` : message ? `Message from the broker: ${shorten(oneLine(message.parsed.text), MESSAGE_LENGTH)}` : null,
    naics ? `NAICS code: ${String(naics)}` : null,
    occupancies(locations).length > 0 ? `Use of the buildings: ${occupancies(locations).join('; ')}` : null,
  ].filter(Boolean).join('\n');
}

export const occupancies = (locations: CaseFile['locations']): string[] => [...new Set(locations.flatMap(({ occupancy }) => (isBlank(occupancy) ? [] : [oneLine(occupancy!)])))];

export const occupancyRefs = (locations: CaseFile['locations']): SourceRef[] => locations.flatMap(({ sources }) => sources.occupancy ?? []);
