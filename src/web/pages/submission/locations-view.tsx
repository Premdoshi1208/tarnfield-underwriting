import type { Analysis, LocationRow } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import { Callout, EmptyState } from '../../ui/feedback';
import { Table, TableCaption, TableWrap, Td, Th } from '../../ui/table';
import { locationCell, type LocationCell } from './correctable';
import { Sources } from './evidence';
import { TOTAL_ROW } from './issue-target';
import { locationName, locationValue, misprintedTotal } from './locations';
import { CorrectableValue, LinkedRow, SourceValue, type Corrections } from './table-value';

interface Column<Field extends LocationCell = LocationCell> {
  field: Field;
  header: string;
  figure?: boolean;
  /** Many schedules leave this out. The column then disappears, and a blank in it is no gap. */
  optional?: boolean;
}

const VALUES: Array<Column<'building' | 'contents' | 'businessIncome'>> = [
  { field: 'building', header: 'Building', figure: true },
  { field: 'contents', header: 'Contents', figure: true },
  { field: 'businessIncome', header: 'Business income', figure: true, optional: true },
];

const ATTRIBUTES: Column[] = [
  { field: 'construction', header: 'Construction' },
  { field: 'yearBuilt', header: 'Built', figure: true },
  { field: 'roofYear', header: 'Roof', figure: true, optional: true },
  { field: 'sprinklers', header: 'Sprinklers' },
  { field: 'alarm', header: 'Alarm', optional: true },
  { field: 'occupancy', header: 'Occupancy' },
  { field: 'coastMiles', header: 'Coast', figure: true, optional: true },
  { field: 'floodZone', header: 'Flood zone', optional: true },
];

export function LocationsView({ analysis, corrections }: { analysis: Analysis; corrections: Corrections }) {
  const { locations, totals } = analysis;
  if (locations.length === 0) return <EmptyState title="No schedule of values">No location rows were found in the documents.</EmptyState>;
  const difference = totals.scheduleTiv !== null && totals.declaredTiv !== null ? totals.scheduleTiv - totals.declaredTiv : 0;
  const isShown = ({ field, optional }: Column) => !optional || locations.some((row) => row[field] !== null);
  const [values, attributes] = [VALUES.filter(isShown), ATTRIBUTES.filter(isShown)];
  const withoutValue = locations.filter((row) => locationValue(row) === null);
  return (
    <div className="space-y-4">
      {Math.abs(difference) >= 1 ? (
        <Callout tone="warning" title={`The application and the schedule differ by ${formatMoney(Math.abs(difference))}`}>
          The application states {formatMoney(totals.declaredTiv)}. The schedule rows add up to {formatMoney(totals.scheduleTiv)}. The schedule sum is used below.
        </Callout>
      ) : null}
      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
        <TableWrap>
          <Table>
            <TableCaption>Insured locations and values. Select a value to see its spreadsheet cell.</TableCaption>
            <thead>
              <tr>
                <Th className="sticky left-0 z-10 bg-raised">Location</Th>
                {values.map((column) => <Heading key={column.field} {...column} />)}
                <Th align="right">Total</Th>
                {attributes.map((column) => <Heading key={column.field} {...column} />)}
              </tr>
            </thead>
            <tbody>
              {locations.map((row) => (
                <LinkedRow key={row.id} ids={[row.id]} data-testid="location-row">
                  <Td className="sticky left-0 z-10 max-w-52 bg-surface group-data-focused/row:bg-teal-tint">
                    <span className="block font-medium"><SourceValue source={row.sources.name} label={locationName(row)}>{locationName(row)}</SourceValue></span>
                    <span className="block truncate text-xs text-muted" title={row.address ?? undefined}>{[row.city, row.state].filter(Boolean).join(', ') || row.address}</span>
                  </Td>
                  {values.map((column) => <Cell key={column.field} row={row} column={column} corrections={corrections} />)}
                  <TotalCell row={row} />
                  {attributes.map((column) => <Cell key={column.field} row={row} column={column} corrections={corrections} />)}
                </LinkedRow>
              ))}
            </tbody>
            <tfoot>
              <LinkedRow ids={[TOTAL_ROW]} className="bg-raised font-semibold">
                <td className="sticky left-0 z-10 max-w-52 bg-raised px-3 py-2 group-data-focused/row:bg-teal-tint">
                  Total
                  {withoutValue.length > 0 ? <span className="block text-xs font-medium text-amber">Without {withoutValue.length === 1 ? locationName(withoutValue[0]!) : plural(withoutValue.length, 'location')}</span> : null}
                </td>
                {values.map(({ field }) => <td key={field} className="num px-3 py-2 text-right">{formatMoney(totals[field])}</td>)}
                <td className="num px-3 py-2 text-right" data-testid="schedule-total">{formatMoney(totals.scheduleTiv)}</td>
                <td colSpan={attributes.length} aria-hidden />
              </LinkedRow>
            </tfoot>
          </Table>
        </TableWrap>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">Totals are added in code from the schedule cells, not by a model.<Sources refs={totals.tivSource} label="Total insured value" withFile /></div>
    </div>
  );
}

const Heading = ({ header, figure }: Column) => <Th align={figure ? 'right' : 'left'} className="last:pr-8">{header}</Th>;

function Cell({ row, column: { field, figure, optional }, corrections }: { row: LocationRow; column: Column; corrections: Corrections }) {
  const target = locationCell(row, field);
  const text = field === 'sprinklers' ? target.display.replace(' sprinklered', '') : target.display;
  return (
    <Td align={figure ? 'right' : 'left'} className="group/cell max-w-48 last:pr-8">
      <CorrectableValue target={target} source={row.sources[field]} required={!optional} corrections={corrections}>{figure ? text : <span title={text}>{text}</span>}</CorrectableValue>
    </Td>
  );
}

/** A location without values is not worth $0. Nobody has said what it is worth. */
function TotalCell({ row }: { row: LocationRow }) {
  const value = locationValue(row);
  const misprint = misprintedTotal(row);
  return (
    <Td align="right" className="font-semibold">
      {value === null ? <span className="text-xs font-medium text-amber">Not provided</span> : <SourceValue source={row.sources.statedTotal} label={`Total, ${locationName(row)}`}>{formatMoney(value)}</SourceValue>}
      {misprint === null ? null : <span className="block text-2xs font-medium text-amber">Prints {formatMoney(misprint)}</span>}
    </Td>
  );
}
