// Group event and RSVP queries. Events belong to a study group; only that
// group's current members can see them, create them or RSVP.
const { query } = require('./database');

const MAX_LIST = 100;
const RSVP_STATUSES = ['attending', 'not_attending'];

// going_count counts only RSVPs from people who are still members.
// my_rsvp is the viewer's status, or null. can_manage is true for the
// organizer and the group creator, who may edit, cancel and see responses.
const EVENT_COLUMNS = `e.id, e.group_id, g.name AS group_name, e.organizer_id, u.name AS organizer_name,
  e.title, e.event_date, e.event_time, e.location, e.description,
  (SELECT COUNT(*) FROM rsvps r JOIN group_members m ON m.group_id = e.group_id AND m.user_id = r.user_id
    WHERE r.event_id = e.id AND r.status = 'attending') AS going_count,
  (SELECT r.status FROM rsvps r WHERE r.event_id = e.id AND r.user_id = ?) AS my_rsvp,
  (e.organizer_id = ? OR g.creator_id = ?) AS can_manage,
  EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = e.group_id AND m.user_id = ?) AS is_member`;
const EVENT_FROM = 'FROM events e JOIN study_groups g ON g.id = e.group_id JOIN users u ON u.id = e.organizer_id';
const viewer = id => [id, id, id, id];

const toEvent = row => row && { ...row, can_manage: Boolean(row.can_manage), is_member: Boolean(row.is_member) };

// Upcoming means dated today or later in the viewer's time zone, so an event
// earlier today stays listed until the day ends.
async function listGroupEvents(db, viewerId, groupId, today) {
  const rows = await query(db, 'all', `SELECT ${EVENT_COLUMNS} ${EVENT_FROM}
    WHERE e.group_id = ? AND e.event_date >= ?
    ORDER BY e.event_date, e.event_time, e.id LIMIT ${MAX_LIST}`, [...viewer(viewerId), groupId, today]);
  return rows.map(toEvent);
}

// Upcoming events across every group the viewer belongs to.
async function listUpcomingEvents(db, viewerId, today, limit = 10) {
  const rows = await query(db, 'all', `SELECT ${EVENT_COLUMNS} ${EVENT_FROM}
    WHERE e.event_date >= ? AND EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = e.group_id AND m.user_id = ?)
    ORDER BY e.event_date, e.event_time, e.id LIMIT ?`, [...viewer(viewerId), today, viewerId, limit]);
  return rows.map(toEvent);
}

async function getEvent(db, viewerId, eventId) {
  return toEvent(await query(db, 'get', `SELECT ${EVENT_COLUMNS} ${EVENT_FROM} WHERE e.id = ?`, [...viewer(viewerId), eventId]));
}

// Inserts only when the organizer is a member, so a stale membership check
// in the route cannot let a non-member create an event. Returns the new id or null.
async function createEvent(db, organizerId, groupId, fields) {
  const result = await query(db, 'run', `INSERT INTO events(group_id,organizer_id,title,event_date,event_time,location,description)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?)`,
  [groupId, organizerId, fields.title, fields.event_date, fields.event_time, fields.location, fields.description, groupId, organizerId]);
  return result.changes ? result.id : null;
}

// Only the organizer or the group creator may change or cancel an event.
const MANAGER = 'AND (organizer_id = ? OR group_id IN (SELECT id FROM study_groups WHERE creator_id = ?))';

async function updateEvent(db, userId, eventId, fields) {
  const result = await query(db, 'run', `UPDATE events SET title = ?, event_date = ?, event_time = ?, location = ?, description = ?
    WHERE id = ? ${MANAGER}`, [fields.title, fields.event_date, fields.event_time, fields.location, fields.description, eventId, userId, userId]);
  return result.changes > 0;
}

// Cancelling deletes the event; its RSVPs cascade.
async function deleteEvent(db, userId, eventId) {
  const result = await query(db, 'run', `DELETE FROM events WHERE id = ? ${MANAGER}`, [eventId, userId, userId]);
  return result.changes > 0;
}

// Who has responded, going first, then by name. Like going_count, only
// current members are included. Never includes emails.
async function listResponses(db, eventId) {
  return query(db, 'all', `SELECT u.id, u.name, r.status FROM rsvps r
    JOIN events e ON e.id = r.event_id
    JOIN group_members m ON m.group_id = e.group_id AND m.user_id = r.user_id
    JOIN users u ON u.id = r.user_id
    WHERE r.event_id = ? ORDER BY r.status = 'attending' DESC, u.name COLLATE NOCASE, u.id`, [eventId]);
}

// Creates or changes the viewer's RSVP. Returns false when the user is not
// a member of the event's group.
async function setRsvp(db, userId, eventId, status) {
  const result = await query(db, 'run', `INSERT INTO rsvps(event_id,user_id,status)
    SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM events e JOIN group_members m ON m.group_id = e.group_id
      WHERE e.id = ? AND m.user_id = ?)
    ON CONFLICT(event_id,user_id) DO UPDATE SET status = excluded.status`, [eventId, userId, status, eventId, userId]);
  return result.changes > 0;
}

async function clearRsvp(db, userId, eventId) {
  const result = await query(db, 'run', 'DELETE FROM rsvps WHERE event_id = ? AND user_id = ?', [eventId, userId]);
  return result.changes > 0;
}

module.exports = {
  MAX_LIST, RSVP_STATUSES, listGroupEvents, listUpcomingEvents, getEvent,
  createEvent, updateEvent, deleteEvent, listResponses, setRsvp, clearRsvp
};
