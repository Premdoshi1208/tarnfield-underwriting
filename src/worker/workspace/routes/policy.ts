import { Hono } from 'hono';
import type { PolicyStatusResponse, PolicySyncResponse } from '../../../shared/api';
import { ApiError } from '../errors';
import { requires, type HttpEnv } from '../http';
import { policyStatus, retryPolicy, searchPolicies } from '../policy';

export const policyRoutes = new Hono<HttpEnv>()
  .get('/', async (c) => c.json<PolicyStatusResponse>(await policyStatus(c.env.workspace)))
  .get('/lookup', async (c) => {
    const name = c.req.query('q')?.trim() ?? '';
    if (name.length < 2) throw new ApiError('invalid_request', 'Enter at least two letters of the insured name.', { q: 'Enter at least two letters.' });
    return c.json({ records: await searchPolicies(c.env.workspace, name) });
  })
  .post('/retry/:submissionId', requires('policy.sync'), async (c) =>
    c.json<PolicySyncResponse>(await retryPolicy(c.env.workspace, c.get('person'), c.req.param('submissionId'))));
