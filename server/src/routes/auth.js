import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db } from '../db.js';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  signSessionToken,
} from '../middleware/auth.js';
import { logAudit } from '../services/audit.js';
import { createNotification } from '../services/notifications.js';
import { loginSchema, registerSchema } from '../utils/validators.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

function formatUser(user) {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    verificationStatus: user.verification_status,
    organization: user.organization || '',
    assignedState: user.assigned_state || '',
    assignedDistrict: user.assigned_district || '',
    preferredLang: user.preferred_lang,
    isDemo: Boolean(user.is_demo),
    createdAt: user.created_at,
  };
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(parsed.email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const id = crypto.randomUUID();
    // Families are verified immediately to report; volunteers MUST be verified by an Admin before accessing case data
    const verificationStatus = parsed.role === 'volunteer' ? 'pending' : 'verified';
    const consentAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (
        id, full_name, email, phone, password_hash, role, verification_status,
        organization, assigned_state, assigned_district, preferred_lang, consent_accepted_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      parsed.fullName,
      parsed.email,
      parsed.phone,
      passwordHash,
      parsed.role,
      verificationStatus,
      parsed.organization || null,
      parsed.assignedState || null,
      parsed.assignedDistrict || null,
      parsed.preferredLang,
      consentAt
    );

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    const token = signSessionToken(user);
    setSessionCookie(res, token);

    await createNotification({
      userId: id,
      type: 'welcome',
      titleEn: parsed.role === 'volunteer' ? 'Volunteer application received' : 'Welcome to FindMyFamily',
      titleHi: parsed.role === 'volunteer' ? 'स्वयंसेवक आवेदन प्राप्त हुआ' : 'FindMyFamily में आपका स्वागत है',
      bodyEn:
        parsed.role === 'volunteer'
          ? 'Your volunteer/help-desk account is pending administrator verification. You can still submit emergency Found Person reports right away.'
          : 'Your private family account is active. You can submit encrypted missing or found person reports and track status securely.',
      bodyHi:
        parsed.role === 'volunteer'
          ? 'आपका स्वयंसेवक/हेल्प डेस्क खाता व्यवस्थापक सत्यापन की प्रतीक्षा में है। आप तुरंत आपातकालीन मिले हुए व्यक्ति की रिपोर्ट दर्ज कर सकते हैं।'
          : 'आपका निजी परिवार खाता सक्रिय है। आप सुरक्षित रूप से लापता या मिले व्यक्ति की रिपोर्ट दर्ज कर सकते हैं और स्थिति ट्रैक कर सकते हैं।',
    });

    logAudit({
      req,
      actor: user,
      action: 'auth.register',
      targetType: 'user',
      targetId: id,
      metadata: { role: parsed.role, verificationStatus },
    });

    return res.status(201).json({ user: formatUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(parsed.email);

    if (!user) {
      logAudit({
        req,
        action: 'auth.login_failed',
        targetType: 'user',
        metadata: { email: parsed.email },
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const ok = await bcrypt.compare(parsed.password, user.password_hash);
    if (!ok) {
      logAudit({
        req,
        actor: user,
        action: 'auth.login_failed',
        targetType: 'user',
        targetId: user.id,
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.verification_status === 'suspended') {
      return res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    }

    const token = signSessionToken(user);
    setSessionCookie(res, token);

    logAudit({ req, actor: user, action: 'auth.login', targetType: 'user', targetId: user.id });

    return res.json({ user: formatUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  if (req.user) {
    logAudit({ req, action: 'auth.logout', targetType: 'user', targetId: req.user.id });
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) {
    return res.json({ user: null });
  }
  return res.json({ user: formatUser(req.user) });
});

router.patch('/preferences', requireAuth, (req, res) => {
  const lang = req.body?.preferredLang === 'hi' ? 'hi' : 'en';
  db.prepare(`UPDATE users SET preferred_lang = ?, updated_at = datetime('now') WHERE id = ?`).run(
    lang,
    req.user.id
  );
  res.json({ ok: true, preferredLang: lang });
});

export default router;
