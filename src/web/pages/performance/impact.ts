/** Impact estimate. Every input is an assumption the reader can change; nothing here is a measured saving. */
export interface ImpactInputs {
  submissionsPerMonth: number;
  assistants: number;
  underwriters: number;
  currentResponseDays: number;
  manualMinutes: number;
  assistedMinutes: number;
  hourlyCost: number;
  /** Share of submissions prepared with the agents, 0 to 100. */
  adoption: number;
}

/** Volume, headcount and response time come from the client brief. The rest are placeholders to replace. */
export const DEFAULT_INPUTS: ImpactInputs = {
  submissionsPerMonth: 1200,
  assistants: 9,
  underwriters: 14,
  currentResponseDays: 3,
  manualMinutes: 55,
  assistedMinutes: 20,
  hourlyCost: 42,
  adoption: 70,
};

const HOURS_PER_ASSISTANT = 140;

export interface ImpactResult {
  hoursNow: number;
  hoursWith: number;
  hoursReleased: number;
  monthlyValue: number;
  /** Share of assistant time that preparation uses, 0 to 1 and above. */
  loadNow: number;
  loadWith: number;
  hoursPerAssistant: number;
  submissionsPerUnderwriter: number;
}

export function estimateImpact(i: ImpactInputs): ImpactResult {
  const share = Math.min(100, Math.max(0, i.adoption)) / 100;
  const hoursNow = (i.submissionsPerMonth * i.manualMinutes) / 60;
  const blended = i.manualMinutes * (1 - share) + i.assistedMinutes * share;
  const hoursWith = (i.submissionsPerMonth * blended) / 60;
  const capacity = Math.max(1, i.assistants) * HOURS_PER_ASSISTANT;
  const hoursReleased = hoursNow - hoursWith;
  return { hoursNow, hoursWith, hoursReleased, monthlyValue: hoursReleased * i.hourlyCost, loadNow: hoursNow / capacity, loadWith: hoursWith / capacity, hoursPerAssistant: hoursReleased / Math.max(1, i.assistants), submissionsPerUnderwriter: i.submissionsPerMonth / Math.max(1, i.underwriters) };
}

export { HOURS_PER_ASSISTANT };
