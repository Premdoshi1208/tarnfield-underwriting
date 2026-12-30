/** The workspace as a whole: the first page, the acting person, demo controls, tasks and figures. */
import { Hono } from 'hono';
import {
  DemoControlsRequest, PersonaRequest, type BootstrapResponse, type MetricsResponse, type SamplesResponse, type TasksResponse,
} from '../../../shared/api';
import { bootstrap } from '../bootstrap';
import { setDemoControls, switchPersona } from '../demo';
import { jsonBody, personaById, requires, type HttpEnv } from '../http';
import { samplePackages } from '../intake';
import { workspaceMetrics } from '../metrics';
import { allTasks } from '../tasks';
import { markViewed } from '../walkthrough';

export const workspaceRoutes = new Hono<HttpEnv>()
  .get('/bootstrap', async (c) => c.json<BootstrapResponse>(await bootstrap(c.env.workspace, c.get('person'))))

  .post('/persona', async (c) => {
    const person = personaById((await jsonBody(c, PersonaRequest)).personaId);
    switchPersona(c.env.workspace, person);
    return c.json<BootstrapResponse>(await bootstrap(c.env.workspace, person));
  })

  .post('/workspace/reset', requires('demo.control'), async (c) => {
    const next = await c.env.reset(c.get('person'));
    return c.json<BootstrapResponse>(await bootstrap(next, personaById(next.state.value.personaId)));
  })

  .post('/demo', requires('demo.control'), async (c) => {
    await setDemoControls(c.env.workspace, c.get('person'), await jsonBody(c, DemoControlsRequest));
    return c.json<BootstrapResponse>(await bootstrap(c.env.workspace, c.get('person')));
  })

  .post('/walkthrough/:step', async (c) => {
    markViewed(c.env.workspace, c.req.param('step'));
    return c.json<BootstrapResponse>(await bootstrap(c.env.workspace, c.get('person')));
  })

  .get('/tasks', (c) => {
    const { workspace } = c.env;
    const submissions = new Map(workspace.submissions.list().map((submission) => [submission.id, submission]));
    return c.json<TasksResponse>({ tasks: allTasks(workspace).map((task) => ({ ...task, submission: submissions.get(task.submissionId) ?? null })) });
  })

  .get('/metrics', async (c) => c.json<MetricsResponse>(await workspaceMetrics(c.env.workspace)))

  .get('/samples', async (c) => c.json<SamplesResponse>({ samples: await samplePackages(c.env.workspace) }));
