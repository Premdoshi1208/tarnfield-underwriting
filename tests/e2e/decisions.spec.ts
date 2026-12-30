import { expect, test } from './app';

test.describe('authority', () => {
  test('an assistant cannot decide', async ({ app, page }) => {
    await app.openSubmission('SUB-10482', 'decision');
    await expect(page.getByRole('heading', { name: 'You cannot decide this submission' })).toBeVisible();
    await expect(page.getByTestId('decide-quote')).toHaveCount(0);
  });

  test('an underwriter cannot quote above their authority, and can refer', async ({ app, page }) => {
    await app.openSubmission('SUB-10471');
    await app.actAs('underwriter');
    await app.tab('Decision');
    await expect(page.getByTestId('decide-quote')).toBeDisabled();
    await app.decide('refer', { reason: 'The schedule is above my authority and two sites are close to the coast.' });

    await app.actAs('senior_underwriter');
    await page.goto('/my-work');
    await expect(page.getByRole('link', { name: /Benning Hotels Group/ }).first()).toBeVisible();
    await page.goto('/submissions/SUB-10471?tab=decision');
    await expect(page.getByTestId('decide-quote')).toBeEnabled();
  });
});

test.describe('the server enforces the same rules without the interface', () => {
  test.use({ expectedFailures: /\/decision$|\/facts\/|\/broker-draft\/approve$/ });

  test('roles, confirmation and versions are checked', async ({ app, page }) => {
    await app.openSubmission('SUB-10482', 'decision');
    const { body } = await app.call('GET', '/api/submissions/SUB-10482');
    const { summary, analysis } = body as unknown as { summary: { version: number }; analysis: { version: number } };
    const decision = { type: 'quote', reason: 'Everything on file supports a quote for this printer.', conditions: [], acknowledgedIssueIds: [], analysisVersion: analysis.version, submissionVersion: summary.version, confirmed: true };
    const send = (changes: object, key: string) => app.call('POST', '/api/submissions/SUB-10482/decision', { ...decision, ...changes }, { 'idempotency-key': key });

    expect((await send({}, 'as-assistant')).status).toBe(403);
    await app.actAs('underwriter');
    expect((await send({ confirmed: false }, 'unconfirmed')).status).toBe(400);
    expect((await send({ reason: 'ok' }, 'no-reason')).status).toBe(400);
    expect((await send({ submissionVersion: summary.version - 1 }, 'stale-version')).status).toBe(409);
    expect((await send({ type: 'decline' }, 'unexplained-override')).status).toBe(422);

    const first = await send({}, 'the-decision');
    expect(first.status).toBe(200);
    const repeated = await send({}, 'the-decision');
    expect(repeated.status).toBe(200);
    expect((repeated.body as unknown as { decision: { id: string } }).decision.id).toBe((first.body as unknown as { decision: { id: string } }).decision.id);
    expect((await send({ submissionVersion: summary.version + 1 }, 'second-decision')).status).toBe(409);
    await page.reload();
    await expect(page.getByTestId('decision-record')).toHaveCount(1);
  });

  test('compliance can read but not change', async ({ app }) => {
    await app.openSubmission('SUB-10479');
    await app.actAs('compliance');
    expect((await app.call('POST', '/api/submissions/SUB-10479/broker-draft/approve', { subject: 'Hello', body: 'Hello' })).status).toBe(403);
    expect((await app.call('POST', '/api/submissions/SUB-10479/facts/effective_date/correct', { value: 'April 2, 2027', reason: 'Testing the rule', analysisVersion: 1 })).status).toBe(403);
  });
});

test('departing from the suggestion needs an explanation', async ({ app, page }) => {
  await app.openSubmission('SUB-10468');
  await app.actAs('underwriter');
  await app.tab('Decision');
  await expect(page.getByTestId('decide-quote')).toBeDisabled();
  await expect(page.getByText('The appetite guide excludes this file.')).toBeVisible();
  await app.actAs('senior_underwriter');
  await page.getByTestId('decide-quote').click();
  await expect(page.getByText('This departs from the suggestion')).toBeVisible();
  await page.getByTestId('decision-reason').fill('The aircraft work is minor and can be excluded by endorsement.');
  await page.getByTestId('review-decision').click();
  await expect(page.getByText(/Explain why you are departing from the suggestion/)).toBeVisible();
  await page.getByTestId('override-reason').fill('The insured will accept an aircraft products exclusion.');
  await page.getByTestId('review-decision').click();
  await expect(page.getByRole('dialog')).toContainText('The insured will accept an aircraft products exclusion.');
  await page.getByTestId('confirm-decision').click();
  const record = page.getByTestId('decision-record').first();
  await expect(record).toContainText('Quoted by Margaret Liang');
  await expect(record).toContainText('Override');
});

test.describe('a decision that is being written', () => {
  test.use({ expectedFailures: /\/decision$/ });

  test('survives other tabs and changes by a colleague, and a condition that was only typed is part of it', async ({ app, page }) => {
    await app.openSubmission('SUB-10484');
    await app.actAs('underwriter');
    await app.tab('Decision');
    await page.getByTestId('decide-quote').click();
    await page.getByTestId('override-reason').fill('The broker of record was confirmed by telephone.');
    await page.getByTestId('decision-reason').fill('Two small storage sites with central station alarms.');
    await page.getByRole('textbox', { name: 'Conditions' }).fill('Updated broker of record letter before binding');
    const openItem = page.getByRole('group', { name: 'Open items' }).getByRole('checkbox');
    await openItem.check();

    await app.tab('Issues');
    await app.tab('Decision');
    await expect(page.getByTestId('decision-reason')).toHaveValue('Two small storage sites with central station alarms.');
    await expect(openItem).toBeChecked();

    await page.getByTestId('review-decision').click();
    await expect(page.getByRole('dialog')).toContainText('Updated broker of record letter before binding');
    const note = await app.call('POST', '/api/submissions/SUB-10484/notes', { text: 'The broker called back.' }, { 'x-persona': 'priya.raman' });
    expect(note.status).toBe(200);
    await page.getByTestId('confirm-decision').click();
    await expect(page.getByTestId('decision-notice')).toContainText('SUB-10484 changed while you were reviewing it.');
    await expect(page.getByTestId('decision-reason')).toHaveValue('Two small storage sites with central station alarms.');

    await page.getByTestId('review-decision').click();
    await page.getByTestId('confirm-decision').click();
    await expect(page.getByTestId('decision-record').first()).toContainText('Updated broker of record letter before binding');
  });

  test('points out a newer version of the analysis', async ({ app, page }) => {
    await app.openSubmission('SUB-10484');
    await app.actAs('underwriter');
    await app.tab('Decision');
    await page.getByTestId('decide-decline').click();
    await page.getByTestId('decision-reason').fill('The insured is already with another broker.');
    const [, correction] = await Promise.all([
      app.prepared(2),
      app.call('POST', '/api/submissions/SUB-10484/facts/effective_date/correct', { value: 'May 1, 2027', reason: 'The broker confirmed the date.', analysisVersion: 1 }, { 'x-persona': 'priya.raman' }),
    ]);
    expect(correction.status).toBe(200);
    const notice = page.getByTestId('decision-notice');
    await expect(notice).toContainText('Version 2 has replaced version 1');
    await expect(page.getByTestId('decision-reason')).toHaveValue('The insured is already with another broker.');
    await notice.getByRole('button', { name: 'What changed' }).click();
    await expect(page.getByTestId('change-headline')).toBeVisible();
  });
});
