/**
 * The ten checks of the public address, by a visitor who has never been there.
 *
 *   BASE_URL=https://… npx playwright test --project public
 *
 * Everything is made on the spot, so the agents work with live model calls. The two runs use about 300 of the day's neurons.
 */
import type { SubmissionDetail } from '../../src/shared/domain';
import { expect, test, type App } from './app';

test.describe.configure({ mode: 'serial', timeout: 240_000 });

async function detailOf(app: App, id: string): Promise<SubmissionDetail> {
  const { status, body } = await app.call('GET', `/api/submissions/${id}`);
  expect(status).toBe(200);
  return body as unknown as SubmissionDetail;
}

/** Receives a submission nobody has seen and waits until it is prepared. */
async function receive(app: App, template: string): Promise<string> {
  const { page } = app;
  await app.open('/inbox');
  await page.getByTestId('new-submission').first().click();
  await page.getByTestId(`template-${template}`).click();
  await page.getByTestId('generate').click();
  await expect(page).toHaveURL(/\/submissions\/SUB-\d+/);
  await expect(page.getByTestId('run-timeline')).toBeVisible();
  await app.prepared(1);
  return /SUB-\d+/.exec(page.url())![0];
}

/** Fails unless every model call of the latest run was made just now. */
async function expectLiveRun(app: App, id: string): Promise<void> {
  const { latestRun } = await detailOf(app, id);
  expect(latestRun).toMatchObject({ status: 'complete', mode: 'live' });
  const calls = latestRun!.steps.flatMap((step) => step.modelCalls);
  expect(calls.length).toBeGreaterThan(5);
  expect(calls.filter((call) => call.mode !== 'live' || !call.model.startsWith('@cf/'))).toEqual([]);
  expect(latestRun!.totals).toMatchObject({ cachedCalls: 0 });
  expect(latestRun!.totals.neurons).toBeGreaterThan(0);
  const { totals, durationMs } = latestRun!;
  console.log(`${id} v${latestRun!.analysisVersion}: ${(durationMs! / 1000).toFixed(1)} s, ${totals.modelCalls} model calls, ${totals.toolCalls} tool calls, ${totals.neurons.toFixed(1)} neurons, ${[...new Set(calls.map((call) => call.model))].join(', ')}`);
}

test('a stranger can use it, and the work is real and lasting', async ({ app, page, context, browser, baseURL, request }) => {
  await test.step('the address answers over HTTPS, without a sign-in', async () => {
    expect(baseURL).toMatch(/^https:\/\//);
    const response = await request.get('/');
    expect(response.status()).toBe(200);
    expect(response.url()).toBe(new URL('/', baseURL).href);
    expect(await response.text()).toContain('<title>Tarnfield');
    expect(await context.cookies()).toEqual([]);
  });

  await test.step('everything the page needs is loaded', async () => {
    await app.open('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('14px "Geist Variable"', 'Tarnfield'); })).toBe(true);
    expect((await context.cookies()).map(({ name, httpOnly, secure }) => ({ name, httpOnly, secure }))).toEqual([{ name: 'tarnfield_workspace', httpOnly: true, secure: true }]);
  });

  const id = await test.step('the agents prepare a submission nobody has seen, live', () => receive(app, 'complete'));
  await expectLiveRun(app, id);
  await expect(page.getByTestId('suggested-action')).toHaveText('Proceed to quote review');

  await test.step('a value leads to its place in the document', async () => {
    await app.tab('Details');
    await page.locator('[data-fact=effective_date]').getByRole('button').first().click();
    await expect(page.getByTestId('evidence-highlight').first()).toBeVisible();
    await page.goto(`/submissions/${id}?tab=details&part=locations`);
    await page.getByTestId('location-row').first().getByRole('button').first().click();
    await expect(page.getByTestId('sheet-view').getByTestId('evidence-highlight')).toBeVisible();
  });

  await test.step('an assistant cannot decide, an underwriter can', async () => {
    await app.tab('Decision');
    await expect(page.getByTestId('decide-quote')).toHaveCount(0);
    await app.actAs('underwriter');
    await app.decide('quote', { reason: 'Complete file inside the guide. Losses are light and the values agree across the documents.' });
    await expect(page.getByTestId('decision-record').first()).toContainText('Quoted by Daniel Okafor');
  });

  await test.step('the record can be exported and its log holds', async () => {
    const report = await app.downloaded(() => page.getByTestId('export-pdf').click());
    expect(report.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const record = JSON.parse((await app.downloaded(() => page.getByTestId('export-json').click())).bytes.toString('utf8')) as { decisions: unknown[]; events: unknown[] };
    expect(record.decisions).toHaveLength(1);
    await page.goto('/audit');
    await page.getByTestId('verify-chain').click();
    await expect(page.getByTestId('integrity')).toContainText(/The log is intact.*[\d,]+ events.*checked.*Nothing was changed or removed\./);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const events = await app.downloaded(() => page.getByRole('menuitem', { name: 'Audit events (CSV)' }).click());
    expect(events.bytes.toString('utf8')).toContain(id);
  });

  await test.step('the policy system receives it once', async () => {
    await page.goto(`/submissions/${id}?tab=decision`);
    await page.getByTestId('open-sync').click();
    await page.getByTestId('confirm-sync').click();
    await expect(page.getByTestId('policy-panel')).toContainText('In the policy system');
  });

  await test.step('it is still there after a reload, and only for this visitor', async () => {
    await page.reload();
    await expect(page.getByTestId('decision-record').first()).toContainText('Quoted by Daniel Okafor');
    const other = await browser.newContext({ baseURL: baseURL! });
    const stranger = await other.newPage();
    await stranger.goto(`/submissions/${id}`);
    await expect(stranger.getByText(`${id} is not in this workspace`)).toBeVisible();
    await other.close();
  });
});

test('a missing document is asked for, arrives, and changes the suggestion', async ({ app, page }) => {
  const id = await receive(app, 'missing_losses');
  await expectLiveRun(app, id);
  await expect(page.getByTestId('suggested-action')).toHaveText('Request information');
  await app.tab('Broker');
  await expect(page.getByTestId('broker-body')).toHaveValue(/loss run/i);
  await page.getByTestId('approve-request').click();
  await expect(page.locator('[data-testid=message][data-direction=outbound]')).toContainText('Recorded as sent');
  await page.getByTestId('receive-reply').click();
  await app.prepared(2);
  await expectLiveRun(app, id);
  await app.tab('What changed');
  await expect(page.getByTestId('change-headline')).toContainText('Proceed to quote review');
});
