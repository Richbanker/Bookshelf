import { expect, test, type Page, type Route } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const googleEndpoint = 'https://www.googleapis.com/books/v1/volumes';
const openLibraryEndpoint = 'https://openlibrary.org/search.json';
const replyReadMarker = 'bookshelf-test:response-read';
const unavailable = { status: 503, json: { error: { message: 'Service unavailable' } } };

type MockReply = { status: number; json: object };
type SearchTestWindow = Window & {
  readonly __bookshelfSearchRequests?: { google: number; openLibrary: number };
};

function found(id: string, title: string, totalItems: number): MockReply {
  return { status: 200, json: { totalItems, items: [{ id, volumeInfo: { title } }] } };
}

async function openSearch(page: Page, baseURL: string | undefined) {
  if (!baseURL) throw new Error('Search tests require use.baseURL');
  const localOrigin = new URL(baseURL).origin;
  const googleRequests: Route[] = [];
  const openLibraryRequests: Route[] = [];

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = url.origin + url.pathname;
    const get = request.method() === 'GET';
    if (url.origin === localOrigin) {
      await route.continue();
    } else if (get && endpoint === googleEndpoint) {
      googleRequests.push(route);
    } else if (get && endpoint === openLibraryEndpoint) {
      openLibraryRequests.push(route);
    } else {
      await route.abort();
    }
  });

  // Wait for the application to receive HTTP failures or parse successful bodies
  // before checking that a late reply had no effect. Arrival at the route is too early.
  await page.addInitScript(({ google, openLibrary, replyRead }) => {
    const requestCounts = { google: 0, openLibrary: 0 };
    Object.defineProperty(window, '__bookshelfSearchRequests', { get: () => requestCounts });
    const fetch = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const url = args[0] instanceof Request ? args[0].url : String(args[0]);
      if (url.startsWith(google + '?')) {
        requestCounts.google++;
      } else if (url.startsWith(openLibrary + '?')) {
        requestCounts.openLibrary++;
      } else {
        return fetch(...args);
      }
      const response = await fetch(...args);

      const reportRead = () => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          port1.close();
          port2.close();
          console.debug(replyRead, response.url);
        };
        port2.postMessage(null);
      };

      if (!response.ok) {
        reportRead();
      } else {
        const read = response.json.bind(response);
        response.json = async () => {
          const body: unknown = await read();
          reportRead();
          return body;
        };
      }
      return response;
    };
  }, { google: googleEndpoint, openLibrary: openLibraryEndpoint, replyRead: replyReadMarker });

  await page.clock.install({ time: new Date('2026-01-01T08:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T10:00:00Z'));
  await page.goto('/');

  const field = page.getByRole('textbox');
  const loading = page.getByRole('button', { name: 'Поиск...', exact: true });
  const empty = page.getByRole('heading', { name: 'Книги не найдены' });
  const error = page.getByRole('alert').filter({ hasText: 'Не удалось выполнить поиск' });
  const retry = page.getByRole('button', { name: 'Повторить поиск' });

  async function requestAt(index: number, query: string, offset = 0) {
    await expect.poll(() => googleRequests[index]?.request().url()).toBeDefined();
    const route = googleRequests[index];
    const parameters = new URL(route.request().url()).searchParams;
    expect(parameters.get('q')).toBe(query);
    expect(parameters.get('startIndex')).toBe(String(offset));
    expect(parameters.get('maxResults')).toBe('20');
    return route;
  }

  async function submit(query: string) {
    const index = googleRequests.length;
    await field.fill(query);
    await field.press('Enter');
    return requestAt(index, query);
  }

  async function reply(route: Route, response: MockReply) {
    const request = route.request();
    const [received] = await Promise.all([
      page.waitForResponse((response) => response.request() === request),
      page.waitForEvent('console', { predicate: (message) =>
        message.type() === 'debug' && message.text() === replyReadMarker + ' ' + request.url(),
      }),
      route.fulfill(response),
    ]);
    expect(received.status()).toBe(response.status);
    expect(await received.finished()).toBeNull();
    await page.clock.runFor(32);
  }

  async function fallbackFor(googleRequest: Route) {
    const index = openLibraryRequests.length;
    await reply(googleRequest, unavailable);
    await expect.poll(() => openLibraryRequests[index]?.request().url()).toBeDefined();
    const route = openLibraryRequests[index];
    const googleParameters = new URL(googleRequest.request().url()).searchParams;
    const recorded = new URL(route.request().url()).searchParams;
    const limit = Number(googleParameters.get('maxResults'));
    const pageNumber = Number(googleParameters.get('startIndex')) / limit + 1;
    expect(recorded.get('q')).toBe(googleParameters.get('q'));
    expect(recorded.get('page')).toBe(String(pageNumber));
    expect(recorded.get('limit')).toBe(String(limit));
    return route;
  }

  async function fail(googleRequest: Route) {
    await reply(await fallbackFor(googleRequest), unavailable);
  }

  const requestCounts = () => page.evaluate(() => (window as SearchTestWindow).__bookshelfSearchRequests);

  return { requestCounts, field, loading, empty, error, retry, submit, requestAt, reply, fallbackFor, fail };
}

const lateReplies = [
  { description: 'successful result', response: found('old', 'Старая книга', 7) },
  { description: 'failure from both providers' },
];

for (const { description, response } of lateReplies) {
  test('new search survives a late ' + description, async ({ page, baseURL }) => {
    const search = await openSearch(page, baseURL);
    const earlier = await search.submit('Старый запрос');
    const latest = await search.submit('Новый запрос');

    await search.reply(latest, found('new', 'Новая книга', 42));
    await expect(page.getByRole('heading', { name: 'Новая книга' })).toBeVisible();
    if (response) {
      await search.reply(earlier, response);
    } else {
      await search.fail(earlier);
    }

    await expect(page.getByRole('heading', { name: 'Новая книга' })).toBeVisible();
    await expect(page.getByText(/Найдено\s+42\s+книг/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Старая книга' })).toBeHidden();
    await expect(search.error).toBeHidden();
  });
}

test('a stale error cannot stop loading for the current search', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const earlier = await search.submit('Старый запрос');
  const latest = await search.submit('Новый запрос');

  await search.fail(earlier);
  await expect(search.loading).toBeVisible();
  await expect(search.error).toBeHidden();

  await search.reply(latest, found('new', 'Новая книга', 1));
  await expect(page.getByRole('heading', { name: 'Новая книга' })).toBeVisible();
  await expect(search.loading).toBeHidden();
});

test('a successful empty response shows the empty screen', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const request = await search.submit('Без совпадений');
  await search.reply(request, { status: 200, json: { totalItems: 0 } });

  await expect(search.empty).toBeVisible();
  await expect(search.error).toBeHidden();
  await expect(search.retry).toBeHidden();
  expect(await search.requestCounts()).toEqual({ google: 1, openLibrary: 0 });
});

test('failure from both providers on page two shows an error and retry repeats that request once', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const query = 'Лев Толстой';
  const first = await search.submit(query);
  await search.reply(first, found('tolstoy-one', 'Анна Каренина', 42));
  await expect(page.getByRole('heading', { name: 'Анна Каренина' })).toBeVisible();
  await page.getByRole('button', { name: 'Вперед →' }).press('Enter');
  const second = await search.requestAt(1, query, 20);
  await search.fail(second);

  await expect(search.error).toBeVisible();
  await expect(search.empty).toBeHidden();
  await expect(search.field).toHaveValue(query);
  await expect(search.retry).toBeEnabled();
  await search.retry.press('Enter');
  const repeated = await search.requestAt(2, query, 20);
  expect(repeated.request().url()).toBe(second.request().url());
  await expect(search.field).toBeFocused();
  await expect(search.loading).toBeVisible();
  await expect(search.error).toBeHidden();

  await search.reply(repeated, found('tolstoy-two', 'Война и мир', 42));
  await expect(page.getByRole('heading', { name: 'Война и мир' })).toBeVisible();
  await expect(page.getByText('Страница 2 из 3', { exact: true })).toBeVisible();
  await expect(search.field).toHaveValue(query);
  await expect(search.loading).toBeHidden();
  await page.clock.runFor(500);
  expect(await search.requestCounts()).toEqual({ google: 3, openLibrary: 1 });
});

test('Open Library supplies results when Google Books returns HTTP 503', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const primary = await search.submit('Иван Тургенев');
  const fallback = await search.fallbackFor(primary);
  await expect(search.loading).toBeVisible();
  await expect(search.error).toBeHidden();

  await search.reply(fallback, {
    status: 200,
    json: {
      numFound: 12,
      docs: [{ key: '/works/OL123W', title: 'Дворянское гнездо', author_name: ['Иван Тургенев'] }],
    },
  });
  await expect(page.getByRole('heading', { name: 'Дворянское гнездо' })).toBeVisible();
  await expect(page.getByText(/Найдено\s+12\s+книг/)).toBeVisible();
  await expect(search.loading).toBeHidden();
  await expect(search.error).toBeHidden();
  await expect(search.retry).toBeHidden();
  expect(await search.requestCounts()).toEqual({ google: 1, openLibrary: 1 });
});

test('typing a new query invalidates the previous response before debounce fires', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const old = await search.submit('Старый запрос');
  await search.field.fill('Новый запрос');
  await search.reply(old, found('old', 'Старая книга', 1));
  await expect(page.getByRole('heading', { name: 'Старая книга' })).toBeHidden();
  await page.clock.runFor(500);
  const latest = await search.requestAt(1, 'Новый запрос');
  await search.reply(latest, found('new', 'Новая книга', 1));
  await expect(page.getByRole('heading', { name: 'Новая книга' })).toBeVisible();
});

test('rapidly returning to the same query discards its in-flight response and searches again', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const query = 'Лев Толстой';
  const original = await search.submit(query);

  await search.field.fill('Иван Тургенев');
  await search.field.fill(query);
  await search.reply(original, found('old-return', 'Устаревший результат', 1));
  const staleTitle = page.getByRole('heading', { name: 'Устаревший результат', exact: true });
  await expect(staleTitle).toBeHidden();
  expect(await search.requestCounts()).toEqual({ google: 1, openLibrary: 0 });

  await page.clock.runFor(500);
  const fresh = await search.requestAt(1, query);
  await search.reply(fresh, found('new-return', 'Актуальный результат', 1));
  await expect(page.getByRole('heading', { name: 'Актуальный результат', exact: true })).toBeVisible();
  await expect(staleTitle).toBeHidden();
  await page.clock.runFor(500);
  expect(await search.requestCounts()).toEqual({ google: 2, openLibrary: 0 });
});

test('back from a book restores page two of the search results', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const query = 'Лев Толстой';
  const first = await search.submit(query);
  await search.reply(first, found('tolstoy-one', 'Анна Каренина', 42));
  await page.getByRole('button', { name: 'Вперед →' }).press('Enter');

  const second = await search.requestAt(1, query, 20);
  const pageTwo = found('tolstoy-two', 'Война и мир', 42);
  await search.reply(second, pageTwo);
  await expect(page.getByText('Страница 2 из 3', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Война и мир', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Война и мир', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: '← Назад', exact: true }).click();

  // The dev server mounts effects twice in StrictMode.
  const resumed = await search.requestAt(2, query, 20);
  const current = await search.requestAt(3, query, 20);
  await search.reply(resumed, pageTwo);
  await search.reply(current, pageTwo);
  await expect(search.field).toHaveValue(query);
  await expect(page.getByText('Страница 2 из 3', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Война и мир', level: 3 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Анна Каренина' })).toBeHidden();

  const newQuery = 'Иван Тургенев';
  const fresh = await search.submit(newQuery);
  await search.reply(fresh, found('turgenev-one', 'Отцы и дети', 42));
  await expect(page.getByText('Страница 1 из 3', { exact: true })).toBeVisible();
});

test('mobile search suggestions and library navigation fit a 320px viewport', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const search = await openSearch(page, baseURL);
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  await expect(nav.getByRole('link')).toHaveCount(5);
  await expect(nav.getByRole('link', { name: 'Поиск' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Лев Толстой', exact: true }).click();
  const request = await search.requestAt(0, 'Лев Толстой');
  await search.reply(request, {
    status: 200,
    json: { totalItems: 2, items: [
      { id: 'tolstoy-one', volumeInfo: { title: 'Анна Каренина' } },
      { id: 'tolstoy-two', volumeInfo: { title: 'Война и мир' } },
    ] },
  });
  await expect(page.getByRole('heading', { name: 'Анна Каренина' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const card = page.locator('.book-card').first();
  const bounds = await card.boundingBox();
  if (!bounds) throw new Error('Expected the first book card to be visible');
  const actions = card.getByRole('button');
  await expect(actions).toHaveCount(3);
  for (const action of await actions.all()) {
    const box = await action.boundingBox();
    if (!box) throw new Error('Expected a visible book action');
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(bounds.x + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width - 1);
  }
  await card.getByRole('link', { name: 'Анна Каренина', exact: true }).press('Tab');
  await expect(actions.first()).toBeFocused();
  await nav.getByRole('link', { name: 'Избранное' }).click();
  await expect(page.getByRole('heading', { name: 'Избранные книги' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Избранное' })).toHaveAttribute('aria-current', 'page');
});

test('glass entrance respects the system reduced-motion setting', async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openSearch(page, baseURL);
  const featured = page.locator('.shelf-hero-content');
  await expect(featured).toHaveCSS('animation-name', 'shelf-reveal');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(featured).toHaveCSS('animation-name', 'none');
  await expect(featured).toHaveCSS('opacity', '1');
  await expect(page.getByRole('button', { name: 'Поиск', exact: true })).toBeVisible();
});

test('tablet results, mobile book details and transfer adapt without horizontal scrolling', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const search = await openSearch(page, baseURL);
  const request = await search.submit('Лев Толстой');
  await search.reply(request, {
    status: 200,
    json: { totalItems: 4, items: [
      { id: 'one', volumeInfo: { title: 'Анна Каренина', description: 'Роман о семье и выборе.' } },
      { id: 'two', volumeInfo: { title: 'Война и мир' } },
      { id: 'three', volumeInfo: { title: 'Воскресение' } },
      { id: 'four', volumeInfo: { title: 'Детство' } },
    ] },
  });
  const cards = page.locator('.book-card');
  await expect(cards).toHaveCount(4);
  const top = await cards.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(new Set(top).size).toBe(1);

  await page.getByRole('link', { name: 'Анна Каренина', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Анна Каренина', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'О книге' })).toBeVisible();
  await expect(page.getByRole('button', { name: '← Назад' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const transfer = page.getByRole('link', { name: 'Перенос библиотеки' });
  await transfer.click();
  const exportPanel = page.getByRole('heading', { name: 'Экспорт', exact: true });
  const importPanel = page.getByRole('heading', { name: 'Импорт', exact: true });
  await expect(exportPanel).toBeVisible();
  await expect(importPanel).toBeVisible();
  expect((await importPanel.boundingBox())!.y).toBeGreaterThan((await exportPanel.boundingBox())!.y);

  await page.setViewportSize({ width: 820, height: 1180 });
  expect((await importPanel.boundingBox())!.y).toBe((await exportPanel.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(820);
});

test('Open Library ignores malformed work identifiers without losing valid results', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const primary = await search.submit('Тестовый запрос');
  const fallback = await search.fallbackFor(primary);
  await search.reply(fallback, {
    status: 200,
    json: { numFound: 4, docs: [
      { title: 'Нет идентификатора' },
      { key: '/authors/OL123A', title: 'Не книга' },
      null,
      { key: '/works/OL456W', title: 'Корректная книга' },
    ] },
  });
  await expect(page.getByRole('heading', { name: 'Корректная книга' })).toBeVisible();
  await expect(page.locator('.book-card')).toHaveCount(1);
  await expect(search.error).toBeHidden();
});


test('valid Google Books results survive malformed entries', async ({ page, baseURL }) => {
  const search = await openSearch(page, baseURL);
  const request = await search.submit('Книги');
  await search.reply(request, {
    status: 200,
    json: { totalItems: 4, items: [null, { id: 'broken' }, { id: 'blank', volumeInfo: { title: ' ' } }, { id: 'valid', volumeInfo: { title: 'Корректная книга' } }] },
  });
  await expect(page.getByRole('heading', { name: 'Корректная книга' })).toBeVisible();
  await expect(search.error).toBeHidden();
  expect(await search.requestCounts()).toEqual({ google: 1, openLibrary: 0 });
});
