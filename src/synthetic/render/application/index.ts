import { formatDate } from '../../../shared/format';
import type { Scenario, ScenarioApplication, ScenarioLocation } from '../../types';
import { renderAgencyForm } from './agency';
import { applicationAnswers } from './answers';
import type { ApplicationAnswers } from './answers';
import { renderQuestionnaire } from './questionnaire';
import { renderTarnfieldForm } from './tarnfield';

export interface ApplicationForm {
  answers: ApplicationAnswers;
  /** ISO date stored in the file properties. */
  date: string;
  /** True when it replaces an application sent earlier. */
  revised: boolean;
}

/** Each layout writes dates its own way, as real forms do. */
const DATE_STYLE: Record<ScenarioApplication['layout'], (isoDate: string) => string> = {
  tarnfield: (isoDate) => formatDate(isoDate, 'numeric'),
  agency: (isoDate) => formatDate(isoDate, 'short'),
  questionnaire: (isoDate) => formatDate(isoDate, 'long'),
};

export function renderApplication(
  scenario: Scenario,
  application: ScenarioApplication,
  options: { locations: readonly ScenarioLocation[]; date: string; revised: boolean },
): Promise<Uint8Array> {
  const answers = applicationAnswers(scenario, application, options.locations, DATE_STYLE[application.layout]);
  const form: ApplicationForm = { answers, date: options.date, revised: options.revised };
  switch (application.layout) {
    case 'tarnfield': return renderTarnfieldForm(form);
    case 'agency': return renderAgencyForm(form, scenario.broker.company);
    case 'questionnaire': return renderQuestionnaire(form);
  }
}
