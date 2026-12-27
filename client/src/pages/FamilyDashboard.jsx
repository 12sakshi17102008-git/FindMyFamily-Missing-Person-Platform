import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, FilePlus2, ShieldCheck } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function FamilyDashboard() {
  const { user, notifications, markRead, refreshNotifications } = useAuth();
  const { lang, t } = useI18n();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    api
      .get('/api/reports/mine')
      .then((res) => setReports(res.reports || []))
      .catch(() => {})
      .finally(() => setLoading(false));
    refreshNotifications();
  }, [user, refreshNotifications]);

  if (!user) {
    return (
      <div className="container" style={{ padding: '48px 20px', textAlign: 'center' }}>
        <p>Please sign in to view your reports.</p>
        <Link to="/auth" className="btn btn-primary">{t.nav.login}</Link>
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingBottom: 40 }}>
      <div className="page-header flex-between">
        <div>
          <h1 className="page-title">{t.family.title}</h1>
          <p className="page-subtitle">{t.family.sub}</p>
        </div>
        <div className="flex-row">
          <Link to="/report/missing" className="btn btn-urgent btn-sm">
            <AlertTriangle size={15} /> {t.family.newMissing}
          </Link>
          <Link to="/report/found" className="btn btn-safe btn-sm">
            <FilePlus2 size={15} /> {t.family.newFound}
          </Link>
        </div>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 0.9fr)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {loading ? (
            <div className="card">Loading your protected reports…</div>
          ) : reports.length === 0 ? (
            <div className="card empty-state">
              <ShieldCheck size={34} color="#0F4C5C" style={{ margin: '0 auto 10px' }} />
              <p>{t.family.emptyReports}</p>
              <Link to="/report/missing" className="btn btn-urgent btn-sm">{t.family.newMissing}</Link>
            </div>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="card">
                <div className="flex-between mb-1">
                  <div className="flex-row">
                    <span className="mono" style={{ fontWeight: 800, color: 'var(--primary)' }}>
                      {r.trackingCode}
                    </span>
                    <StatusBadge value={r.reportType} />
                    <StatusBadge value={r.status} />
                    <StatusBadge value={r.urgency} />
                  </div>
                </div>
                <div style={{ fontWeight: 700, fontSize: 16, marginTop: 6 }}>
                  {r.personName}
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                  {r.district}, {r.state} • {r.landmarkPublic} • Age {r.approxAgeMin}–{r.approxAgeMax}
                </div>
                {r.escalatedMatchCount > 0 && (
                  <div className="banner banner-info mt-2">
                    <ShieldCheck size={16} />
                    <span>{t.family.escalatedNotice} ({r.escalatedMatchCount})</span>
                  </div>
                )}
                <div className="flex-between mt-2">
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {new Date(r.updatedAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}
                  </span>
                  <Link to={`/reports/${r.id}`} className="btn btn-secondary btn-sm">
                    {t.family.viewDetails}
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="card" style={{ alignSelf: 'start' }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={17} color="#0F4C5C" /> {t.family.notificationsTitle}
          </h2>
          {notifications.length === 0 ? (
            <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>{t.nav.noNotifications}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {notifications.slice(0, 8).map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.isRead && markRead(n.id)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: n.isRead ? 'var(--bg)' : 'var(--primary-soft)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{lang === 'hi' ? n.titleHi : n.titleEn}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    {lang === 'hi' ? n.bodyHi : n.bodyEn}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
