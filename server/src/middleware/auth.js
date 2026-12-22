const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');

/**
 * Verifies the JWT Bearer token on every protected route, then confirms the
 * account is still active and refreshes its current role from the database
 * so demoted or deactivated accounts lose access immediately (not 7 days later).
 * On success, attaches req.user ({ id, gmail, role }) and req.me (full user row).
 */
const auth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization token required' });
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token has expired' });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }

  // Unit tests mock only the tables each handler touches unless AUTH_DB_CHECK is enabled.
  if (process.env.VITEST && !process.env.AUTH_DB_CHECK) {
    req.user = decoded;
    return next();
  }

  return Promise.resolve(
    supabase.from('users').select('*').eq('id', decoded.id).maybeSingle()
  )
    .then(({ data, error }) => {
      if (error) {
        console.error('auth user lookup error:', error.message);
        return res.status(500).json({ error: 'Internal server error' });
      }
      if (!data || data.is_active === false) {
        return res.status(401).json({ error: 'Invalid token' });
      }
      req.me = data;
      req.user = {
        ...decoded,
        gmail: data.gmail ? String(data.gmail).toLowerCase() : decoded.gmail ?? null,
        role: data.role,
      };
      return next();
    })
    .catch((err) => {
      console.error('auth middleware error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    });
};

module.exports = auth;
