import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('can return to first page when a later search page becomes empty', async ({ page }) => {
  await page.route('https://www.googleapis.com/books/v1/volumes?**', async (route) => {
    const offset = new URL(route.request().url()).searchParams.get('startIndex');
    await route.fulfill({ json: offset === '0'
      ? { totalItems: 21, items: [{ id: 'book-first', volumeInfo: { title: 'Первая книга' } }] }
      : { totalItems: 1, items: [] } });
  });
  await page.goto('/');
  await page.getByRole('textbox').fill('Книга');
  await page.getByRole('button', { name: 'Поиск', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Первая книга' })).toBeVisible();
  await page.getByRole('button', { name: 'Вперед →' }).click();
  await expect(page.getByRole('heading', { name: 'Книги не найдены' })).toBeVisible();
  await page.getByRole('button', { name: 'На первую страницу' }).click();
  await expect(page.getByRole('heading', { name: 'Первая книга' })).toBeVisible();
  await expect(page.getByText('Страница 1 из 2')).toBeVisible();
});
