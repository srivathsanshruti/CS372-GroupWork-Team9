const express = require('express');
const bcrypt = require('bcrypt');
const { rateLimit } = require('express-rate-limit');
const { query } = require('./lib/database');
const { requireUser } = require('./lib/auth');
const { validPassword, establishSession, publicUser } = require('./authRoutes');

// Removes every stored session for the user except the one in use.
// Sessions are stored as JSON, so the owner is read with json_extract.
async function endOtherSessions(db, userId, keepSid) {
  const result = await query(db, 'run', `DELETE FROM auth_sessions
    WHERE json_extract(data, '$.userId') = ? AND sid <> ?`, [userId, keepSid]);
  return result.changes;
}

// Account settings for the signed-in user, mounted at /api/account.
function createAccountRouter(db) {
  const router = express.Router();
  router.use(requireUser(db, { message: 'Please sign in to manage your account.' }));
  // Failed current-password checks are limited per account.
  const passwordAttempts = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10,
    standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true,
    keyGenerator: req => 'password:' + req.currentUser.id,
    message: { error: 'Too many attempts. Please try again in 15 minutes.' } });

  router.put('/', async (req, res) => {
    const name = req.body?.name;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
      return res.status(400).json({ error: 'Enter a name of up to 100 characters.' });
    }
    await query(db, 'run', 'UPDATE users SET name = ? WHERE id = ?', [name.trim(), req.currentUser.id]);
    res.json({ user: { ...req.currentUser, name: name.trim() } });
  });

  // Changing the password starts a new session for this browser and signs
  // out every other session, so a stolen session cannot outlive the change.
  // The hash is written after the session steps: if anything fails before
  // it, the old password still works and the user can simply retry. Other
  // sessions are removed again afterwards in case one signed in meanwhile;
  // a sign-in that finishes even later carries the old password's stamp and
  // is rejected on its next request.
  router.put('/password', passwordAttempts, async (req, res) => {
    const { current_password: current, new_password: next } = req.body || {};
    if (typeof current !== 'string' || !current || Buffer.byteLength(current, 'utf8') > 72 || !validPassword(next)) {
      return res.status(400).json({ error: 'Enter your current password and a new password of at least 8 characters and no more than 72 UTF-8 bytes.' });
    }
    const user = await query(db, 'get', 'SELECT id, name, email, password_hash FROM users WHERE id = ?', [req.currentUser.id]);
    // 403, not 401: the session is still valid, only the password is wrong.
    if (!await bcrypt.compare(current, user.password_hash)) return res.status(403).json({ error: 'Your current password is incorrect.' });
    const passwordHash = await bcrypt.hash(next, 12);
    await establishSession(req, user.id, passwordHash);
    let signedOut = await endOtherSessions(db, user.id, req.sessionID);
    await query(db, 'run', 'UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, user.id]);
    signedOut += await endOtherSessions(db, user.id, req.sessionID);
    res.json({ user: publicUser(user), signed_out: signedOut });
  });

  router.post('/sign-out-others', async (req, res) => {
    res.json({ signed_out: await endOtherSessions(db, req.currentUser.id, req.sessionID) });
  });

  return router;
}

module.exports = { createAccountRouter, endOtherSessions };
