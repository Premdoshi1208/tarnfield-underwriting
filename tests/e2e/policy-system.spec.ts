import type { Page } from '@playwright/test';
import { expect, test } from './app';

async function failPolicySystem(page: Page, mode: string): Promise<void> {
  const saved = page.waitForResponse('**/api/demo');
  await page.getByTestId('failure-controls').getByRole('radio', { name: mode }).click();
  await saved;
}

test('a request that fails once is repeated with the same key', async ({ app, page }) => {
  await app.open('/integrations');
  await failPolicySystem(page, 'Fail once');
  await page.goto('/submissions/SUB-10482?tab=decision');
  await page.getByTestId('open-sync').click();
  await page.getByTestId('confirm-sync').click();
  await expect(page.getByText(/is in the policy system\. The first request failed and was repeated/)).toBeVisible();
  await expect(page.getByTestId('policy-panel')).toContainText('In the policy system');

  await page.goto('/integrations');
  const attempts = page.getByTestId('sync-attempt').filter({ hasText: 'SUB-10482' });
  await expect(attempts).toHaveCount(2);
  await expect(attempts.first()).toContainText('Accepted');
  await expect(attempts.last()).toContainText('Failed');
  await expect(page.getByRole('row', { name: /Delmar Print Works.*Created here/ })).toHaveCount(1);
});

test('while the policy system is down, the record waits for a person', async ({ app, page }) => {
  await app.open('/integrations');
  await failPolicySystem(page, 'Down');
  await page.goto('/submissions/SUB-10482?tab=decision');
  await page.getByTestId('open-sync').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Delmar Print Works, LLC');
  const key = await dialog.getByText(/Idempotency key/).textContent();
  await page.getByTestId('confirm-sync').click();
  await expect(dialog.getByRole('alert')).toContainText('The record was not created');
  await expect(dialog.getByText(/Idempotency key/)).toHaveText(key!);

  await app.call('POST', '/api/demo', { policyOutage: 'none' });
  await page.getByTestId('confirm-sync').click();
  await expect(page.getByTestId('policy-panel')).toContainText('In the policy system');
});

test('existing records for the insured are found', async ({ app, page }) => {
  await app.openSubmission('SUB-10471', 'decision');
  await expect(page.getByTestId('policy-panel')).toContainText('PAS-7300307');
  await page.goto('/integrations');
  await page.getByLabel('Look up an insured').fill('Benning Hotels');
  await page.getByRole('button', { name: 'Look up' }).click();
  await expect(page.getByRole('cell', { name: 'PAS-7300307' })).toBeVisible();
});
