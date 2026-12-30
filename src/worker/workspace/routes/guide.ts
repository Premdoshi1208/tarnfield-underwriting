import { Hono } from 'hono';
import { GuideSearchRequest, PublishGuideRequest, type GuideResponse, type GuideSearchResponse, type GuideVersionResponse } from '../../../shared/api';
import { searchGuide } from '../guide-search';
import { publishGuide } from '../guides';
import { jsonBody, requires, type HttpEnv } from '../http';

export const guideRoutes = new Hono<HttpEnv>()
  .get('/', (c) => c.json<GuideResponse>(c.env.workspace.guides.overview(c.env.workspace.submissions.list())))
  .get('/versions/:version', (c) => c.json<GuideVersionResponse>({ version: c.env.workspace.guides.version(c.req.param('version')) }))
  .post('/versions', requires('guide.publish'), async (c) => {
    const { workspace } = c.env;
    publishGuide(workspace, c.get('person'), await jsonBody(c, PublishGuideRequest));
    return c.json<GuideResponse>(workspace.guides.overview(workspace.submissions.list()));
  })
  .post('/search', async (c) => c.json<GuideSearchResponse>(await searchGuide(c.env.workspace, (await jsonBody(c, GuideSearchRequest)).query)));
