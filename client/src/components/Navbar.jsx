import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { api } from '../api/client.js';

export function Navbar() {
  const { user, unreadCount, notifications, logout, markRead, markAllRead } = useAuth();
  const { lang, setLang, t } = useI18n();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const switchLang = async (next) => {
    setLang(next);
    if (user) {
      api.patch('/api/auth/preferences', { preferredLang: next }).catch(() => {});
    }
  };

  const handleLogout = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <span>
            {t.brandName}
            <span className="brand-sub">{t.brandTagline}</span>
          </span>
        </Link>

        <nav className={`nav-links ${menuOpen ? 'open' : ''}`} aria-label="Main navigation">
          <NavLink to="/" end className="nav-link" onClick={closeMenu}>
            {t.nav.home}
          </NavLink>
          <NavLink to="/report/missing" className="nav-link" onClick={closeMenu}>
            {t.nav.reportMissing}
          </NavLink>
          <NavLink to="/report/found" className="nav-link" onClick={closeMenu}>
            {t.nav.reportFound}
          </NavLink>
          <NavLink to="/track" className="nav-link" onClick={closeMenu}>
            {t.nav.track}
          </NavLink>
          {user && (
            <NavLink to="/dashboard" className="nav-link" onClick={closeMenu}>
              {t.nav.myReports}
            </NavLink>
          )}
          {user && user.role === 'volunteer' && (
            <NavLink to="/volunteer" className="nav-link" onClick={closeMenu}>
              {t.nav.volunteerDesk}
            </NavLink>
          )}
          {user && user.role === 'admin' && (
            <NavLink to="/admin" className="nav-link" onClick={closeMenu}>
              {t.nav.adminDesk}
            </NavLink>
          )}
        </nav>

        <div className="nav-actions">
          <div className="lang-toggle" role="group" aria-label="Language switch">
            <button
              type="button"
              id="lang-en-btn"
              className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
              onClick={() => switchLang('en')}
            >
              EN
            </button>
            <button
              type="button"
              id="lang-hi-btn"
              className={`lang-btn ${lang === 'hi' ? 'active' : ''}`}
              onClick={() => switchLang('hi')}
            >
              हिं
            </button>
          </div>

          {user ? (
            <>
              <div className="notif-wrapper" ref={notifRef}>
                <button
                  type="button"
                  id="notifications-bell-btn"
                  className="icon-btn"
                  aria-label={t.nav.notifications}
                  onClick={() => setNotifOpen((v) => !v)}
                >
                  <Bell size={18} />
                  {unreadCount > 0 && <span className="notif-count">{unreadCount}</span>}
                </button>
                {notifOpen && (
                  <div className="notif-popover" role="dialog" aria-label={t.nav.notifications}>
                    <div className="notif-popover-head">
                      <strong>{t.nav.notifications}</strong>
                      {unreadCount > 0 && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={markAllRead}>
                          {t.nav.markAllRead}
                        </button>
                      )}
                    </div>
                    <div className="notif-list">
                      {notifications.length === 0 ? (
                        <div className="empty-state">{t.nav.noNotifications}</div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`notif-item ${n.isRead ? '' : 'unread'}`}
                            onClick={() => {
                              if (!n.isRead) markRead(n.id);
                              if (n.reportId) {
                                setNotifOpen(false);
                                navigate(`/reports/${n.reportId}`);
                              }
                            }}
                          >
                            <div className="notif-item-title">{lang === 'hi' ? n.titleHi : n.titleEn}</div>
                            <div className="notif-item-body">{lang === 'hi' ? n.bodyHi : n.bodyEn}</div>
                            <div className="notif-item-meta">
                              {new Date(n.createdAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                id="logout-btn"
                className="btn btn-secondary btn-sm"
                onClick={handleLogout}
                title={user.email}
              >
                <LogOut size={14} />
                <span>{t.nav.logout}</span>
              </button>
            </>
          ) : (
            <Link to="/auth" className="btn btn-primary btn-sm" id="nav-login-btn">
              {t.nav.login}
            </Link>
          )}

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Toggle menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
    </header>
  );
}
