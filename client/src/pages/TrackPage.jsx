import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Search } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/index.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

export function TrackPage() {
  const { lang, t } = useI18n();
  const [params, setParams] = useSearchParams();
  const initialCode = params.get('code') || '';
  const [code, setCode] = useState(initialCode);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const lookup = async (targetCode) => {
    const clean = String(targetCode || '').trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const data = await api.get(`/api/public/track/${encodeURIComponent(clean)}`);
      setResult(data.tracking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialCode) lookup(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    setParams(clean ? { code: clean } : {});
    lookup(clean);
  };

  return (
    <div className="container" style={{ maxWidth: 820, paddingBottom: 40 }}>
      <div className="page-header">
        <h1 className="page-title">{t.track.title}</h1>
        <p className="page-subtitle">{t.track.sub}</p>
      </div>

      <div className="card mb-3">
        <form onSubmit={handleSubmit} className="flex-row">
          <input
            id="track-code-input"
            className="input mono"
            style={{ flex: 1, minWidth: 220, fontSize: 15 }}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t.track.placeholder}
          />
          <button type="submit" id="track-submit-btn" className="btn btn-primary" disabled={busy}>
            <Search size={16} />
            {busy ? '…' : t.track.button}
          </button>
        </form>
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--ink-muted)' }}>
          Demo codes:{' '}
          <button type="button" className="btn btn-ghost btn-sm mono" onClick={() => { setCode('FMF-M-2026-DL104A'); lookup('FMF-M-2026-DL104A'); }}>
            FMF-M-2026-DL104A
          </button>
          <button type="button" className="btn btn-ghost btn-sm mono" onClick={() => { setCode('FMF-M-2026-MH102R'); lookup('FMF-M-2026-MH102R'); }}>
            FMF-M-2026-MH102R
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-urgent mb-3" role="alert">
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="card">
          <div className="flex-between mb-2">
            <div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}>
                {result.trackingCode}
              </div>
              <div className="flex-row mt-1">
                <StatusBadge value={result.reportType} />
                <StatusBadge value={result.status} />
                <StatusBadge value={result.urgency} />
              </div>
            </div>
          </div>

          <div className="grid-2 mt-2 mb-3" style={{ fontSize: 14 }}>
            <div><strong>{t.track.district}:</strong> {result.district}, {result.state}</div>
            <div><strong>{t.track.incidentDate}:</strong> {result.incidentDate}</div>
            <div><strong>{t.track.lastUpdated}:</strong> {new Date(result.updatedAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}</div>
          </div>

          <h3 style={{ margin: '0 0 14px', fontSize: 16 }}>{t.track.timelineTitle}</h3>
          <div className="timeline">
            {result.milestones.map((m) => (
              <div key={m.id} className="timeline-item">
                <span className="timeline-dot" />
                <div className="timeline-date">
                  {new Date(m.createdAt).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}
                </div>
                <div className="timeline-text">{lang === 'hi' ? m.summaryHi : m.summaryEn}</div>
              </div>
            ))}
          </div>

          <div className="banner banner-info mt-3">
            <Lock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{t.track.privacyNote}:</strong>{' '}
              {lang === 'hi' ? result.privacyNoticeHi : result.privacyNoticeEn}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
