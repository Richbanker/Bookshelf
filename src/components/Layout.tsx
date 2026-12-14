import type { ReactNode } from 'react';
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
  return (
    <div className="bookshelf">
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
      <main className="shelf-main">{children}</main>
      <footer className="shelf-footer">
        <div><span className="shelf-footer-name"><BookOpen size={17} aria-hidden="true" /> Bookshelf</span><span>Личная библиотека · Richbanker</span></div>
      </footer>
    </div>
  );
}
