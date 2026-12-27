import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, ShieldAlert, UploadCloud } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toast.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ProtectedPhoto } from '../components/ProtectedPhoto.jsx';
import { MapPicker } from '../components/MapPicker.jsx';

export function ReportDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { lang, t } = useI18n();
  const { pushToast } = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/reports/${id}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setNoteBusy(true);
    try {
      await api.post(`/api/reports/${id}/events`, {
        note: note.trim(),
        eventType: user.role === 'family' ? 'family_update' : 'verification_note',
      });
      setNote('');
      pushToast('Update logged securely.', 'success');
      await load();
    } catch (err) {
      pushToast(err.message, 'error');
    } finally {
      setNoteBusy(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('photo', file);
    try {
      await api.post(`/api/reports/${id}/photo`, fd);
      pushToast('Photo sanitized, encrypted, and indexed.', 'success');
      await load();
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  if (loading) {
    return <div className="container" style={{ padding: '40px 20px' }}>Loading protected record…</div>;
  }

  if (error || !data?.report) {
    return (
      <div className="container" style={{ padding: '40px 20px' }}>
        <div className="banner banner-urgent">
          <Lock size={18} />
          <span>{error || 'Report unavailable.'}</span>
        </div>
        <Link to="/dashboard" className="btn btn-secondary mt-2"><ArrowLeft size={15} /> {t.detail.back}</Link>
      </div>
    );
  }

  const { report, events = [], matches = [] } = data;
  const canUploadPhoto = report.accessLevel === 'owner' || report.accessLevel === 'full';

  return (
    <div className="container" style={{ paddingBottom: 44 }}>
      <div className="page-header">
        <Link
          to={user.role === 'admin' ? '/admin' : user.role === 'volunteer' ? '/volunteer' : '/dashboard'}
          className="btn btn-ghost btn-sm mb-1"
        >
          <ArrowLeft size={15} /> {t.detail.back}
        </Link>
        <div className="flex-between">
          <div>
            <h1 className="page-title" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <span className="mono">{report.trackingCode}</span>
              <StatusBadge value={report.reportType} />
              <StatusBadge value={report.status} />
              <StatusBadge value={report.urgency} />
            </h1>
            <p className="page-subtitle">
              {report.personName} • {report.district}, {report.state}
            </p>
          </div>
        </div>
      </div>

      {report.coordinatesCoarsened && (
        <div className="banner banner-warn mb-2">
          <ShieldAlert size={18} />
          <span>{t.volunteer.maskedBanner}</span>
        </div>
      )}

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 0.85fr) minmax(0, 1.35fr)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <ProtectedPhoto
              photo={report.photo}
              alt={report.trackingCode}
              watermarked={report.accessLevel === 'regional_masked'}
            />
            {canUploadPhoto && (
              <label className="btn btn-secondary btn-sm mt-2" style={{ width: '100%', cursor: 'pointer' }}>
                <UploadCloud size={15} /> {t.detail.uploadPhoto}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                  onChange={handlePhotoUpload}
                />
              </label>
            )}
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>{t.detail.detailsTitle}</h2>
            <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
              <div><strong>Name:</strong> {report.personName}</div>
              <div><strong>Age Range:</strong> {report.approxAgeMin}–{report.approxAgeMax} yrs ({report.isMinor ? 'Minor' : 'Adult'})</div>
              <div><strong>Gender:</strong> {report.gender}</div>
              {report.heightCm && <div><strong>Height:</strong> ~{report.heightCm} cm</div>}
              <div><strong>Languages:</strong> {report.languagesSpoken || '—'}</div>
              <div><strong>Clothing:</strong> {report.clothingDesc || '—'}</div>
              <div><strong>Identifying Marks:</strong> {report.complexionMarks || '—'}</div>
              <div><strong>Medical Notes:</strong> {report.medicalNotes || '—'}</div>
              <div><strong>Landmark:</strong> {report.landmarkPublic}</div>
              <div><strong>Restricted Address:</strong> {report.exactAddress || '—'}</div>
              <div><strong>Contact Phone:</strong> {report.contactPhone || '—'}</div>
              {report.shelterOrStation && <div><strong>Safe Shelter / Station:</strong> {report.shelterOrStation}</div>}
              {report.policeRefNo && <div><strong>Police / CWC Ref:</strong> <span className="mono">{report.policeRefNo}</span></div>}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {Number.isFinite(report.lat) && Number.isFinite(report.lng) && (
            <div className="card card-compact">
              <MapPicker
                lat={report.lat}
                lng={report.lng}
                readOnly
                searchable={false}
                coarsened={report.coordinatesCoarsened}
                height={240}
              />
            </div>
          )}

          {matches.length > 0 && (
            <div className="card">
              <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>{t.detail.matchesTitle}</h2>
              {report.accessLevel === 'owner' ? (
                <div className="banner banner-info">
                  <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                  <div>
                    <div>{t.detail.familyMatchSafeText}</div>
                    {matches.map((m) => (
                      <div key={m.id} className="mt-1" style={{ fontSize: 12.5 }}>
                        <StatusBadge value={m.status} /> Region: {m.regionLabel}
                        {m.distanceKm !== null ? ` (~${m.distanceKm} km)` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {matches.map((m) => (
                    <div key={m.id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-warm)' }}>
                      <div className="flex-between">
                        <div className="mono" style={{ fontWeight: 700 }}>
                          {m.missingCode} ↔ {m.foundCode}
                        </div>
                        <StatusBadge value={m.status} />
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
                        Advisory Overall: <strong>{m.overallScore}%</strong> • Visual: {m.visualScore}% • Metadata: {m.metaScore}%
                        {m.distanceKm !== null ? ` • ~${m.distanceKm} km` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="card">
            <h2 style={{ margin: '0 0 14px', fontSize: 16 }}>{t.detail.timelineTitle}</h2>
            <div className="timeline mb-3">
              {events.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <span className="timeline-dot" />
                  <div className="timeline-date">
                    {new Date(ev.createdAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} • {ev.actorRole}
                  </div>
                  <div className="timeline-text">{lang === 'hi' ? ev.summaryHi : ev.summaryEn}</div>
                  {ev.internalNote && <div className="timeline-note">{ev.internalNote}</div>}
                </div>
              ))}
            </div>

            <form onSubmit={handleAddNote} style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <label htmlFor="detail-note" style={{ fontWeight: 700, fontSize: 13 }}>{t.detail.addNoteTitle}</label>
              <textarea
                id="detail-note"
                className="textarea mt-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.detail.notePlaceholder}
              />
              <button type="submit" className="btn btn-primary btn-sm mt-1" disabled={noteBusy || !note.trim()}>
                {t.detail.addNoteBtn}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
