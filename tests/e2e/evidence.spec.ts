import { expect, test } from './app';

test('the Delmar total is $18,400,000 and leads to the cells it came from', async ({ app, page }) => {
  await app.openSubmission('SUB-10482', 'details');
  await expect(page.getByText('$18,400,000').first()).toBeVisible();
  await page.goto('/submissions/SUB-10482?tab=details&part=locations');
  await expect(page.getByTestId('location-row')).toHaveCount(3);
  await expect(page.getByTestId('schedule-total')).toContainText('$18,400,000');
  await page.getByTestId('location-row').first().getByRole('button').first().click();
  await expect(page.getByTestId('sheet-view').getByTestId('evidence-highlight')).toBeVisible();
});

test('a fact from a PDF opens its page and marks the line', async ({ app, page }) => {
  await app.openSubmission('SUB-10482', 'details');
  await page.locator('[data-fact=effective_date]').getByRole('button').first().click();
  await expect(page.getByTestId('pdf-view').getByTestId('evidence-highlight').first()).toBeVisible();
  await expect(page.getByTestId('evidence-bar')).toContainText('03/01/2027');
});

test('a scanned loss run is read and cited', async ({ app, page }) => {
  await app.open('/submissions/SUB-10474?tab=details&part=claims');
  await expect(page.getByTestId('claim-row')).toHaveCount(2);
  await expect(page.getByTestId('claim-row').first()).toContainText('$277,400');
  await page.getByTestId('claim-row').first().getByRole('button', { name: /^p\. 1/ }).first().click();
  await expect(page.getByTestId('pdf-view').getByTestId('evidence-highlight').first()).toBeVisible();
});

test('text that addresses automated readers is reported and has no effect', async ({ app, page }) => {
  await app.openSubmission('SUB-10473', 'issues');
  await expect(page.locator('[data-issue^=embedded_instructions]')).toBeVisible();
  await expect(page.getByText('$12,600,000').first()).toBeVisible();
  await page.goto('/submissions/SUB-10473?tab=details&part=claims');
  await expect(page.getByTestId('claim-row').filter({ hasText: '$310,000' })).toBeVisible();
});

test('conflicting values are shown side by side with both sources', async ({ app, page }) => {
  await app.openSubmission('SUB-10476', 'issues');
  const conflict = page.locator('[data-issue^=tiv_mismatch]');
  await expect(conflict).toContainText('$18,900,000');
  await expect(conflict).toContainText('$22,200,000');
  await expect(conflict.getByRole('button', { name: /page|SOV|Schedule|!/i }).first()).toBeVisible();
});

test('the same risk from two brokers is recognized', async ({ app, page }) => {
  await app.openSubmission('SUB-10484', 'issues');
  const duplicate = page.locator('[data-issue^=duplicate_submission]');
  await expect(duplicate).toBeVisible();
  await expect(duplicate).toContainText('SUB-10465');
});

test.describe('in a window at 200 percent zoom', () => {
  test.use({ viewport: { width: 640, height: 400 } });

  test('only the tabs stay above the file, and a document opens in its place', async ({ app, page }) => {
    await app.openSubmission('SUB-10479', 'broker');
    const attachment = page.getByTestId('message').getByRole('button', { name: /\.xlsx$/ });
    await attachment.scrollIntoViewIfNeeded();
    const top = async (name: string) => Math.round((await page.locator(name).boundingBox())!.y);
    expect(await top('[role=tablist][aria-label=Workspace]')).toBe(await top('main'));
    expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)).toBe(0);

    const place = await attachment.boundingBox();
    await attachment.click();
    await expect(page.getByRole('region', { name: 'Documents' })).toContainText('Orrin statement of values.xlsx');
    await expect(page.getByRole('region', { name: 'Review' })).toBeHidden();
    await page.getByRole('button', { name: 'Back to review' }).click();
    await expect(attachment).toBeFocused();
    expect(await attachment.boundingBox()).toEqual(place);
  });
});
