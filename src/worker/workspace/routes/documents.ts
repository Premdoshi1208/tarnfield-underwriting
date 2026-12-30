import { Hono } from 'hono';
import type { DocumentResponse } from '../../../shared/api';
import { findDocument, originalOf } from '../documents';
import { ApiError } from '../errors';
import { fileResponse, type HttpEnv } from '../http';

export const documentRoutes = new Hono<HttpEnv>()
  .get('/:id', async (c) => {
    const { document, file } = await findDocument(c.env.workspace, c.req.param('id'));
    const parsed = file.parsedDocument(document.id);
    if (!parsed) throw new ApiError('not_found', `The text of ${document.filename} is not available.`);
    return c.json<DocumentResponse>({ document, parsed });
  })
  .get('/:id/file', async (c) => {
    const original = originalOf(await findDocument(c.env.workspace, c.req.param('id')));
    return 'url' in original ? c.redirect(original.url) : fileResponse(original, 'inline');
  });
