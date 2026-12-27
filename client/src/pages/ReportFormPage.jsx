import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Lock, MapPin, ShieldAlert, UploadCloud, User } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toast.jsx';
import { MapPicker } from '../components/MapPicker.jsx';

const INDIA_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu & Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export function ReportFormPage({ reportType = 'missing' }) {
  const { user, refreshNotifications } = useAuth();
  const { t } = useI18n();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const isMissing = reportType === 'missing';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const [form, setForm] = useState({
    personName: '',
    isMinor: true,
    urgency: isMissing ? 'urgent' : 'standard',
    approxAgeMin: isMissing ? '8' : '7',
    approxAgeMax: isMissing ? '9' : '9',
    gender: 'unknown',
    heightCm: '',
    languagesSpoken: 'Hindi',
    complexionMarks: '',
    clothingDesc: '',
    medicalNotes: '',
    incidentAt: new Date(Date.now() - 3600 * 1000).toISOString().slice(0, 16),
    state: user?.assignedState || 'Delhi',
    district: user?.assignedDistrict || '',
    landmarkPublic: '',
    exactAddress: '',
    lat: 28.6139,
    lng: 77.209,
    shelterOrStation: '',
    policeRefNo: '',
    contactPhone: user?.phone || '',
    guardianRelation: isMissing ? 'Parent / Guardian' : 'Help Desk / Good Samaritan',
    consentChildProtection: false,
  });

  if (!user) {
    return (
      <div className="container" style={{ maxWidth: 640, padding: '48px 20px' }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <Lock size={34} color="#0F4C5C" style={{ margin: '0 auto 12px' }} />
          <h1 style={{ margin: '0 0 8px', fontSize: 22 }}>{t.report.loginRequiredTitle}</h1>
          <p style={{ margin: '0 0 20px', color: 'var(--ink-secondary)' }}>{t.report.loginRequiredSub}</p>
          <div className="flex-row" style={{ justifyContent: 'center' }}>
            <Link to="/auth" state={{ from: `/report/${reportType}` }} className="btn btn-primary btn-lg">
              {t.nav.login} / {t.nav.register}
            </Link>
            <a href="tel:112" className="btn btn-urgent btn-lg">Call 112</a>
            <a href="tel:1098" className="btn btn-secondary btn-lg">Call 1098</a>
          </div>
        </div>
      </div>
    );
  }

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, or WebP photos are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photo size must be 5 MB or less.');
      return;
    }
    setError('');
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('reportType', reportType);
      Object.entries(form).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') {
          fd.append(k, String(v));
        }
      });
      if (photoFile) {
        fd.append('photo', photoFile);
      }

      const data = await api.post('/api/reports', fd);
      await refreshNotifications();
      pushToast(`Report submitted! Tracking Code: ${data.report.trackingCode}`, 'success');
      navigate(`/reports/${data.report.id}`);
    } catch (err) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 920, paddingBottom: 40 }}>
      <div className="page-header">
        <h1 className="page-title">{isMissing ? t.report.missingTitle : t.report.foundTitle}</h1>
        <p className="page-subtitle">{isMissing ? t.report.missingSub : t.report.foundSub}</p>
      </div>

      <div className={`banner ${isMissing ? 'banner-urgent' : 'banner-warn'} mb-3`}>
        <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>{isMissing ? t.report.urgentBannerMissing : t.report.urgentBannerFound}</span>
      </div>

      {error && (
        <div className="banner banner-urgent mb-3" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset className="form-fieldset">
          <h2 className="form-fieldset-title"><User size={18} color="#0F4C5C" /> {t.report.secPerson}</h2>
          <p className="form-fieldset-sub">Sensitive identity fields are encrypted with AES-256-GCM before storage.</p>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="r-name">{isMissing ? `${t.report.personName} *` : t.report.personNameFoundOpt}</label>
              <input
                id="r-name"
                className="input"
                required={isMissing}
                value={form.personName}
                onChange={(e) => setForm({ ...form, personName: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="r-urgency">{t.report.urgency}</label>
              <select
                id="r-urgency"
                className="select"
                value={form.urgency}
                onChange={(e) => setForm({ ...form, urgency: e.target.value })}
              >
                <option value="standard">{t.status.standard}</option>
                <option value="urgent">{t.status.urgent}</option>
                <option value="critical_minor">{t.status.critical_minor}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="r-age-min">{t.report.ageMin} *</label>
              <input
                id="r-age-min"
                type="number"
                min="0"
                max="110"
                required
                className="input"
                value={form.approxAgeMin}
                onChange={(e) => setForm({ ...form, approxAgeMin: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="r-age-max">{t.report.ageMax} *</label>
              <input
                id="r-age-max"
                type="number"
                min="0"
                max="110"
                required
                className="input"
                value={form.approxAgeMax}
                onChange={(e) => setForm({ ...form, approxAgeMax: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="r-gender">{t.report.gender} *</label>
              <select
                id="r-gender"
                className="select"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="female">{t.report.genderFemale}</option>
                <option value="male">{t.report.genderMale}</option>
                <option value="other">{t.report.genderOther}</option>
                <option value="unknown">{t.report.genderUnknown}</option>
              </select>
            </div>

            <div className="field" style={{ justifyContent: 'center' }}>
              <label className="checkbox-row" style={{ marginTop: 18 }}>
                <input
                  type="checkbox"
                  checked={form.isMinor}
                  onChange={(e) => setForm({ ...form, isMinor: e.target.checked })}
                />
                <span>{t.report.isMinor}</span>
              </label>
            </div>
          </div>
        </fieldset>

        <fieldset className="form-fieldset">
          <h2 className="form-fieldset-title">{t.report.secAppearance}</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="r-height">{t.report.heightCm}</label>
              <input
                id="r-height"
                type="number"
                min="30"
                max="240"
                className="input"
                value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="r-lang">{t.report.languages}</label>
              <input
                id="r-lang"
                className="input"
                value={form.languagesSpoken}
                onChange={(e) => setForm({ ...form, languagesSpoken: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="r-clothing">{t.report.clothing}</label>
              <textarea
                id="r-clothing"
                className="textarea"
                value={form.clothingDesc}
                onChange={(e) => setForm({ ...form, clothingDesc: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="r-marks">{t.report.marks}</label>
              <textarea
                id="r-marks"
                className="textarea"
                value={form.complexionMarks}
                onChange={(e) => setForm({ ...form, complexionMarks: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="r-med">{t.report.medical}</label>
              <textarea
                id="r-med"
                className="textarea"
                value={form.medicalNotes}
                onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })}
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="form-fieldset">
          <h2 className="form-fieldset-title"><MapPin size={18} color="#B8422C" /> {t.report.secLocation}</h2>
          <div className="form-grid mb-2">
            <div className="field">
              <label htmlFor="r-incident">{t.report.incidentAt} *</label>
              <input
                id="r-incident"
                type="datetime-local"
                required
                className="input"
                value={form.incidentAt}
                onChange={(e) => setForm({ ...form, incidentAt: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="r-state">{t.report.state} *</label>
              <select
                id="r-state"
                className="select"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              >
                {INDIA_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="r-district">{t.report.district} *</label>
              <input
                id="r-district"
                required
                className="input"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="r-landmark">{t.report.landmark} *</label>
              <input
                id="r-landmark"
                required
                className="input"
                value={form.landmarkPublic}
                onChange={(e) => setForm({ ...form, landmarkPublic: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="r-address">{t.report.exactAddress}</label>
              <input
                id="r-address"
                className="input"
                value={form.exactAddress}
                onChange={(e) => setForm({ ...form, exactAddress: e.target.value })}
              />
            </div>
            {!isMissing && (
              <div className="field field-full">
                <label htmlFor="r-shelter">{t.report.shelterOrStation}</label>
                <input
                  id="r-shelter"
                  className="input"
                  value={form.shelterOrStation}
                  onChange={(e) => setForm({ ...form, shelterOrStation: e.target.value })}
                />
              </div>
            )}
          </div>

          <MapPicker
            lat={form.lat}
            lng={form.lng}
            onChange={({ lat, lng }) => setForm((prev) => ({ ...prev, lat, lng }))}
          />
        </fieldset>

        <fieldset className="form-fieldset">
          <h2 className="form-fieldset-title"><Lock size={18} color="#0F4C5C" /> {t.report.secPhoto}</h2>
          <label className="dropzone" htmlFor="r-photo">
            <input
              id="r-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={handlePhotoChange}
            />
            {photoPreview ? (
              <div>
                <img
                  src={photoPreview}
                  alt="Selected upload preview"
                  style={{ maxHeight: 200, margin: '0 auto 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                />
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {t.report.photoSelected} {photoFile?.name}
                </div>
              </div>
            ) : (
              <div>
                <UploadCloud size={32} color="#0F4C5C" style={{ margin: '0 auto 8px' }} />
                <div style={{ fontWeight: 700 }}>{t.report.photoDropTitle}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 4 }}>
                  {t.report.photoDropSub}
                </div>
              </div>
            )}
          </label>
        </fieldset>

        <fieldset className="form-fieldset">
          <h2 className="form-fieldset-title">{t.report.secContact}</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="r-phone">{t.report.contactPhone} *</label>
              <input
                id="r-phone"
                required
                className="input"
                placeholder="+91 98XXXXXXXX"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="r-relation">{t.report.guardianRelation}</label>
              <input
                id="r-relation"
                className="input"
                value={form.guardianRelation}
                onChange={(e) => setForm({ ...form, guardianRelation: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="r-police">{t.report.policeRefNo}</label>
              <input
                id="r-police"
                className="input"
                value={form.policeRefNo}
                onChange={(e) => setForm({ ...form, policeRefNo: e.target.value })}
              />
            </div>
            <div className="field field-full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  required
                  checked={form.consentChildProtection}
                  onChange={(e) => setForm({ ...form, consentChildProtection: e.target.checked })}
                />
                <span>{t.report.consentCheck}</span>
              </label>
            </div>
          </div>
        </fieldset>

        <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
          <button
            type="submit"
            id="submit-report-btn"
            className={`btn btn-lg ${isMissing ? 'btn-urgent' : 'btn-safe'}`}
            disabled={busy}
          >
            <Lock size={16} />
            {busy ? t.report.submitting : isMissing ? t.report.submitMissing : t.report.submitFound}
          </button>
        </div>
      </form>
    </div>
  );
}
