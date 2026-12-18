import { expect, test } from '@playwright/test';

test('book actions identify the book they belong to', async ({ page }) => {
  await page.addInitScript(() => {
    const books = ['Первая книга', 'Вторая книга'].map((title, index) => ({
      id: 'a11y-book-' + index,
      title,
      status: 'favorite',
      addedAt: '2026-01-01T10:00:00.000Z',
    }));
    localStorage.setItem('bookshelf-storage', JSON.stringify({ state: { books }, version: 0 }));
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Избранное', exact: true }).click();

  for (const title of ['Первая книга', 'Вторая книга']) {
    const card = page.locator('.book-card').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    for (const action of ['Убрать из избранного', 'Отметить как прочитанную', 'Добавить в список желаний']) {
      await expect(card.getByRole('button', { name: action, exact: true })).toHaveAccessibleDescription(title);
    }
  }
});
