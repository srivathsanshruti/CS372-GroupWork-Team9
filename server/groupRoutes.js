const express = require('express');
const { query } = require('./lib/database');
const { requireUser, parseId } = require('./lib/auth');
const groups = require('./lib/groups');
const events = require('./lib/events');
const { readEventFields, invalidEvent } = require('./eventRoutes');
const { getGroupProgress } = require('./lib/groupProgress');
const { currentDate, dayNumber } = require('./lib/progress');

const LIMITS = { name: 100, course: 40, description: 1000, meeting_info: 200 };
const MAX_ENCOURAGEMENT_LENGTH = 500;
const invalidGroup = 'Enter a group name (up to 100 characters). Course (up to 40), description (up to 1000) and meeting info (up to 200) are optional.';

// Returns trimmed fields, or null when any field is missing, the wrong type or too long.
// Empty optional fields are stored as NULL.
function readGroupFields(body) {
  const fields = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const value = body[key];
    if (value === undefined || value === null) { fields[key] = null; continue; }
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (trimmed.length > max) return null;
    fields[key] = trimmed || null;
  }
  return fields.name ? fields : null;
}

function readEncouragement(body) {
  if (typeof body.message !== 'string') return null;
  const message = body.message.trim();
  return message && message.length <= MAX_ENCOURAGEMENT_LENGTH ? message : null;
}

// Query strings can repeat keys (?q=a&q=b); only single string values are used.
// Returns null for text over the limit so the caller can reject it rather
// than silently dropping the filter and returning every group.
function queryText(value, max) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length > max ? null : trimmed;
}

// Mount after the session middleware and before the personal router, which
// would otherwise answer unauthenticated /api/groups requests itself.
function createGroupRouter(db) {
  const router = express.Router();
  router.use(requireUser(db, { message: 'Please sign in to view groups.' }));
  router.param('id', (req, res, next, value) => {
    req.groupId = parseId(value);
    if (!req.groupId) return res.status(404).json({ error: 'Group not found.' });
    next();
  });

  router.get('/', async (req, res) => {
    const filters = {
      q: queryText(req.query.q, 100),
      course: queryText(req.query.course, LIMITS.course),
      mine: req.query.mine === '1' || req.query.mine === 'true'
    };
    if (filters.q === null || filters.course === null) return res.status(400).json({ error: 'Search text is limited to 100 characters and course to 40.' });
    res.json(await groups.listGroups(db, req.currentUser.id, filters));
  });
  router.get('/courses', async (req, res) => res.json(await groups.listCourses(db, req.currentUser.id)));

  router.post('/', async (req, res) => {
    const fields = readGroupFields(req.body || {});
    if (!fields) return res.status(400).json({ error: invalidGroup });
    const id = await groups.createGroup(db, req.currentUser.id, fields);
    res.status(201).json(await groups.getGroup(db, req.currentUser.id, id));
  });

  // Anyone signed in can see a group's details; only members see who is in it.
  router.get('/:id', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (group.is_member) group.members = await groups.listMembers(db, group.id);
    res.json(group);
  });

  router.get('/:id/progress', async (req, res) => {
    let asOf;
    try { asOf = currentDate(req.get('X-Time-Zone') || 'UTC'); }
    catch { return res.status(400).json({ error: 'Invalid time zone.' }); }
    const from = new Date((dayNumber(asOf) - 6) * 86400000).toISOString().slice(0, 10);
    const summary = await getGroupProgress(db, req.groupId, req.currentUser.id, asOf, from);
    if (summary) return res.json(summary);
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    res.status(403).json({ error: 'Join this group to view its progress.' });
  });

  router.get('/:id/encouragements', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_member) return res.status(403).json({ error: 'Join this group to read encouragement messages.' });
    const messages = await query(db, 'all', `SELECT e.id, e.user_id, u.name AS author_name, e.message, e.created_at
      FROM encouragement_messages e JOIN users u ON u.id = e.user_id
      WHERE e.group_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 50`, [group.id]);
    res.json(messages);
  });

  router.post('/:id/encouragements', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_member) return res.status(403).json({ error: 'Join this group to post encouragement messages.' });
    const message = readEncouragement(req.body || {});
    if (!message) return res.status(400).json({ error: 'Enter an encouragement message (up to 500 characters).' });
    const inserted = await query(db, 'run', `INSERT INTO encouragement_messages(group_id, user_id, message)
      SELECT ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?
      )`, [req.groupId, req.currentUser.id, message, req.groupId, req.currentUser.id]);
    if (!inserted.changes) {
      const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
      if (!group) return res.status(404).json({ error: 'Group not found.' });
      return res.status(403).json({ error: 'Join this group to post encouragement messages.' });
    }
    const created = await query(db, 'get', `SELECT e.id, e.user_id, u.name AS author_name, e.message, e.created_at
      FROM encouragement_messages e JOIN users u ON u.id = e.user_id WHERE e.id = ?`, [inserted.id]);
    res.status(201).json(created);
  });

  router.put('/:id', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_owner) return res.status(403).json({ error: 'Only the group creator can edit this group.' });
    const fields = readGroupFields(req.body || {});
    if (!fields) return res.status(400).json({ error: invalidGroup });
    if (!await groups.updateGroup(db, req.currentUser.id, group.id, fields)) return res.status(404).json({ error: 'Group not found.' });
    res.json(await groups.getGroup(db, req.currentUser.id, group.id));
  });

  router.put('/:id/visibility/private', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_owner) return res.status(403).json({ error: 'Only the group creator can change visibility.' });
    await groups.makeGroupPrivate(db, req.currentUser.id, group.id);
    res.status(204).end();
  });

  router.delete('/:id', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_owner) return res.status(403).json({ error: 'Only the group creator can delete this group.' });
    if (!await groups.deleteGroup(db, req.currentUser.id, group.id)) return res.status(404).json({ error: 'Group not found.' });
    res.status(204).end();
  });

  router.post('/:id/members', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    try {
      if (!await groups.joinGroup(db, req.currentUser.id, group.id)) return res.status(409).json({ error: 'You are already a member of this group.' });
    } catch (error) {
      // The group was deleted between the lookup and the insert.
      if (error.code === 'SQLITE_CONSTRAINT') return res.status(404).json({ error: 'Group not found.' });
      throw error;
    }
    res.status(201).json(await groups.getGroup(db, req.currentUser.id, group.id));
  });

  router.delete('/:id/members/me', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (group.is_owner) return res.status(409).json({ error: 'Group creators cannot leave. Delete the group instead.' });
    if (!await groups.leaveGroup(db, req.currentUser.id, group.id)) return res.status(404).json({ error: 'You are not a member of this group.' });
    res.status(204).end();
  });

  // Events are visible only to members of the group.
  router.get('/:id/events', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_member) return res.status(403).json({ error: 'Join this group to see its events.' });
    res.json(await events.listGroupEvents(db, req.currentUser.id, group.id, req.today));
  });

  router.post('/:id/events', async (req, res) => {
    const group = await groups.getGroup(db, req.currentUser.id, req.groupId);
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    if (!group.is_member) return res.status(403).json({ error: 'Join this group to add events.' });
    const fields = readEventFields(req.body || {}, req.today);
    if (!fields) return res.status(400).json({ error: invalidEvent });
    const id = await events.createEvent(db, req.currentUser.id, group.id, fields);
    if (!id) return res.status(403).json({ error: 'Join this group to add events.' });
    res.status(201).json(await events.getEvent(db, req.currentUser.id, id));
  });

  return router;
}

module.exports = { createGroupRouter, readGroupFields };
