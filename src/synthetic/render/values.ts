/** Figures and phrases derived from a scenario, shared by every renderer. */
import type { ScenarioClaim, ScenarioLocation } from '../types';

export const locationTotal = (location: ScenarioLocation): number => location.building + location.contents + location.businessIncome;

export const totalInsuredValue = (locations: readonly ScenarioLocation[]): number =>
  locations.reduce((total, location) => total + locationTotal(location), 0);

export const incurred = (claim: ScenarioClaim): number => claim.paid + claim.reserved;

export interface ClaimTotals { count: number; open: number; paid: number; reserved: number; incurred: number }

export function claimTotals(claims: readonly ScenarioClaim[]): ClaimTotals {
  const paid = claims.reduce((total, claim) => total + claim.paid, 0);
  const reserved = claims.reduce((total, claim) => total + claim.reserved, 0);
  return { count: claims.length, open: claims.filter((claim) => claim.status === 'Open').length, paid, reserved, incurred: paid + reserved };
}

export function addressLine(place: { street: string; city: string; state: string; zip: string }): string {
  return `${place.street}, ${place.city}, ${place.state} ${place.zip}`;
}

/** Same day, a number of years later. February 29 becomes March 1 in ordinary years. */
export function addYears(isoDate: string, years: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
}
