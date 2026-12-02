const express = require('express');
const { requireUser, parseId } = require('./lib/auth');
const { validDate } = require('./lib/progress');
const events = require('./lib/events');

const invalidEvent = 'Enter a title (up to 120 characters), a date from today on, and a time as HH:MM. Location (up to 200) and description (up to 1000) are optional.';
const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function optionalText(value, max) {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== 'string' || value.trim().length > max) return { ok: false };
  return { ok: true, value: value.trim() || null };
}

// Returns trimmed fields, or null when anything is invalid. Dates before the
// user's today are rejected so new events are always upcoming.
function readEventFields(body, today) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const location = optionalText(body.location, 200), description = optionalText(body.description, 1000);
  if (!title || title.length > 120 || !validDate(body.event_date) || body.event_date < today ||
      !validTime(body.event_time) || !location.ok || !description.ok) return null;
  return { title, event_date: body.event_date, event_time: body.event_time, location: location.value, description: description.value };
}

// /api/events lists upcoming events across the user's groups; the other
// routes act on one event. Listing and creating a group's events happen
// under /api/groups/:id/events in groupRoutes.js.
const UPCOMING_LIMIT = 10;
function createEventRouter(db) {
  const router = express.Router();
  router.use(requireUser(db, { message: 'Please sign in to view events.' }));
  router.get('/', async (req, res) => {
    res.json(await events.listUpcomingEvents(db, req.currentUser.id, req.today, UPCOMING_LIMIT));
  });
  router.param('id', async (req, res, next, value) => {
    try {
      const id = parseId(value);
      const event = id && await events.getEvent(db, req.currentUser.id, id);
      if (!event) return res.status(404).json({ error: 'Event not found.' });
      if (!event.is_member) return res.status(403).json({ error: 'Join this group to see its events.' });
      req.event = event;
      next();
    } catch (error) { next(error); }
  });

  router.put('/:id/rsvp', async (req, res) => {
    const status = req.body?.status;
    if (!events.RSVP_STATUSES.includes(status)) return res.status(400).json({ error: 'RSVP status must be attending or not_attending.' });
    if (req.event.event_date < req.today) return res.status(409).json({ error: 'This event has already happened.' });
    if (!await events.setRsvp(db, req.currentUser.id, req.event.id, status)) return res.status(403).json({ error: 'Join this group to see its events.' });
    res.json(await events.getEvent(db, req.currentUser.id, req.event.id));
  });

  router.delete('/:id/rsvp', async (req, res) => {
    if (!await events.clearRsvp(db, req.currentUser.id, req.event.id)) return res.status(404).json({ error: 'You have not responded to this event.' });
    res.status(204).end();
  });

  const notManager = 'Only the organizer or the group creator can manage this event.';
  router.get('/:id/rsvps', async (req, res) => {
    if (!req.event.can_manage) return res.status(403).json({ error: notManager });
    res.json(await events.listResponses(db, req.event.id));
  });

  router.put('/:id', async (req, res) => {
    if (!req.event.can_manage) return res.status(403).json({ error: notManager });
    if (req.event.event_date < req.today) return res.status(409).json({ error: 'This event has already happened.' });
    const fields = readEventFields(req.body || {}, req.today);
    if (!fields) return res.status(400).json({ error: invalidEvent });
    if (!await events.updateEvent(db, req.currentUser.id, req.event.id, fields)) return res.status(403).json({ error: notManager });
    res.json(await events.getEvent(db, req.currentUser.id, req.event.id));
  });

  router.delete('/:id', async (req, res) => {
    if (!req.event.can_manage) return res.status(403).json({ error: notManager });
    if (!await events.deleteEvent(db, req.currentUser.id, req.event.id)) return res.status(404).json({ error: 'Event not found.' });
    res.status(204).end();
  });

  return router;
}

module.exports = { createEventRouter, readEventFields, invalidEvent };
