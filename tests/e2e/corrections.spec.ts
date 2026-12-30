import type { AgentStep, SubmissionDetail } from '../../src/shared/domain';
import { expect, test } from './app';

test('a correction keeps the original and runs the checks again', async ({ app, page }) => {
  await app.openSubmission('SUB-10476', 'issues');
  const conflict = page.locator('[data-issue^=tiv_mismatch]');
  await conflict.getByRole('button', { name: 'Correct value' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('$18,900,000');
  await dialog.getByLabel('Corrected value').fill('$22,200,000');
  await dialog.getByRole('button', { name: 'Save correction' }).click();
  await expect(dialog).toContainText('Say where the corrected value comes from.');
  await dialog.getByLabel('Reason').fill('The broker confirmed by phone that Turlock was left out of the application.');
  await dialog.getByRole('button', { name: 'Save correction' }).click();
  await app.prepared(2);

  await expect(page.locator('[data-issue^=tiv_mismatch]')).toHaveCount(0);
  await app.tab('Details');
  const fact = page.locator('[data-fact=declared_tiv]');
  await expect(fact).toContainText('$22,200,000');
  await expect(fact).toContainText('$18,900,000');
  await expect(fact).toContainText('Priya Raman');
  await app.tab('Activity');
  await expect(page.getByText(/correct/i).first()).toBeVisible();
});

test('an open item can be accepted with a note', async ({ app, page }) => {
  await app.openSubmission('SUB-10479', 'issues');
  const issue = page.locator('[data-issue^=sprinkler_status_missing]').first();
  await issue.getByRole('button', { name: 'Accept with a note' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('The site survey from November shows full sprinkler coverage.');
  await page.getByRole('dialog').getByRole('button', { name: 'Accept item' }).click();
  await app.prepared(2);
  await app.tab('Issues');
  await page.getByRole('button', { name: /Settled/ }).click();
  await expect(page.getByText(/Accepted by Priya Raman/)).toBeVisible();
});

test.describe('when a colleague is faster', () => {
  test.use({ expectedFailures: /\/correct$/ });

  test('a correction is checked against what the person has read, and nothing typed is lost', async ({ app, page }) => {
    await app.openSubmission('SUB-10476', 'issues');
    await page.locator('[data-issue^=tiv_mismatch]').getByRole('button', { name: 'Correct value' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Corrected value').fill('$22,200,000');
    await dialog.getByLabel('Reason').fill('The broker confirmed the total of the schedule.');

    const colleague = await app.call('POST', '/api/submissions/SUB-10476/facts/declared_tiv/correct', { value: '$21,000,000', reason: 'Read from the signed copy.', analysisVersion: 1 });
    expect(colleague.status).toBe(200);
    await app.prepared(2);
    await expect(dialog.getByTestId('value-on-file')).toContainText('$18,900,000');

    await dialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Version 2 has replaced version 1');
    await expect(dialog.getByTestId('value-on-file')).toContainText('$21,000,000');
    await expect(dialog.getByTestId('value-on-file')).toContainText('Read from the signed copy.');
    await expect(dialog.getByLabel('Reason')).toHaveValue('The broker confirmed the total of the schedule.');
    await dialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(dialog).toBeHidden();
    await app.prepared(3);
  });
});

test('a run that fails leaves the earlier version in force and is explained', async ({ app, page }) => {
  const stopped = (step: AgentStep, i: number): AgentStep => (i === 0 ? step : { ...step, status: i === 1 ? 'failed' : 'skipped', startedAt: null, summary: '', toolCalls: [], modelCalls: [] });
  await page.route('**/api/submissions/SUB-10476', async (route) => {
    const detail = (await (await route.fetch()).json()) as SubmissionDetail;
    const run = detail.latestRun!;
    await route.fulfill({ json: {
      ...detail,
      summary: { ...detail.summary, status: 'failed' },
      latestRun: { ...run, id: 'run-that-failed', analysisVersion: 2, status: 'failed', steps: run.steps.map(stopped), error: 'Preparation stopped after 2 attempts.' },
    } satisfies SubmissionDetail });
  });
  await app.openSubmission('SUB-10476');
  const review = page.getByRole('region', { name: 'Review' });
  await expect(review.getByText('Preparation stopped after 2 attempts. Version 1 stays in force.')).toBeVisible();
  await expect(review.getByRole('button', { name: 'Try again' })).toBeVisible();

  await review.getByRole('button', { name: 'See the run' }).click();
  const timeline = page.getByTestId('run-timeline');
  await expect(timeline.getByText('Not reached')).toHaveCount(5);
  await page.getByRole('combobox', { name: 'Version' }).selectOption('1');
  await expect(page.getByRole('heading', { name: 'Verification checks' })).toBeVisible();
  await expect(timeline.getByText('Not reached')).toHaveCount(0);
});
