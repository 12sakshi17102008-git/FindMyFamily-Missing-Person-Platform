import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ProtectedPhoto } from '../components/ProtectedPhoto.jsx';

export function VolunteerDashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [tab, setTab] = useState('queue');
  const [queueData, setQueueData] = useState(null);
  const [matches, setMatches] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user || user.role !== 'volunteer' || user.verificationStatus !== 'verified') return;
    api
      .get('/api/volunteer/queue')
      .then((res) => setQueueData(res))
      .catch((err) => setError(err.message));

    api
      .get('/api/matches')
      .then((res) => setMatches(res.suggestions || []))
      .catch(() => {});
  }, [user]);

  if (!user || (user.role !== 'volunteer' && user.role !== 'admin')) {
    return (
      <div className="container" style={{ padding: '48px 20px', textAlign: 'center' }}>
        <p>Volunteer Help Desk authorization required.</p>
        <Link to="/auth" className="btn btn-primary">{t.nav.login}</Link>
      </div>
    );
  }

  if (user.role === 'volunteer' && user.verificationStatus === 'pending') {
    return (
      <div className="container" style={{ maxWidth: 680, padding: '48px 20px' }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <Lock size={38} color="#8A5A10" style={{ margin: '0 auto 12px' }} />
          <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>{t.volunteer.pendingTitle}</h1>
          <p style={{ margin: '0 0 20px', color: 'var(--ink-secondary)' }}>{t.volunteer.pendingDesc}</p>
          <div className="flex-row" style={{ justifyContent: 'center' }}>
            <Link to="/report/found" className="btn btn-safe">{t.nav.reportFound}</Link>
            <a href="tel:1098" className="btn btn-secondary">Call Childline 1098</a>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'volunteer' && user.verificationStatus === 'suspended') {
    return (
      <div className="container" style={{ maxWidth: 680, padding: '48px 20px' }}>
        <div className="banner banner-urgent">
          <ShieldAlert size={20} />
          <div>
            <strong>{t.volunteer.suspendedTitle}</strong>
            <div>{t.volunteer.suspendedDesc}</div>
          </div>
        </div>
      </div>
    );
  }

  const summary = queueData?.summary || {
    assignedRegion: user.assignedState || 'National Desk',
    totalAssigned: 0,
    activeMissing: 0,
    activeFound: 0,
    criticalMinors: 0,
  };

  return (
    <div className="container" style={{ paddingBottom: 40 }}>
      <div className="page-header flex-between">
        <div>
          <h1 className="page-title">{t.volunteer.title}</h1>
          <p className="page-subtitle">{t.volunteer.sub}</p>
        </div>
        <span className="badge badge-verified">
          {t.volunteer.regionLabel}: {summary.assignedRegion}
        </span>
      </div>

      <div className="banner banner-warn mb-3">
        <Lock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>{t.volunteer.maskedBanner}</span>
      </div>

      {error && <div className="banner banner-urgent mb-3">{error}</div>}

      <div className="stats-grid mb-3">
        <div className="stat-card">
          <div className="stat-value">{summary.totalAssigned}</div>
          <div className="stat-label">{t.volunteer.totalAssigned}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value urgent">{summary.activeMissing}</div>
          <div className="stat-label">{t.volunteer.activeMissing}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value safe">{summary.activeFound}</div>
          <div className="stat-label">{t.volunteer.activeFound}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value urgent">{summary.criticalMinors}</div>
          <div className="stat-label">{t.volunteer.criticalMinors}</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
          {t.volunteer.tabQueue} ({queueData?.reports?.length || 0})
        </button>
        <button type="button" className={`tab-btn ${tab === 'matches' ? 'active' : ''}`} onClick={() => setTab('matches')}>
          <Sparkles size={15} /> {t.volunteer.tabMatches} ({matches.length})
        </button>
      </div>

      {tab === 'queue' && (
        <div className="grid-3">
          {(queueData?.reports || []).map((r) => (
            <div key={r.id} className="card card-compact" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <ProtectedPhoto photo={r.photo} alt={r.trackingCode} watermarked />
              <div className="flex-row">
                <span className="mono" style={{ fontWeight: 700 }}>{r.trackingCode}</span>
                <StatusBadge value={r.reportType} />
                <StatusBadge value={r.status} />
              </div>
              <div style={{ fontWeight: 700 }}>{r.personName}</div>
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                {r.district}, {r.state} • {r.landmarkPublic}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                Phone (Masked): {r.contactPhone}
                {Number.isFinite(r.lat) && Number.isFinite(r.lng) && (
                  <span> • Zone: ~{r.lat.toFixed(2)}, {r.lng.toFixed(2)}</span>
                )}
              </div>
              <Link to={`/reports/${r.id}`} className="btn btn-secondary btn-sm mt-1">
                {t.family.viewDetails}
              </Link>
            </div>
          ))}
        </div>
      )}

      {tab === 'matches' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="banner banner-info">
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>{t.admin.aiDisclaimer}</span>
          </div>
          {matches.length === 0 ? (
            <div className="card empty-state">No advisory similarity suggestions in your assigned region yet.</div>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="match-pair-card">
                <div className="flex-between mb-2">
                  <span className="mono" style={{ fontWeight: 700 }}>{m.missing.trackingCode} ↔ {m.found.trackingCode}</span>
                  <StatusBadge value={m.status} />
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  Advisory Score: <strong>{m.overallScore}%</strong> • Visual: {m.visualScore}% • Metadata: {m.metaScore}%
                  {m.distanceKm !== null ? ` • ~${m.distanceKm} km apart` : ''}
                </div>
                <div className="flex-row mt-2">
                  <Link to={`/reports/${m.missing.id}`} className="btn btn-secondary btn-sm">Inspect {m.missing.trackingCode}</Link>
                  <Link to={`/reports/${m.found.id}`} className="btn btn-secondary btn-sm">Inspect {m.found.trackingCode}</Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
