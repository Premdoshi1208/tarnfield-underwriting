/** What a visitor can change about the demo itself: who they act as, and which outages are simulated. */
import type { DemoState } from '../../shared/api';
import type { Person } from '../../shared/domain';
import { ROLE_LABEL } from '../../shared/people';
import type { WorkspaceContext } from './context';
import { humanActor } from './events';

export function switchPersona(workspace: WorkspaceContext, person: Person): void {
  if (workspace.state.value.personaId === person.id) return;
  workspace.sql.transaction(() => {
    workspace.state.update({ personaId: person.id });
    workspace.events.append({ type: 'persona.switched', actor: humanActor(person), summary: `The visitor now acts as ${person.name}, ${ROLE_LABEL[person.role]}.`, data: { personaId: person.id } });
  });
}

const POLICY_OUTAGE: Record<DemoState['policyOutage'], string> = {
  none: 'switched off the simulated policy system failure',
  next_request: 'set the policy system to reject the next request',
  all: 'switched on the simulated policy system outage',
};

/** Simulated failures change what the agents and the policy system answer, so the log says who switched them on and when. */
export async function setDemoControls(workspace: WorkspaceContext, person: Person, { aiOutage, policyOutage }: Partial<DemoState>): Promise<void> {
  const changed = (what: string, data: Partial<DemoState>) =>
    workspace.events.append({ type: 'demo.changed', actor: humanActor(person), summary: `${person.name} ${what}.`, data });
  if (aiOutage !== undefined && aiOutage !== workspace.state.value.demo.aiOutage) {
    workspace.sql.transaction(() => {
      workspace.state.update({ demo: { ...workspace.state.value.demo, aiOutage } });
      changed(aiOutage ? 'switched on the simulated AI outage' : 'switched off the simulated AI outage', { aiOutage });
    });
  }
  if (policyOutage !== undefined && policyOutage !== (await workspace.policy.failureMode())) {
    await workspace.policy.setFailureMode(policyOutage);
    changed(POLICY_OUTAGE[policyOutage], { policyOutage });
  }
}
