/** Every route of a workspace, as listed at the end of `shared/api.ts`. */
import { Hono } from 'hono';
import { ApiError } from '../errors';
import { answerError, identify, type HttpEnv } from '../http';
import { auditRoutes } from './audit';
import { documentRoutes } from './documents';
import { guideRoutes } from './guide';
import { policyRoutes } from './policy';
import { submissionRoutes } from './submissions';
import { workspaceRoutes } from './workspace';

export const api = new Hono<HttpEnv>().basePath('/api');

api.use(identify);
api.route('/', workspaceRoutes);
api.route('/', auditRoutes);
api.route('/submissions', submissionRoutes);
api.route('/documents', documentRoutes);
api.route('/guide', guideRoutes);
api.route('/policy', policyRoutes);
api.notFound(() => new ApiError('not_found', 'This address does not exist.').toResponse());
api.onError(answerError);
