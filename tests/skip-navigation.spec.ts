import { expect, test } from '@playwright/test';

test('keyboard users can skip the navigation without changing the route', async ({ page }) => {
  await page.goto('/');
  const originalUrl = page.url();
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Перейти к основному содержимому' });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(originalUrl);
});
