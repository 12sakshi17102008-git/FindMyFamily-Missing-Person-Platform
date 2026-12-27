import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useToast } from '../components/Toast.jsx';

const INDIA_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const DEMO_ACCOUNTS = [
  { label: 'Admin Desk', email: 'admin@findmyfamily.in', pass: 'AdminPass@2026', role: 'Full Verification Console' },
  { label: 'Verified Volunteer', email: 'volunteer.delhi@findmyfamily.in', pass: 'Volunteer@2026', role: 'Delhi Masked Queue' },
  { label: 'Pending Volunteer', email: 'volunteer.pending@findmyfamily.in', pass: 'Volunteer@2026', role: 'Approval Gate Demo' },
  { label: 'Family Account', email: 'family.demo@findmyfamily.in', pass: 'FamilyPass@2026', role: 'Owner Reports & Alerts' },
];

export function AuthPage() {
  const { login, register } = useAuth();
  const { lang, t } = useI18n();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || null;

  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'family',
    organization: '',
    assignedState: 'Delhi',
    assignedDistrict: '',
    consentAccepted: false,
  });

  const redirectForRole = (user) => {
    if (from) return navigate(from, { replace: true });
    if (user.role === 'admin') return navigate('/admin', { replace: true });
    if (user.role === 'volunteer') return navigate('/volunteer', { replace: true });
    return navigate('/dashboard', { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const user = await login(form.email.trim(), form.password);
        pushToast(`Signed in as ${user.fullName}`, 'success');
        redirectForRole(user);
      } else {
        const user = await register({
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          password: form.password,
          role: form.role,
          organization: form.organization,
          assignedState: form.role === 'volunteer' ? form.assignedState : '',
          assignedDistrict: form.role === 'volunteer' ? form.assignedDistrict : '',
          preferredLang: lang,
          consentAccepted: form.consentAccepted,
        });
        pushToast('Account created securely.', 'success');
        redirectForRole(user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span className="brand-mark" style={{ width: 32, height: 32 }}>
            <ShieldCheck size={18} />
          </span>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
            {mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}
          </h1>
        </div>
        <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--ink-secondary)' }}>
          {mode === 'login' ? t.auth.loginSub : t.auth.registerSub}
        </p>

        {error && (
          <div className="banner banner-urgent mb-2" role="alert">
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div className="form-grid mb-2">
              <div className="field field-full">
                <label htmlFor="auth-role">{t.auth.roleLabel}</label>
                <select
                  id="auth-role"
                  className="select"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  <option value="family">{t.auth.roleFamily}</option>
                  <option value="volunteer">{t.auth.roleVolunteer}</option>
                </select>
                {form.role === 'volunteer' && (
                  <span className="field-hint" style={{ color: 'var(--warn)' }}>
                    {t.auth.volunteerGateNote}
                  </span>
                )}
              </div>

              <div className="field field-full">
                <label htmlFor="auth-name">{t.auth.fullName}</label>
                <input
                  id="auth-name"
                  className="input"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </div>

              <div className="field field-full">
                <label htmlFor="auth-phone">{t.auth.phone}</label>
                <input
                  id="auth-phone"
                  className="input"
                  required
                  placeholder="+91 98XXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>

              {form.role === 'volunteer' && (
                <>
                  <div className="field field-full">
                    <label htmlFor="auth-org">{t.auth.organization}</label>
                    <input
                      id="auth-org"
                      className="input"
                      value={form.organization}
                      onChange={(e) => setForm({ ...form, organization: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="auth-state">{t.auth.state}</label>
                    <select
                      id="auth-state"
                      className="select"
                      value={form.assignedState}
                      onChange={(e) => setForm({ ...form, assignedState: e.target.value })}
                    >
                      {INDIA_STATES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="auth-district">{t.auth.district}</label>
                    <input
                      id="auth-district"
                      className="input"
                      value={form.assignedDistrict}
                      onChange={(e) => setForm({ ...form, assignedDistrict: e.target.value })}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          <div className="form-grid">
            <div className="field field-full">
              <label htmlFor="auth-email">{t.auth.email}</label>
              <input
                id="auth-email"
                type="email"
                className="input"
                required
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>

            <div className="field field-full">
              <label htmlFor="auth-password">{t.auth.password}</label>
              <input
                id="auth-password"
                type="password"
                className="input"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              {mode === 'register' && <span className="field-hint">{t.auth.passwordHint}</span>}
            </div>

            {mode === 'register' && (
              <div className="field field-full">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.consentAccepted}
                    onChange={(e) => setForm({ ...form, consentAccepted: e.target.checked })}
                    required
                  />
                  <span>{t.auth.consentText}</span>
                </label>
              </div>
            )}
          </div>

          <button
            type="submit"
            id="auth-submit-btn"
            className="btn btn-primary btn-lg mt-2"
            style={{ width: '100%' }}
            disabled={busy}
          >
            <Lock size={16} />
            {busy ? 'Please wait…' : mode === 'login' ? t.auth.signInBtn : t.auth.registerBtn}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError('');
            }}
          >
            {mode === 'login' ? t.auth.switchToRegister : t.auth.switchToLogin}
          </button>
        </div>

        {mode === 'login' && (
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink)' }}>{t.auth.demoTitle}</div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{t.auth.demoNote}</div>
            <div className="demo-accounts-grid">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-btn"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, email: acc.email, password: acc.pass }));
                    setError('');
                  }}
                >
                  <strong>{acc.label}</strong>
                  <div style={{ color: 'var(--ink-muted)' }}>{acc.role}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
