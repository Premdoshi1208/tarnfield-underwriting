import type { Person, Role } from './domain';

/** Illustrative authority levels. Documented as assumptions; Tarnfield would supply the real ones. */
export const AUTHORITY = {
  underwriter: 20_000_000,
  senior_underwriter: 60_000_000,
} as const;

/** Nine underwriting assistants and fourteen underwriters, matching the client's team size. All fictional. */
export const PEOPLE: Person[] = [
  { id: 'priya.raman', name: 'Priya Raman', role: 'assistant', title: 'Underwriting Assistant', initials: 'PR', authorityLimit: null, isPersona: true },
  { id: 'tom.alvarez', name: 'Tom Alvarez', role: 'assistant', title: 'Underwriting Assistant', initials: 'TA', authorityLimit: null },
  { id: 'grace.kim', name: 'Grace Kim', role: 'assistant', title: 'Underwriting Assistant', initials: 'GK', authorityLimit: null },
  { id: 'owen.bradley', name: 'Owen Bradley', role: 'assistant', title: 'Underwriting Assistant', initials: 'OB', authorityLimit: null },
  { id: 'nia.thompson', name: 'Nia Thompson', role: 'assistant', title: 'Underwriting Assistant', initials: 'NT', authorityLimit: null },
  { id: 'luis.ferrer', name: 'Luis Ferrer', role: 'assistant', title: 'Underwriting Assistant', initials: 'LF', authorityLimit: null },
  { id: 'hannah.cole', name: 'Hannah Cole', role: 'assistant', title: 'Underwriting Assistant', initials: 'HC', authorityLimit: null },
  { id: 'sam.whitaker', name: 'Sam Whitaker', role: 'assistant', title: 'Underwriting Assistant', initials: 'SW', authorityLimit: null },
  { id: 'mei.tanaka', name: 'Mei Tanaka', role: 'assistant', title: 'Underwriting Assistant', initials: 'MT', authorityLimit: null },

  { id: 'daniel.okafor', name: 'Daniel Okafor', role: 'underwriter', title: 'Underwriter', initials: 'DO', authorityLimit: AUTHORITY.underwriter, isPersona: true },
  { id: 'rachel.stein', name: 'Rachel Stein', role: 'underwriter', title: 'Underwriter', initials: 'RS', authorityLimit: AUTHORITY.underwriter },
  { id: 'marcus.bell', name: 'Marcus Bell', role: 'underwriter', title: 'Underwriter', initials: 'MB', authorityLimit: AUTHORITY.underwriter },
  { id: 'julia.navarro', name: 'Julia Navarro', role: 'underwriter', title: 'Underwriter', initials: 'JN', authorityLimit: AUTHORITY.underwriter },
  { id: 'kevin.drummond', name: 'Kevin Drummond', role: 'underwriter', title: 'Underwriter', initials: 'KD', authorityLimit: AUTHORITY.underwriter },
  { id: 'aisha.rahman', name: 'Aisha Rahman', role: 'underwriter', title: 'Underwriter', initials: 'AR', authorityLimit: AUTHORITY.underwriter },
  { id: 'peter.lindqvist', name: 'Peter Lindqvist', role: 'underwriter', title: 'Underwriter', initials: 'PL', authorityLimit: AUTHORITY.underwriter },
  { id: 'carla.mendes', name: 'Carla Mendes', role: 'underwriter', title: 'Underwriter', initials: 'CM', authorityLimit: AUTHORITY.underwriter },
  { id: 'andrew.cho', name: 'Andrew Cho', role: 'underwriter', title: 'Underwriter', initials: 'AC', authorityLimit: AUTHORITY.underwriter },
  { id: 'fiona.gallagher', name: 'Fiona Gallagher', role: 'underwriter', title: 'Underwriter', initials: 'FG', authorityLimit: AUTHORITY.underwriter },
  { id: 'ben.hartley', name: 'Ben Hartley', role: 'underwriter', title: 'Underwriter', initials: 'BH', authorityLimit: AUTHORITY.underwriter },

  { id: 'margaret.liang', name: 'Margaret Liang', role: 'senior_underwriter', title: 'Senior Underwriter', initials: 'ML', authorityLimit: AUTHORITY.senior_underwriter, isPersona: true },
  { id: 'robert.castellano', name: 'Robert Castellano', role: 'senior_underwriter', title: 'Senior Underwriter', initials: 'RC', authorityLimit: AUTHORITY.senior_underwriter },
  { id: 'ingrid.sorensen', name: 'Ingrid Sorensen', role: 'senior_underwriter', title: 'Senior Underwriter', initials: 'IS', authorityLimit: AUTHORITY.senior_underwriter },

  { id: 'elena.vasquez', name: 'Elena Vasquez', role: 'compliance', title: 'Compliance Officer', initials: 'EV', authorityLimit: null, isPersona: true },
];

const byId = new Map(PEOPLE.map((p) => [p.id, p]));

export const PERSONAS = PEOPLE.filter((p) => p.isPersona);
export const ASSISTANTS = PEOPLE.filter((p) => p.role === 'assistant');
export const UNDERWRITERS = PEOPLE.filter((p) => p.role === 'underwriter' || p.role === 'senior_underwriter');
export const DEFAULT_PERSONA_ID = 'priya.raman';

export function personById(id: string | null | undefined): Person | null {
  return id ? (byId.get(id) ?? null) : null;
}

export function personName(id: string | null | undefined, fallback = 'Unassigned'): string {
  return personById(id)?.name ?? fallback;
}

export const ROLE_LABEL: Record<Role, string> = {
  assistant: 'Underwriting Assistant',
  underwriter: 'Underwriter',
  senior_underwriter: 'Senior Underwriter',
  compliance: 'Compliance Officer',
};
