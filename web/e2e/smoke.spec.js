import { test, expect } from '@playwright/test';

test('login page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/NEXUS SERVER OS/i)).toBeVisible();
});