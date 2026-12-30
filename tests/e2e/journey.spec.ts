import { expect, test } from './app';

/** The guided walkthrough, from an incomplete file to an exported record. Everything runs through the real agents. */
test('an incomplete submission becomes a recorded decision', async ({ app, page }) => {
  test.setTimeout(120_000);
  await app.openSubmission('SUB-10479');
  await expect(page.getByRole('heading', { name: 'Orrin Cold Storage, Inc.' })).toBeVisible();
  await expect(page.getByTestId('suggested-action')).toHaveText('Request information');

  await test.step('the open items name what is missing', async () => {
    await app.tab('Issues');
    for (const code of ['loss_runs_incomplete', 'refrigeration_protection_missing', 'sprinkler_status_missing']) await expect(page.locator(`[data-issue^="${code}"]`)).toBeVisible();
  });

  await test.step('evidence opens the exact cell', async () => {
    await page.locator('[data-issue^="sprinkler_status_missing"]').getByRole('button', { name: /Schedule/ }).first().click();
    await expect(page.getByTestId('sheet-view').getByTestId('evidence-highlight')).toBeVisible();
  });

  await test.step('a person approves the drafted request', async () => {
    await app.tab('Broker');
    const draft = await page.getByTestId('broker-body').inputValue();
    expect(draft).toMatch(/loss run/i);
    expect(draft).toMatch(/refrigerat/i);
    expect(draft).toMatch(/sprinkler/i);
    expect(draft).not.toMatch(/appetite|authority|declin|referral/i);
    await page.getByTestId('approve-request').click();
    await expect(page.locator('[data-testid=message][data-direction=outbound]')).toContainText('Recorded as sent');
  });

  await test.step('the reply is read and the file is prepared again', async () => {
    await page.getByTestId('receive-reply').click();
    await app.prepared(2);
  });

  await test.step('the differences are explained', async () => {
    await app.tab('What changed');
    const headline = page.getByTestId('change-headline');
    await expect(headline).toContainText('Request information');
    await expect(headline).toContainText('Proceed to quote review');
    await expect(page.getByRole('heading', { name: /items resolved/ })).toBeVisible();
    await expect(page.getByRole('table', { name: /Previous and updated values/ })).toBeVisible();
  });

  await test.step('an underwriter decides', async () => {
    await app.actAs('underwriter');
    await app.tab('Decision');
    await app.decide('quote', { reason: 'Loss history is now complete, refrigeration is certified and both sites are sprinklered.' });
    await expect(page.getByTestId('decision-record').first()).toContainText('Quoted by Daniel Okafor');
  });

  await test.step('the record can be exported', async () => {
    const report = await app.downloaded(() => page.getByTestId('export-pdf').click());
    expect(report.name).toBe('SUB-10479-report.pdf');
    expect(report.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    const packed = await app.downloaded(() => page.getByTestId('export-json').click());
    const record = JSON.parse(packed.bytes.toString('utf8')) as { analyses: unknown[]; decisions: Array<{ decidedByName: string }>; events: unknown[] };
    expect(record.analyses).toHaveLength(2);
    expect(record.decisions[0]!.decidedByName).toBe('Daniel Okafor');
    expect(record.events.length).toBeGreaterThan(10);
  });

  await test.step('all ten steps of the walkthrough are done', async () => {
    const { body } = await app.call('GET', '/api/bootstrap');
    const steps = (body as unknown as { walkthrough: { steps: Array<{ id: string; done: boolean }> } }).walkthrough.steps;
    expect(steps.filter((step) => !step.done).map((step) => step.id)).toEqual([]);
  });
});

test('what is written to and for the broker stays while the person looks elsewhere', async ({ app, page }) => {
  await app.openSubmission('SUB-10479', 'broker');
  const letter = page.getByTestId('broker-body');
  await letter.fill('Could you send the survey of both sites?');
  await app.tab('Issues');
  await app.tab('Broker');
  await expect(letter).toHaveValue('Could you send the survey of both sites?');
  await page.getByTestId('approve-request').click();

  await page.getByRole('radio', { name: 'Write your own' }).click();
  const reply = page.getByRole('textbox', { name: 'Reply' });
  await reply.fill('The survey is attached.');
  await page.getByRole('region', { name: 'Simulated broker reply' }).locator('input[type=file]').setInputFiles({ name: 'survey.txt', mimeType: 'text/plain', buffer: Buffer.from('Both sites are fully sprinklered.') });
  await page.setViewportSize({ width: 900, height: 800 });
  await app.tab('Details');
  await app.tab('Broker');
  await expect(reply).toHaveValue('The survey is attached.');
  await expect(page.getByRole('button', { name: 'Remove survey.txt' })).toBeVisible();
});
