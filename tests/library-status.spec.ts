import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const key = 'bookshelf-storage';
const book = {
  id: 'status-book',
  title: 'Книга для проверки статусов',
  status: 'favorite',
  addedAt: '2026-01-01T10:00:00.000Z',
};

async function savedStatuses(page: Page) {
  return page.evaluate(storageKey => {
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw).state.books.map((item: { id: string; status: string }) => ({
      id: item.id, status: item.status,
    })) : [];
  }, key);
}

test('moving a book between shelves persists exactly one status and allows removal', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Tests require use.baseURL');
  const origin = new URL(baseURL).origin;
  await page.context().route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.addInitScript(({ storageKey, initialBook }) => {
    if (localStorage.getItem(storageKey) === null) {
      localStorage.setItem(storageKey, JSON.stringify({ state: { books: [initialBook] }, version: 0 }));
    }
  }, { storageKey: key, initialBook: book });

  const heading = page.getByRole('heading', { name: book.title, exact: true });
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  await page.goto('/favorites');
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Добавить в список желаний', exact: true }).click();
  await expect(heading).toBeHidden();
  await expect.poll(() => savedStatuses(page)).toEqual([{ id: book.id, status: 'want-to-read' }]);

  await nav.getByRole('link', { name: 'Хочу прочитать', exact: true }).click();
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Отметить как прочитанную', exact: true }).click();
  await expect(heading).toBeHidden();
  await expect.poll(() => savedStatuses(page)).toEqual([{ id: book.id, status: 'read' }]);

  await nav.getByRole('link', { name: 'Прочитано', exact: true }).click();
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: 'Отметить как непрочитанную', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Отметить как непрочитанную', exact: true }).click();
  await expect(heading).toBeHidden();
  await expect.poll(() => savedStatuses(page)).toEqual([]);
  await page.reload();
  await expect(heading).toBeHidden();
  await expect.poll(() => savedStatuses(page)).toEqual([]);
});
