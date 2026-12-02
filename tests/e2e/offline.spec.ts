import { test, expect } from '@playwright/test';
import { SAMPLE_WRAPPED, SAMPLE_OUTPUT_MARKER } from './sample.ts';

test('installs a service worker and works offline after the first visit', async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto(baseURL!);
  await page.waitForLoadState('networkidle');
  // Wait for the service worker to finish installing/activating (precache done).
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await page.reload();

  // The shell loads entirely from the precache.
  await expect(page.getByRole('heading', { name: 'PL/SQL Unwrapper' })).toBeVisible();

  // And unwrapping still works with no network.
  await page.fill('#paste-input', SAMPLE_WRAPPED);
  await page.getByRole('button', { name: 'Unwrap' }).click();
  await expect(page.locator('.cm-content')).toContainText(SAMPLE_OUTPUT_MARKER);

  await context.setOffline(false);
});
