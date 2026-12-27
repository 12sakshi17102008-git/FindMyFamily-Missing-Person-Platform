import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, History, Lock, ShieldAlert, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toast.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ProtectedPhoto } from '../components/ProtectedPhoto.jsx';

export function AdminDashboard() {
  const { user, refreshNotifications } = useAuth();
  const { lang, t } = useI18n();
  const { pushToast } = useToast();

  const [tab, setTab] = useState('reports');
  const [overview, setOverview] = useState(null);
  const [reports, setReports] = useState([]);
  const [matches, setMatches] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [scanning, setScanning] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [ov, rep, mat, vol, aud] = await Promise.all([
        api.get('/api/admin/overview'),
        api.get('/api/admin/reports'),
        api.get('/api/matches'),
        api.get('/api/admin/volunteers'),
        api.get('/api/admin/audit-logs?limit=60'),
      ]);
      setOverview(ov);
      setReports(rep.reports || []);
      setMatches(mat.suggestions || []);
      setVolunteers(vol.volunteers || []);
      setLogs(aud.logs || []);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    if (user?.role === 'admin') loadAll();
  }, [user, loadAll]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="container" style={{ padding: '48px 20px', textAlign: 'center' }}>
        <Lock size={34} color="#B8422C" style={{ margin: '0 auto 10px' }} />
        <p>Administrator access required.</p>
        <Link to="/auth" className="btn btn-primary">{t.nav.login}</Link>
      </div>
    );
  }

  const updateReportStatus = async (reportId, status) => {
    try {
      await api.patch(`/api/admin/reports/${reportId}/status`, { status, notifyFamily: true });
      pushToast(`Report status updated to ${status}`, 'success');
      await loadAll();
      await refreshNotifications();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const runGlobalScan = async () => {
    setScanning(true);
    try {
      const res = await api.post('/api/matches/scan', {});
      pushToast(`Scan complete: ${res.suggestionsUpserted} advisory suggestion(s) refreshed.`, 'success');
      await loadAll();
    } catch (err) {
      pushToast(err.message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const decideMatch = async (matchId, status) => {
    try {
      await api.patch(`/api/matches/${matchId}/decision`, { status });
      pushToast(`Match suggestion marked ${status}`, 'success');
      await loadAll();
      await refreshNotifications();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const updateVolunteer = async (vol, verificationStatus) => {
    try {
      await api.patch(`/api/admin/volunteers/${vol.id}`, {
        verificationStatus,
        assignedState: vol.assignedState,
        assignedDistrict: vol.assignedDistrict,
      });
      pushToast(`Volunteer marked ${verificationStatus}`, 'success');
      await loadAll();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const counts = overview?.counts || {};
  const sys = overview?.systemStatus || {};

  return (
    <div className="container" style={{ paddingBottom: 48 }}>
      <div className="page-header flex-between">
        <div>
          <h1 className="page-title">{t.admin.title}</h1>
          <p className="page-subtitle">{t.admin.sub}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={runGlobalScan} disabled={scanning}>
          <Sparkles size={16} />
          {scanning ? t.admin.scanning : t.admin.runGlobalScan}
        </button>
      </div>

      <div className="stats-grid mb-3" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="stat-card">
          <div className="stat-value urgent">{counts.pendingReports ?? '—'}</div>
          <div className="stat-label">{t.admin.pendingReports}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.activeMissing ?? '—'} / {counts.activeFound ?? '—'}</div>
          <div className="stat-label">{t.admin.activeMissing} / {t.admin.activeFound}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.pendingMatches ?? '—'}</div>
          <div className="stat-label">{t.admin.pendingMatches}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{counts.pendingVolunteers ?? '—'}</div>
          <div className="stat-label">{t.admin.pendingVolunteers}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value safe">{counts.reunified ?? '—'}</div>
          <div className="stat-label">{t.admin.reunified}</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>
            <div>{t.admin.vaultLabel}: <span style={{ color: 'var(--safe)' }}>{sys.encryptionAtRest || 'Active'}</span></div>
            <div style={{ marginTop: 4 }}>{t.admin.smtpLabel}: {sys.smtpConfigured ? t.admin.configured : t.admin.notConfigured}</div>
            <div style={{ marginTop: 4 }}>{t.admin.mapsLabel}: {sys.googleMapsServerConfigured ? t.admin.configured : t.admin.notConfigured}</div>
          </div>
          <div className="stat-label">{t.admin.systemHealth}</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'reports' ? 'active' : ''}`} onClick={() => setTab('reports')}>
          <ShieldCheck size={15} /> {t.admin.tabReports} ({reports.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'matches' ? 'active' : ''}`} onClick={() => setTab('matches')}>
          <Sparkles size={15} /> {t.admin.tabMatches} ({matches.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'volunteers' ? 'active' : ''}`} onClick={() => setTab('volunteers')}>
          <Users size={15} /> {t.admin.tabVolunteers} ({volunteers.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>
          <History size={15} /> {t.admin.tabAudit} ({logs.length})
        </button>
      </div>

      {tab === 'reports' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code &amp; Type</th>
                <th>Protected Record</th>
                <th>Region</th>
                <th>Status &amp; Priority</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/reports/${r.id}`} className="mono" style={{ fontWeight: 700 }}>
                      {r.trackingCode}
                    </Link>
                    <div className="mt-1"><StatusBadge value={r.reportType} /></div>
                  </td>
                  <td>
                    <strong>{r.personName}</strong>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Age {r.approxAgeMin}–{r.approxAgeMax} • {r.gender} • {r.hasPhoto ? 'Encrypted Photo' : 'No Photo'}
                    </div>
                  </td>
                  <td>
                    <div>{r.district}, {r.state}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{r.landmarkPublic}</div>
                  </td>
                  <td>
                    <div className="flex-row">
                      <StatusBadge value={r.status} />
                      <StatusBadge value={r.urgency} />
                    </div>
                  </td>
                  <td>
                    <div className="flex-row">
                      {r.status !== 'verified_active' && r.status !== 'reunified' && (
                        <button type="button" className="btn btn-safe btn-sm" onClick={() => updateReportStatus(r.id, 'verified_active')}>
                          {t.admin.approveVerify}
                        </button>
                      )}
                      {r.status === 'submitted' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateReportStatus(r.id, 'needs_info')}>
                          {t.admin.needsInfo}
                        </button>
                      )}
                      {r.status !== 'reunified' && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => updateReportStatus(r.id, 'reunified')}>
                          {t.admin.markReunified}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'matches' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="banner banner-warn">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t.admin.aiDisclaimer}</span>
          </div>

          {matches.length === 0 ? (
            <div className="card empty-state">No candidate suggestions found yet. Click “{t.admin.runGlobalScan}” to evaluate active pairs.</div>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="match-pair-card">
                <div className="flex-between mb-2">
                  <div className="flex-row">
                    <StatusBadge value={m.status} />
                    <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      Engine: <span className="mono">{m.engineVersion}</span>
                      {m.distanceKm !== null ? ` • Distance: ~${m.distanceKm} km` : ''}
                    </span>
                  </div>
                </div>

                <div className="match-pair-grid">
                  <div>
                    <ProtectedPhoto photo={m.missing.photoUrl ? { url: m.missing.photoUrl } : null} alt={m.missing.trackingCode} />
                    <div className="mt-1">
                      <Link to={`/reports/${m.missing.id}`} className="mono" style={{ fontWeight: 700 }}>{m.missing.trackingCode}</Link>{' '}
                      <StatusBadge value="missing" />
                    </div>
                    <div style={{ fontWeight: 700, marginTop: 2 }}>{m.missing.displayName}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      Age {m.missing.ageRange} • {m.missing.gender} • {m.missing.district}, {m.missing.state}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>{m.missing.clothingDesc}</div>
                  </div>

                  <div className="score-pill">
                    <strong>{m.overallScore}%</strong>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-secondary)' }}>ADVISORY</span>
                    <div style={{ marginTop: 8, fontSize: 11.5, textAlign: 'left', color: 'var(--ink-secondary)' }}>
                      <div>Visual: <b>{m.visualScore}%</b></div>
                      <div>Hash: {m.hashScore}%</div>
                      <div>Color: {m.colorScore}%</div>
                      <div>Edge: {m.edgeScore}%</div>
                      <div>Meta: <b>{m.metaScore}%</b></div>
                    </div>
                  </div>

                  <div>
                    <ProtectedPhoto photo={m.found.photoUrl ? { url: m.found.photoUrl } : null} alt={m.found.trackingCode} />
                    <div className="mt-1">
                      <Link to={`/reports/${m.found.id}`} className="mono" style={{ fontWeight: 700 }}>{m.found.trackingCode}</Link>{' '}
                      <StatusBadge value="found" />
                    </div>
                    <div style={{ fontWeight: 700, marginTop: 2 }}>{m.found.displayName}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      Age {m.found.ageRange} • {m.found.gender} • {m.found.district}, {m.found.state}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>{m.found.clothingDesc}</div>
                  </div>
                </div>

                <div className="flex-row mt-2">
                  {(m.factors || []).map((f, i) => (
                    <span key={i} className={`factor-chip ${f.weight === 'positive' ? 'positive' : f.weight === 'caution' ? 'caution' : ''}`}>
                      {lang === 'hi' ? f.labelHi : f.labelEn}
                    </span>
                  ))}
                </div>

                <div className="flex-row mt-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => decideMatch(m.id, 'escalated_to_police')}>
                    {t.admin.escalatePolice}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => decideMatch(m.id, 'escalated_to_family')}>
                    {t.admin.escalateFamily}
                  </button>
                  <button type="button" className="btn btn-safe btn-sm" onClick={() => decideMatch(m.id, 'confirmed_reunification')}>
                    <CheckCircle2 size={14} /> {t.admin.confirmReunion}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => decideMatch(m.id, 'dismissed')}>
                    {t.admin.dismissMatch}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'volunteers' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Volunteer &amp; Organization</th>
                <th>Assigned Region</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {volunteers.map((v) => (
                <tr key={v.id}>
                  <td>
                    <strong>{v.fullName}</strong>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{v.email} • {v.organization || 'Independent'}</div>
                  </td>
                  <td>{v.assignedDistrict ? `${v.assignedDistrict}, ` : ''}{v.assignedState || 'National'}</td>
                  <td><StatusBadge value={v.verificationStatus} /></td>
                  <td>
                    <div className="flex-row">
                      {v.verificationStatus !== 'verified' && (
                        <button type="button" className="btn btn-safe btn-sm" onClick={() => updateVolunteer(v, 'verified')}>
                          {t.admin.approveVolunteer}
                        </button>
                      )}
                      {v.verificationStatus !== 'suspended' && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateVolunteer(v, 'suspended')}>
                          {t.admin.suspendVolunteer}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="mono">{new Date(l.createdAt).toLocaleString()}</td>
                  <td>{l.actorEmail} <span className="badge badge-standard">{l.actorRole}</span></td>
                  <td className="mono" style={{ fontWeight: 700 }}>{l.action}</td>
                  <td className="mono">{l.targetType}{l.targetId ? `:${String(l.targetId).slice(0, 8)}` : ''}</td>
                  <td className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {l.metadata ? JSON.stringify(l.metadata) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
