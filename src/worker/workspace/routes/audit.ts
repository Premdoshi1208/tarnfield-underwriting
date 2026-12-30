/** The activity log and the lists that can be downloaded. */
import { Hono } from 'hono';
import { z } from 'zod';
import type { AuditEventsResponse, AuditVerifyResponse, DecisionsResponse } from '../../../shared/api';
import { decisionRows, listEvents, verifyTrail } from '../audit';
import { csvExport } from '../exports';
import { checked, fileResponse, requires, type HttpEnv } from '../http';

/** A calendar day, or an exact time in UTC, written like the times in the log because the two are compared as text. */
const Moment = z.union([z.iso.date(), z.iso.datetime().transform((time) => new Date(time).toISOString())]);

const EventQuery = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.string().max(40).optional(),
  actor: z.string().max(120).optional(),
  submission: z.string().max(40).optional(),
  from: Moment.optional(),
  to: Moment.optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const auditRoutes = new Hono<HttpEnv>()
  .get('/audit/events', async (c) => {
    const { q, submission, limit, offset, ...filter } = checked(EventQuery, c.req.query());
    return c.json<AuditEventsResponse>(await listEvents(c.env.workspace, { ...filter, text: q, submissionId: submission }, { limit, offset }));
  })
  .get('/audit/verify', async (c) => c.json<AuditVerifyResponse>(await verifyTrail(c.env.workspace)))
  .get('/decisions', async (c) => c.json<DecisionsResponse>({ decisions: await decisionRows(c.env.workspace) }))
  .get('/audit/events.csv', requires('audit.export'), async (c) => fileResponse(await csvExport(c.env.workspace, c.get('person'), 'events')))
  .get('/submissions.csv', requires('audit.export'), async (c) => fileResponse(await csvExport(c.env.workspace, c.get('person'), 'submissions')))
  .get('/decisions.csv', requires('audit.export'), async (c) => fileResponse(await csvExport(c.env.workspace, c.get('person'), 'decisions')));
