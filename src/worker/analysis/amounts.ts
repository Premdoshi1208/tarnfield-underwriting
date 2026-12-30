/** Adding up figures, some of which may be missing or damaged. */

/** A figure that is not a number comes from a damaged cell. Read as unknown, it can never pass a limit by accident. */
export const knownFigure = (value: number | null): number | null => (value !== null && Number.isFinite(value) ? value : null);

/** Adds amounts without binary rounding residue, so a sum can be compared with a limit to the cent. */
export const addMoney = (amounts: readonly number[]): number => Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 100) / 100;

/** Sum of the amounts that are known. Null when none is. */
export function sumKnown(amounts: ReadonlyArray<number | null>): number | null {
  const known = amounts.map(knownFigure).filter((amount) => amount !== null);
  return known.length > 0 ? addMoney(known) : null;
}
