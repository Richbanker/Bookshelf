import { useLocation, useParams, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getBookDetails } from '../api/googleBooks';
import type { Book } from '../store/useBookStore';
import { useBookStore } from '../store/useBookStore';
import { BookOpen, User, Calendar } from 'lucide-react';

function formatPublicationDate(value: string): string {
  if (/^\d{4}$/.test(value)) return value;
  const monthOnly = /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  if (!monthOnly && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const dateString = monthOnly ? `${value}-01` : value;
  const date = new Date(`${dateString}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateString) return value;
  return date.toLocaleDateString('ru-RU', monthOnly
    ? { month: 'long', year: 'numeric', timeZone: 'UTC' }
    : { timeZone: 'UTC' });
}

export default function BookPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { key } = useLocation();

  const goBack = () => {
    if (key === 'default') {
      navigate('/', { replace: true });
    } else {
      navigate(-1);
    }
  };
  const searchResults = useBookStore((s) => s.searchResults);
  const getFavoriteBooks = useBookStore((s) => s.getFavoriteBooks);
  const getReadBooks = useBookStore((s) => s.getReadBooks);
  const getWantToReadBooks = useBookStore((s) => s.getWantToReadBooks);

  // Ищем книгу по id во всех списках
  const cachedBook =
    searchResults.find((b) => b.id === id) ||
    getFavoriteBooks().find((b) => b.id === id) ||
    getWantToReadBooks().find((b) => b.id === id) ||
    getReadBooks().find((b) => b.id === id);

  const [loadedBook, setLoadedBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failedCover, setFailedCover] = useState<string>();
  useEffect(() => {
    let active = true;
    setLoadedBook(null);
    setFailed(false);
    if (!id || cachedBook) {
      setLoading(false);
      return;
    }
    setLoading(true);
    getBookDetails(id).then((result) => {
      if (!active) return;
      if (result.id !== id) {
        setFailed(true);
        return;
      }
      setLoadedBook(result);
    })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, cachedBook, retry]);
  const book = cachedBook || (loadedBook?.id === id ? loadedBook : null);

  if (!book && (loading || !failed)) return <p role="status" className="text-center py-16">Загрузка книги...</p>;

  if (!book) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <BookOpen size={48} className="text-slate-400 mb-4" />
        <h2 className="text-2xl font-bold mb-2">Не удалось загрузить книгу</h2>
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setLoading(true);
            setRetry(value => value + 1);
          }}
          className="mt-4 px-6 py-2 bg-blue-500 text-white rounded-xl hover:bg-blue-600 transition"
        >
          Повторить загрузку
        </button>
        <button type="button" onClick={goBack} className="mt-4 px-6 py-2 bg-blue-500 text-white rounded-xl hover:bg-blue-600 transition">Назад</button>
      </div>
    );
  }

  return (
    <div className="shelf-details shelf-tone-sky shelf-container">
      <button type="button" onClick={goBack} className="shelf-details-back">← Назад</button>
      <article className="shelf-detail-panel" aria-labelledby="book-detail-title">
        <div className="shelf-detail-cover">
          {book.imageUrl && failedCover !== book.imageUrl ? (
            <img loading="lazy" decoding="async" src={book.imageUrl} alt={book.title} onError={() => setFailedCover(book.imageUrl)} />
          ) : (
            <div className="shelf-detail-placeholder"><BookOpen size={42} aria-hidden="true" /></div>
          )}
        </div>
        <div className="shelf-detail-heading">
          <p className="shelf-kicker"><span /> КАРТОЧКА КНИГИ</p>
          <h1 id="book-detail-title">{book.title}</h1>
          {book.authors && (
            <div className="shelf-detail-meta">
              <User size={17} aria-hidden="true" />
              <span>{book.authors.join(', ')}</span>
            </div>
          )}
          {book.publishedDate && (
            <div className="shelf-detail-meta">
              <Calendar size={16} aria-hidden="true" />
              <span>{formatPublicationDate(book.publishedDate)}</span>
            </div>
          )}
        </div>
        <div className="shelf-detail-body">
          {book.description && (
            <>
              <h2>О книге</h2>
              <p className="whitespace-pre-line">{book.description}</p>
            </>
          )}
          {book.previewLink && (
            <a href={book.previewLink} target="_blank" rel="noopener noreferrer" className="shelf-primary shelf-detail-action">
              Читать фрагмент
            </a>
          )}
        </div>
      </article>
    </div>
  );
}
