import { useRef, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowLeftRight, BookOpen, Bookmark, Heart, Search } from 'lucide-react';

const navItems = [
  { path: '/', label: 'Поиск', short: 'Поиск', icon: Search },
  { path: '/favorites', label: 'Избранное', short: 'Избранное', icon: Heart },
  { path: '/want-to-read', label: 'Хочу прочитать', short: 'Хочу', icon: Bookmark },
  { path: '/read', label: 'Прочитано', short: 'Прочитано', icon: BookOpen },
  { path: '/library-transfer', label: 'Перенос библиотеки', short: 'Перенос', icon: ArrowLeftRight },
];

export default function Layout({ children }: { children: ReactNode }) {
  const mainRef = useRef<HTMLElement>(null);
  return (
    <div className="bookshelf">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#0c2026] focus:p-3 focus:text-white"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        Перейти к основному содержимому
      </a>
      <header className="shelf-header">
        <div className="shelf-header-inner">
          <Link to="/" className="shelf-brand">
            <span className="shelf-mark"><BookOpen size={22} aria-hidden="true" /></span>
            <span>Bookshelf<small>Личная библиотека</small></span>
          </Link>
          <nav aria-label="Основная навигация" className="shelf-nav">
            {navItems.map(({ path, label, short, icon: Icon }) => (
              <NavLink key={path} to={path} end aria-label={label} className="shelf-nav-link">
                <Icon size={17} aria-hidden="true" />
                <span className="shelf-nav-label">{label}</span>
                <span className="shelf-nav-short" aria-hidden="true">{short}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" ref={mainRef} tabIndex={-1} className="shelf-main">{children}</main>
      <footer className="shelf-footer">
        <div><span className="shelf-footer-name"><BookOpen size={17} aria-hidden="true" /> Bookshelf</span><span>Личная библиотека · Richbanker</span></div>
      </footer>
    </div>
  );
}
