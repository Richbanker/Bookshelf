import { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Loader2, Sparkles, BookOpen } from 'lucide-react';
import { useBookStore } from '../store/useBookStore';
import { searchBooks } from '../api/googleBooks';
import BookCard from '../components/BookCard';
import type { Book } from '../store/useBookStore';

export default function SearchPage() {
  const {
    searchQuery,
    searchResults,
    isLoading,
    currentPage,
    totalItems,
    setSearchQuery,
    setSearchResults,
    setIsLoading,
    setCurrentPage,
    setTotalItems,
  } = useBookStore();

  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [failedSearch, setFailedSearch] = useState<{ query: string; page: number } | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const initialSearch = useRef({ query: searchQuery, page: currentPage });
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestRequest = useRef(0);

  const performSearch = useCallback(async (query: string, page: number) => {
    const requestId = ++latestRequest.current;
    setFailedSearch(null);
    setIsLoading(true);
    if (query !== useBookStore.getState().searchQuery) {
      setSearchResults([]);
      setTotalItems(0);
    }
    setSearchQuery(query);
    setCurrentPage(page);

    try {
      const result = await searchBooks(query, page, 20);
      if (requestId !== latestRequest.current) return;

      setSearchResults(result.books);
      setTotalItems(result.totalItems);
    } catch (error) {
      if (requestId !== latestRequest.current) return;

      console.error('Search error:', error);
      setSearchResults([]);
      setTotalItems(0);
      setFailedSearch({ query, page });
    } finally {
      if (requestId === latestRequest.current) {
        setIsLoading(false);
      }
    }
  }, [setIsLoading, setSearchQuery, setCurrentPage, setSearchResults, setTotalItems]);

  const invalidateSearch = useCallback(() => {
    latestRequest.current++;
    setIsLoading(false);
  }, [setIsLoading]);

  useEffect(() => {
    const { query, page } = initialSearch.current;
    if (query.trim()) {
      void performSearch(query, page);
    }

    return () => {
      clearTimeout(debounceTimer.current);
      invalidateSearch();
    };
  }, [invalidateSearch, performSearch]);

  const handleQueryChange = (query: string) => {
    setLocalQuery(query);
    clearTimeout(debounceTimer.current);
    invalidateSearch();
    setFailedSearch(null);

    if (!query.trim()) {
      setSearchQuery('');
      setCurrentPage(1);
      setSearchResults([]);
      setTotalItems(0);
      return;
    }

    debounceTimer.current = setTimeout(() => {
      void performSearch(query, 1);
    }, 500);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    clearTimeout(debounceTimer.current);

    if (localQuery.trim()) {
      void performSearch(localQuery, 1);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (searchQuery.trim() && localQuery === searchQuery) {
      void performSearch(searchQuery, newPage);
    }
  };

  const totalPages = Math.ceil(totalItems / 20);

  return (
    <div className="shelf-search-page max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <section className="shelf-hero" aria-labelledby="shelf-search-heading">
        <div className="shelf-hero-content">
          <p className="shelf-kicker"><span /> КНИЖНЫЙ КАТАЛОГ</p>
          <h1 id="shelf-search-heading">Поиск книг<span aria-hidden="true">.</span></h1>
          <p className="shelf-hero-copy">Найдите следующую книгу по названию или автору и сохраните её в своей библиотеке.</p>
          <form onSubmit={handleSearch} className="shelf-search-form">
            <div className="shelf-search-controls">
              <div className="flex-1 min-w-0 relative">
                <Search aria-hidden="true" className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400" size={20} />
                <input
                  type="text"
                  ref={searchInput}
                  aria-label="Поиск книг по названию, автору или ключевым словам"
                  value={localQuery}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  placeholder="Книга или автор"
                  className="shelf-search-input"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading && localQuery === searchQuery && currentPage === 1}
                className="shelf-primary shelf-search-submit"
              >
                {isLoading ? (
                  <>
                    <Loader2 aria-hidden="true" size={20} className="animate-spin" />
                    <span>Поиск...</span>
                  </>
                ) : (
                  <>
                    <Search size={20} aria-hidden="true" />
                    <span>Поиск</span>
                  </>
                )}
              </button>
            </div>
          </form>
          <div className="shelf-suggestions">
            <span>Попробуйте:</span>
            {['Лев Толстой', 'Фантастика', 'Детективы'].map((query) => (
              <button key={query} type="button" onClick={() => {
                clearTimeout(debounceTimer.current);
                setLocalQuery(query);
                void performSearch(query, 1);
              }}>{query}</button>
            ))}
          </div>
        </div>
        <div className="shelf-art" aria-hidden="true">
          <div className="shelf-orbit" />
          <div className="shelf-spine shelf-spine-a"><span>01</span><i /></div>
          <div className="shelf-spine shelf-spine-b"><span>02</span><BookOpen size={34} strokeWidth={1.2} /><i /></div>
          <div className="shelf-spine shelf-spine-c"><span>03</span><i /></div>
          <div className="shelf-art-label"><Sparkles size={14} /> ТВОЯ КНИЖНАЯ ПОЛКА</div>
        </div>
      </section>
      
      {/* Результаты поиска */}
      {isLoading && searchResults.length === 0 ? (
        <div className="shelf-state text-center">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
            <Loader2 aria-hidden="true" size={32} className="animate-spin" />
          </div>
          <p role="status" className="text-slate-600 text-lg font-medium">Поиск книг...</p>
        </div>
      ) : failedSearch ? (
        <div className="shelf-state text-center">
          <div role="alert">
            <h2 className="text-xl font-semibold text-slate-800 mb-2">Не удалось выполнить поиск</h2>
            <p className="text-slate-600 max-w-md mx-auto">
              Попробуйте выполнить поиск ещё раз.
            </p>
          </div>
          <button
            type="button"
            onClick={(event) => {
              if (event.detail === 0) {
                searchInput.current?.focus({ preventScroll: true });
              }
              void performSearch(failedSearch.query, failedSearch.page);
            }}
            disabled={localQuery !== failedSearch.query}
            className="mt-6 rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
          >
            Повторить поиск
          </button>
        </div>
      ) : searchResults.length > 0 ? (
        <>
          {/* Статистика */}
          <div className="mb-8">
            <div className="bg-white/80 backdrop-blur-md rounded-2xl p-6 border border-slate-200/50 shadow-lg">
              <div className="flex items-center gap-3 mb-2">
                <BookOpen aria-hidden="true" size={20} className="text-blue-500" />
                <h2 className="text-xl font-semibold text-slate-800">Результаты поиска</h2>
              </div>
              <p role="status" className="text-slate-600">
                Найдено <span className="font-semibold text-blue-600">{totalItems.toLocaleString('ru-RU')}</span> книг
                {searchQuery && (
                  <span> по запросу <span className="font-semibold text-slate-800">"{searchQuery}"</span></span>
                )}
              </p>
            </div>
          </div>
          
          {/* Сетка книг */}
          <div className="shelf-results-grid">
            {searchResults.map((book: Book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>
          
          {/* Пагинация */}
          {totalPages > 1 && (
            <div className="shelf-pagination flex flex-wrap justify-center items-center gap-3">
              <button
                type="button"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={isLoading || localQuery !== searchQuery || currentPage <= 1}
                className="px-6 py-3 border-2 border-slate-200 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 font-medium"
              >
                ← Назад
              </button>
              
              <div className="bg-white/80 backdrop-blur-md rounded-xl px-6 py-3 border border-slate-200/50 shadow-lg">
                <span className="text-slate-700 font-semibold">
                  Страница {currentPage} из {totalPages}
                </span>
              </div>
              
              <button
                type="button"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={isLoading || localQuery !== searchQuery || currentPage >= totalPages}
                className="px-6 py-3 border-2 border-slate-200 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 font-medium"
              >
                Вперед →
              </button>
            </div>
          )}
        </>
      ) : searchQuery ? (
        <div className="shelf-state text-center">
          <div className="w-16 h-16 bg-gradient-to-br from-slate-400 to-slate-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
            <BookOpen aria-hidden="true" size={32} className="text-white" />
          </div>
          <h3 className="text-xl font-semibold text-slate-800 mb-2">Книги не найдены</h3>
          <p className="text-slate-600 max-w-md mx-auto">
            {currentPage > 1
              ? 'На этой странице больше нет книг. Вернитесь к началу результатов.'
              : 'Попробуйте изменить поисковый запрос или использовать другие ключевые слова'}
          </p>
          {currentPage > 1 && (
            <button
              type="button"
              onClick={() => handlePageChange(1)}
              disabled={isLoading || localQuery !== searchQuery}
              className="mt-6 rounded-xl bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              На первую страницу
            </button>
          )}
        </div>
      ) : (
        <div className="shelf-state text-center">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
            <Search aria-hidden="true" size={32} className="text-white" />
          </div>
          <h3 className="text-xl font-semibold text-slate-800 mb-2">Начните поиск</h3>
          <p className="text-slate-600">
            Введите поисковый запрос выше, чтобы найти интересные книги
          </p>
        </div>
      )}
    </div>
  );
}
