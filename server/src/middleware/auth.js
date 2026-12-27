import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db.js';

export function signSessionToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export function setSessionCookie(res, token) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 12 * 60 * 60 * 1000, // 12h
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    path: '/',
  });
}

function extractToken(req) {
  if (req.cookies?.[config.cookieName]) {
    return req.cookies[config.cookieName];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function loadUser(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = db
      .prepare(
        `SELECT id, full_name, email, phone, role, verification_status, organization,
                assigned_state, assigned_district, preferred_lang, is_demo, created_at
         FROM users WHERE id = ?`
      )
      .get(payload.sub);
    if (user && user.verification_status !== 'suspended') {
      req.user = user;
    }
  } catch {
    // invalid or expired token — treated as anonymous
  }
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

export function requireVerifiedVolunteerOrAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.user.role === 'admin') return next();
  if (req.user.role === 'volunteer' && req.user.verification_status === 'verified') return next();
  if (req.user.role === 'volunteer' && req.user.verification_status !== 'verified') {
    return res.status(403).json({
      error: 'Volunteer account is pending admin verification. Access to protected case records is restricted.',
      code: 'VOLUNTEER_NOT_VERIFIED',
    });
  }
  return res.status(403).json({ error: 'Authorized help desk or admin role required.' });
}

/**
 * Checks whether req.user may view a specific report record, and at what sensitivity tier.
 * Returns: 'full' | 'regional_masked' | 'owner' | null
 */
export function getReportAccessLevel(user, report) {
  if (!user || !report) return null;
  if (user.role === 'admin') return 'full';
  if (report.reporter_id === user.id) return 'owner';
  if (user.role === 'volunteer' && user.verification_status === 'verified') {
    // Regional scoping: volunteer can access verified active cases in their assigned state (or all if unassigned national desk)
    const stateMatches =
      !user.assigned_state ||
      user.assigned_state.toLowerCase() === String(report.state || '').toLowerCase();
    if (stateMatches && report.status !== 'rejected') {
      return 'regional_masked';
    }
  }
  return null;
}
