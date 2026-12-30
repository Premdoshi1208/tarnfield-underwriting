import { expect, test } from './app';

test('without the models, evidence stays usable and the file goes to a person', async ({ app, page }) => {
  await app.open('/integrations');
  await page.getByTestId('ai-outage').click();
  await expect(page.getByText('Outage simulated').first()).toBeVisible();

  await page.goto('/submissions/SUB-10482');
  await page.getByRole('button', { name: 'Rerun' }).click();
  await page.getByRole('menuitem', { name: /Run every model live/ }).click();
  await expect(page.getByText('Part of the preparation did not finish').or(page.getByText('Preparation did not finish')).first()).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('header-effective')).toBeVisible();
  await expect(page.getByText(/Check .* values against/).first()).toBeVisible();
  await page.goto('/submissions/SUB-10482?tab=details&part=locations');
  await expect(page.getByTestId('schedule-total')).toContainText('$18,400,000');

  await page.goto('/integrations');
  await page.getByTestId('ai-outage').click();
  await page.goto('/submissions/SUB-10482');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('suggested-action')).toHaveText('Proceed to quote review', { timeout: 40_000 });
});
