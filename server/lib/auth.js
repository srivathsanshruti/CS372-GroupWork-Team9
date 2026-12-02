const crypto = require('node:crypto');
const { query } = require('./database');
const { currentDate } = require('./progress');

// A fingerprint of the password hash a session signed in with. Once the
// password changes, sessions carrying the old fingerprint stop working, even
// one whose sign-in was still finishing while the change ran.
const passwordStamp = hash => crypto.createHash('sha256').update(hash).digest('base64url');

// The signed-in user ({id, name, email}), or null when the session has no
// user, the user is gone, or the password changed after this session signed
// in. Sessions without a stamp, made before stamps existed, are accepted.
async function sessionUser(db, session) {
  const userId = session?.userId;
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  const user = await query(db, 'get', 'SELECT id, name, email, password_hash FROM users WHERE id = ?', [userId]);
  if (!user) return null;
  if (session.passwordStamp !== undefined && session.passwordStamp !== passwordStamp(user.password_hash)) return null;
  return { id: user.id, name: user.name, email: user.email };
}

// Loads the signed-in user into req.currentUser and the user's local date
// (from the X-Time-Zone header, UTC by default) into req.today.
// Mount after the session middleware.
function requireUser(db, { message = 'Please sign in.' } = {}) {
  return async (req, res, next) => {
    const userId = req.session?.userId;
    if (!Number.isSafeInteger(userId) || userId <= 0) return res.status(401).json({ error: message });
    const user = await sessionUser(db, req.session);
    if (!user) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    req.currentUser = user;
    try { req.today = currentDate(req.get('X-Time-Zone') || 'UTC'); }
    catch { return res.status(400).json({ error: 'Invalid time zone.' }); }
    next();
  };
}

// Route ids must be positive integers; anything else is treated as not found.
const parseId = value => /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;

module.exports = { requireUser, sessionUser, passwordStamp, parseId };
