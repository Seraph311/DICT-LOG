import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { pool } from '../db/pool.js';

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: config.nodeEnv === 'production',
  path: '/',
};

export function setSessionCookie(res, user) {
  const token = jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, {
    expiresIn: '8h',
  });
  res.cookie('token', token, { ...COOKIE_OPTIONS, maxAge: 8 * 60 * 60 * 1000 });
}

export function clearSessionCookie(res) {
  res.clearCookie('token', COOKIE_OPTIONS);
}

/**
 * Verify the JWT cookie, then reload the user from PostgreSQL on every request.
 * The database check makes deactivation and role changes take effect immediately
 * instead of waiting for the 8-hour token to expire.
 */
export async function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ error: { message: 'Authentication required' } });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const { rows } = await pool.query(
      'SELECT id, username, full_name, role, is_active FROM users WHERE id = $1',
      [Number(payload.sub)],
    );
    const user = rows[0];

    if (!user || !user.is_active) {
      clearSessionCookie(res);
      return res.status(401).json({ error: { message: 'Session is no longer valid' } });
    }

    req.user = user;
    return next();
  } catch {
    clearSessionCookie(res);
    return res.status(401).json({ error: { message: 'Invalid or expired session' } });
  }
}

/**
 * Allow only the listed roles; must run after requireAuth. Admin-only routes
 * pass 'administrator', while visitor-log routes allow 'front_desk' and
 * 'administrator'.
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: { message: 'Authentication required' } });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: { message: 'You do not have access to this action' } });
    }
    return next();
  };
}
