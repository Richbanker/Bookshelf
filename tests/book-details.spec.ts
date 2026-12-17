import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function mockBook(
  page: Page,
  baseURL: string | undefined,
  endpoint: string,
  status: number,
  json: object,
) {
  if (!baseURL) throw new Error('Tests require use.baseURL');
  const localOrigin = new URL(baseURL).origin;
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === localOrigin) {
      await route.continue();
    } else if (url.href === endpoint && route.request().method() === 'GET') {
      await route.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } });
    } else {
      await route.abort();
    }
  });
}

test('direct Google Books link loads details and returns to search', async ({ page, baseURL }) => {
  await mockBook(page, baseURL, 'https://www.googleapis.com/books/v1/volumes/test-book', 200, {
    id: 'test-book',
    volumeInfo: { title: 'Тестовая книга', authors: ['Автор'], description: 'Описание книги' },
  });
  await page.goto('/book/test-book');
  await expect(page.getByRole('heading', { name: 'Тестовая книга' })).toBeVisible();
  await expect(page.getByText('Описание книги', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '← Назад' }).click();
  await expect(page).toHaveURL('/');
});

test('failed detail request exits loading and permits returning', async ({ page, baseURL }) => {
  await mockBook(page, baseURL, 'https://www.googleapis.com/books/v1/volumes/missing-book', 503, {
    error: { message: 'Unavailable' },
  });
  await page.goto('/book/missing-book');
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить книгу' })).toBeVisible();
  await expect(page.getByText('Загрузка книги...')).toBeHidden();
  await page.getByRole('button', { name: 'Назад', exact: true }).click();
  await expect(page).toHaveURL('/');
});

test('direct Open Library link loads its own provider details', async ({ page, baseURL }) => {
  await mockBook(page, baseURL, 'https://openlibrary.org/works/OL123W.json', 200, {
    title: 'Книга Open Library',
    description: { value: 'Описание из Open Library' },
  });
  await page.goto('/book/openlibrary:OL123W');
  await expect(page.getByRole('heading', { name: 'Книга Open Library' })).toBeVisible();
  await expect(page.getByText('Описание из Open Library', { exact: true })).toBeVisible();
});

test('retry after a detail request failure loads the same book', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Tests require use.baseURL');
  const localOrigin = new URL(baseURL).origin;
  let allowSuccess = false;
  let successfulRequests = 0;
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === localOrigin) {
      await route.continue();
    } else if (url.href === 'https://www.googleapis.com/books/v1/volumes/retry-book' && route.request().method() === 'GET') {
      const success = allowSuccess;
      if (success) successfulRequests++;
      await route.fulfill({
        status: success ? 200 : 503,
        json: !success ? { error: { message: 'Unavailable' } } : {
          id: 'retry-book', volumeInfo: { title: 'Восстановленная книга' },
        },
        headers: { 'access-control-allow-origin': '*' },
      });
    } else {
      await route.abort();
    }
  });
  await page.goto('/book/retry-book');
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить книгу' })).toBeVisible();
  // StrictMode can issue multiple initial requests; all fail until explicit retry.
  allowSuccess = true;
  await page.getByRole('button', { name: 'Повторить загрузку' }).click();
  await expect(page.getByRole('heading', { name: 'Восстановленная книга' })).toBeVisible();
  expect(successfulRequests).toBe(1);
  await expect(page).toHaveURL('/book/retry-book');
});

test('a broken cover falls back to the placeholder without losing the book details', async ({ page, baseURL }) => {
  await mockBook(page, baseURL, 'https://www.googleapis.com/books/v1/volumes/broken-cover', 200, {
    id: 'broken-cover',
    volumeInfo: { title: 'Книга без доступной обложки', imageLinks: { thumbnail: 'https://example.test/missing.jpg' } },
  });
  await page.goto('/book/broken-cover');
  await expect(page.getByRole('heading', { name: 'Книга без доступной обложки' })).toBeVisible();
  await expect(page.locator('.shelf-detail-placeholder')).toBeVisible();
  await expect(page.locator('.shelf-detail-cover img')).toHaveCount(0);
});

test('unexpected book ID exits loading without displaying another book', async ({ page, baseURL }) => {
  await mockBook(page, baseURL, 'https://www.googleapis.com/books/v1/volumes/requested-book', 200, {
    id: 'different-book',
    volumeInfo: { title: 'Другая книга' },
  });
  await page.goto('/book/requested-book');
  await expect(page.getByRole('heading', { name: 'Не удалось загрузить книгу' })).toBeVisible();
  await expect(page.getByText('Загрузка книги...')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Другая книга' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
});
