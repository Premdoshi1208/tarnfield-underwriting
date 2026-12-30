/** Rows of tables keep their id from one version to the next, because corrections refer to it. */

interface Naming<Row, Known extends { id: string }> {
  /** "loc" for "loc-1" */
  prefix: string;
  /** Rows that already have an id. */
  known: Known[];
  isSame(known: NoInfer<Known>, row: NoInfer<Row>): boolean;
  /** Ids that people have corrected. An id is never given to another row, also when its own row is gone. */
  corrected: string[];
}

/** Each row that any version held, as the newest version with it held it. A version that could not read a table must not cost its rows their ids. */
export function rowsEverRead<Row extends { id: string }>(versions: Row[][]): Row[] {
  return [...new Map(versions.flat().map((row) => [row.id, row])).values()];
}

export function withRowIds<Row extends object, Known extends { id: string }>(rows: Row[], { prefix, known, isSame, corrected }: Naming<Row, Known>): Array<Row & { id: string }> {
  const free = [...known];
  const kept = rows.map((row) => {
    const position = free.findIndex((earlier) => isSame(earlier, row));
    return position < 0 ? null : free.splice(position, 1)[0]!.id;
  });
  const taken = new Set([...known.map(({ id }) => id), ...corrected]);
  let next = 1;
  const newId = (): string => {
    while (taken.has(`${prefix}-${next}`)) next += 1;
    taken.add(`${prefix}-${next}`);
    return `${prefix}-${next}`;
  };
  return rows.map((row, index) => ({ ...row, id: kept[index] ?? newId() }));
}
