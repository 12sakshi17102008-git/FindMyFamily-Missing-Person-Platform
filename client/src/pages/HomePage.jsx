import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Lock,
  PhoneCall,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';

export function HomePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [trackCode, setTrackCode] = useState('');

  useEffect(() => {
    api
      .get('/api/public/stats')
      .then((res) => setData(res))
      .catch(() => {});
  }, []);

  const stats = data?.stats || {
    activeMissing: '—',
    activeFound: '—',
    reunified: '—',
    verifiedVolunteers: '—',
  };

  const handleTrackSubmit = (e) => {
    e.preventDefault();
    const cleaned = trackCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/track?code=${encodeURIComponent(cleaned)}`);
  };

  return (
    <div>
      <section className="hero">
        <div className="container">
          <div className="hero-grid">
            <div>
              <h1 className="hero-title">{t.hero.title}</h1>
              <p className="hero-desc">{t.hero.desc}</p>
              <div className="hero-actions">
                <Link to="/report/missing" className="btn btn-urgent btn-lg" id="hero-report-missing">
                  <AlertTriangle size={18} />
                  {t.hero.ctaMissing}
                </Link>
                <Link to="/report/found" className="btn btn-safe btn-lg" id="hero-report-found">
                  <UserCheck size={18} />
                  {t.hero.ctaFound}
                </Link>
                <Link to="/track" className="btn btn-secondary btn-lg" id="hero-track-btn">
                  <Search size={18} />
                  {t.hero.ctaTrack}
                </Link>
              </div>
              <div className="hero-assurances">
                <span><Lock size={15} color="#0F4C5C" /> {t.hero.assuranceEncrypted}</span>
                <span><ShieldCheck size={15} color="#1F6E54" /> {t.hero.assuranceAdmin}</span>
                <span><Sparkles size={15} color="#8A5A10" /> {t.hero.assuranceAi}</span>
              </div>
            </div>

            <div className="hero-media">
              <img
                src="/assets/hero-community-care.jpg"
                alt="Editorial illustration of a community help desk assisting families safely in India"
              />
              <div className="hero-media-caption">
                <span>{t.hero.captionLeft}</span>
                <strong>{t.hero.captionRight}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">{t.home.statsTitle}</h2>
              <p className="section-subtitle">{t.home.statsSubtitle}</p>
            </div>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value urgent">{stats.activeMissing}</div>
              <div className="stat-label">{t.home.statActiveMissing}</div>
            </div>
            <div className="stat-card">
              <div className="stat-value safe">{stats.activeFound}</div>
              <div className="stat-label">{t.home.statActiveFound}</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.reunified}</div>
              <div className="stat-label">{t.home.statReunified}</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.verifiedVolunteers}</div>
              <div className="stat-label">{t.home.statVolunteers}</div>
            </div>
          </div>

          <div className="grid-2 mt-3">
            <div className="card" style={{ borderColor: '#e9c4bc', background: 'var(--urgent-soft)' }}>
              <h3 style={{ margin: '0 0 8px', color: 'var(--urgent)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <PhoneCall size={18} /> {t.home.emergencyCardTitle}
              </h3>
              <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--ink)' }}>
                {t.home.emergencyCardDesc}
              </p>
              <div className="flex-row">
                <a href="tel:112" className="btn btn-urgent btn-sm">{t.home.callPolice}</a>
                <a href="tel:1098" className="btn btn-primary btn-sm">{t.home.callChildline}</a>
                <Link to="/report/found" className="btn btn-secondary btn-sm">
                  {t.hero.ctaFound} <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div className="card card-warm">
              <h3 style={{ margin: '0 0 6px' }}>{t.home.trackInlineTitle}</h3>
              <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--ink-secondary)' }}>
                {t.home.trackInlineDesc}
              </p>
              <form onSubmit={handleTrackSubmit} className="flex-row">
                <input
                  type="text"
                  className="input mono"
                  style={{ flex: 1, minWidth: 200 }}
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  placeholder={t.home.trackInlinePlaceholder}
                  aria-label="Tracking code"
                />
                <button type="submit" className="btn btn-primary">
                  <Search size={15} /> {t.home.trackInlineBtn}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      <section className="section" style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">{t.home.howTitle}</h2>
          </div>
          <div className="grid-2">
            <div className="card card-warm">
              <h3 style={{ margin: '0 0 6px', color: 'var(--primary)' }}>{t.home.step1Title}</h3>
              <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 14 }}>{t.home.step1Desc}</p>
            </div>
            <div className="card card-warm">
              <h3 style={{ margin: '0 0 6px', color: 'var(--primary)' }}>{t.home.step2Title}</h3>
              <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 14 }}>{t.home.step2Desc}</p>
            </div>
            <div className="card card-warm">
              <h3 style={{ margin: '0 0 6px', color: 'var(--primary)' }}>{t.home.step3Title}</h3>
              <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 14 }}>{t.home.step3Desc}</p>
            </div>
            <div className="card card-warm">
              <h3 style={{ margin: '0 0 6px', color: 'var(--primary)' }}>{t.home.step4Title}</h3>
              <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 14 }}>{t.home.step4Desc}</p>
            </div>
          </div>
        </div>
      </section>

      {data?.regionSummary?.length > 0 && (
        <section className="section">
          <div className="container">
            <div className="section-header">
              <div>
                <h2 className="section-title">{t.home.regionTitle}</h2>
                <p className="section-subtitle">{t.home.regionSubtitle}</p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t.home.colState}</th>
                    <th>{t.home.colMissing}</th>
                    <th>{t.home.colFound}</th>
                    <th>{t.home.colReunified}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.regionSummary.map((row) => (
                    <tr key={row.state}>
                      <td><strong>{row.state}</strong></td>
                      <td>{row.active_missing}</td>
                      <td>{row.active_found}</td>
                      <td style={{ color: 'var(--safe)', fontWeight: 700 }}>{row.reunified}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
