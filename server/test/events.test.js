const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { openDatabase } = require('../db');
const { createApp, query } = require('../app');
const events = require('../lib/events');

// Requests without X-Time-Zone use UTC, so dates are computed in UTC too.
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = day(0);

let db;
beforeEach(async () => {
  db = await openDatabase(':memory:');
  await new Promise((resolve, reject) => db.exec(fs.readFileSync(path.join(__dirname, '../schema.sql'), 'utf8'), e => e ? reject(e) : resolve()));
  await query(db, 'run', "INSERT INTO users(id,name,email,password_hash) VALUES (1,'Alice','a@example.test','x'),(2,'Bob','b@example.test','x'),(3,'Cara','c@example.test','x')");
  await query(db, 'run', "INSERT INTO study_groups(id,creator_id,name) VALUES (1,1,'Algorithms'),(2,3,'Runners')");
  await query(db, 'run', 'INSERT INTO group_members(group_id,user_id) VALUES (1,1),(1,2),(2,3)');
  await query(db, 'run', `INSERT INTO events(id,group_id,organizer_id,title,event_date,event_time,location) VALUES
    (1,1,2,'Review session',?,'19:00','Library'),(2,1,1,'Old session',?,'10:00',NULL),
    (3,1,1,'Early today',?,'08:00',NULL),(4,2,3,'Long run',?,'07:30',NULL)`, [day(2), day(-1), today, day(1)]);
});
afterEach(async () => new Promise((resolve, reject) => db.close(e => e ? reject(e) : resolve())));
const appFor = id => createApp(db, { sessionMiddleware: (req, res, next) => { req.session = id ? { userId: id } : {}; next(); } });
const valid = { title: 'Problem set work', event_date: day(3), event_time: '16:30', location: ' Union ', description: '' };

test('event endpoints reject anonymous users', async () => {
  const app = appFor(null);
  expect((await request(app).get('/api/groups/1/events')).status).toBe(401);
  expect((await request(app).get('/api/events')).status).toBe(401);
  expect((await request(app).post('/api/groups/1/events').send(valid)).status).toBe(401);
  expect((await request(app).put('/api/events/1/rsvp').send({ status: 'attending' })).status).toBe(401);
  expect((await request(app).delete('/api/events/1')).status).toBe(401);
});

test('members list upcoming events in date and time order', async () => {
  const res = await request(appFor(2)).get('/api/groups/1/events');
  expect(res.status).toBe(200);
  expect(res.body.map(e => e.title)).toEqual(['Early today', 'Review session']);
  expect(res.body[1]).toMatchObject({ group_name: 'Algorithms', organizer_name: 'Bob', going_count: 0, my_rsvp: null, can_manage: true });
  expect(res.body[0].can_manage).toBe(false);
});

test('upcoming events cover every group the user is in and nothing else', async () => {
  expect((await request(appFor(1)).get('/api/events')).body.map(e => e.title)).toEqual(['Early today', 'Review session']);
  expect((await request(appFor(3)).get('/api/events')).body.map(e => e.title)).toEqual(['Long run']);
  await query(db, 'run', 'INSERT INTO group_members(group_id,user_id) VALUES (2,2)');
  const res = await request(appFor(2)).get('/api/events');
  expect(res.body.map(e => e.title)).toEqual(['Early today', 'Long run', 'Review session']);
  expect(res.body[1]).toMatchObject({ group_name: 'Runners', is_member: true, my_rsvp: null });
  await request(appFor(2)).delete('/api/groups/1/members/me').expect(204);
  expect((await request(appFor(2)).get('/api/events')).body.map(e => e.title)).toEqual(['Long run']);
});

test('non-members cannot see, create, RSVP to or delete events', async () => {
  const app = appFor(3);
  expect((await request(app).get('/api/groups/1/events')).status).toBe(403);
  expect((await request(app).post('/api/groups/1/events').send(valid)).status).toBe(403);
  expect((await request(app).put('/api/events/1/rsvp').send({ status: 'attending' })).status).toBe(403);
  expect((await request(app).delete('/api/events/1/rsvp')).status).toBe(403);
  expect((await request(app).delete('/api/events/1')).status).toBe(403);
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM events')).n).toBe(4);
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM rsvps')).n).toBe(0);
});

test('unknown groups and events return 404', async () => {
  const app = appFor(1);
  expect((await request(app).get('/api/groups/99/events')).status).toBe(404);
  expect((await request(app).post('/api/groups/99/events').send(valid)).status).toBe(404);
  for (const id of ['99', 'abc', '0']) expect((await request(app).put(`/api/events/${id}/rsvp`).send({ status: 'attending' })).status).toBe(404);
});

test('a member creates an event as the organizer', async () => {
  const res = await request(appFor(2)).post('/api/groups/1/events').send({ ...valid, organizer_id: 1, group_id: 2 });
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ title: 'Problem set work', group_id: 1, organizer_id: 2, location: 'Union', description: null, event_time: '16:30', can_manage: true });
});

test('rejects invalid event fields and past dates', async () => {
  const app = appFor(1);
  for (const body of [{}, { ...valid, title: ' ' }, { ...valid, title: 'x'.repeat(121) }, { ...valid, event_date: '2026-02-30' },
    { ...valid, event_date: day(-1) }, { ...valid, event_time: '24:00' }, { ...valid, event_time: '9:00' },
    { ...valid, location: 'x'.repeat(201) }, { ...valid, description: 5 }]) {
    expect((await request(app).post('/api/groups/1/events').send(body)).status).toBe(400);
  }
  expect((await request(app).post('/api/groups/1/events').send({ ...valid, event_date: today })).status).toBe(201);
});

test('RSVPs can be set, changed and cleared, and count only attending members', async () => {
  const bob = appFor(2), alice = appFor(1);
  const going = await request(bob).put('/api/events/1/rsvp').send({ status: 'attending' });
  expect(going.status).toBe(200);
  expect(going.body).toMatchObject({ my_rsvp: 'attending', going_count: 1 });
  expect((await request(alice).put('/api/events/1/rsvp').send({ status: 'not_attending' })).body).toMatchObject({ my_rsvp: 'not_attending', going_count: 1 });
  expect((await request(alice).put('/api/events/1/rsvp').send({ status: 'attending' })).body.going_count).toBe(2);
  expect((await request(bob).put('/api/events/1/rsvp').send({ status: 'maybe' })).status).toBe(400);
  expect((await request(bob).delete('/api/events/1/rsvp')).status).toBe(204);
  expect((await request(bob).delete('/api/events/1/rsvp')).status).toBe(404);
  expect((await request(alice).get('/api/groups/1/events')).body.find(e => e.id === 1)).toMatchObject({ my_rsvp: 'attending', going_count: 1 });
});

test('past events cannot be RSVPed', async () => {
  expect((await request(appFor(1)).put('/api/events/2/rsvp').send({ status: 'attending' })).status).toBe(409);
});

test('leaving a group removes that member\'s RSVPs', async () => {
  await request(appFor(2)).put('/api/events/1/rsvp').send({ status: 'attending' });
  expect((await request(appFor(2)).delete('/api/groups/1/members/me')).status).toBe(204);
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM rsvps WHERE user_id = 2')).n).toBe(0);
});

test('only the organizer or the group creator can delete an event', async () => {
  expect((await request(appFor(2)).delete('/api/events/3')).status).toBe(403);
  expect((await request(appFor(1)).delete('/api/events/1')).status).toBe(204);
  expect((await request(appFor(2)).post('/api/groups/1/events').send(valid)).status).toBe(201);
  const created = (await query(db, 'get', "SELECT id FROM events WHERE title = 'Problem set work'")).id;
  expect((await request(appFor(2)).delete('/api/events/' + created)).status).toBe(204);
  expect((await request(appFor(2)).delete('/api/events/' + created)).status).toBe(404);
});

test('deleting a group removes its events and RSVPs', async () => {
  await request(appFor(2)).put('/api/events/1/rsvp').send({ status: 'attending' });
  expect((await request(appFor(1)).delete('/api/groups/1')).status).toBe(204);
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM events WHERE group_id = 1')).n).toBe(0);
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM rsvps')).n).toBe(0);
});

test('query helpers enforce membership on their own', async () => {
  expect(await events.createEvent(db, 3, 1, { title: 'x', event_date: day(1), event_time: '10:00', location: null, description: null })).toBeNull();
  expect(await events.setRsvp(db, 3, 1, 'attending')).toBe(false);
  expect((await events.listUpcomingEvents(db, 3, today)).map(e => e.title)).toEqual(['Long run']);
  expect((await events.listUpcomingEvents(db, 1, today)).map(e => e.title)).toEqual(['Early today', 'Review session']);
});

test('the viewer time zone decides what today is', async () => {
  const res = await request(appFor(1)).post('/api/groups/1/events').set('X-Time-Zone', 'Not/AZone').send(valid);
  expect(res.status).toBe(400);
});

test('the organizer or the group creator can edit an upcoming event', async () => {
  const changes = { title: ' Exam review ', event_date: day(4), event_time: '18:15', location: 'Room 2', description: ' Bring past papers ' };
  const res = await request(appFor(2)).put('/api/events/1').send({ ...changes, organizer_id: 3, group_id: 2 });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ id: 1, group_id: 1, organizer_id: 2, title: 'Exam review', event_date: day(4), event_time: '18:15', location: 'Room 2', description: 'Bring past papers' });
  expect((await request(appFor(1)).put('/api/events/1').send({ ...changes, location: '' })).body.location).toBeNull();
  expect((await request(appFor(2)).put('/api/events/3').send(changes)).status).toBe(403);
  expect((await request(appFor(3)).put('/api/events/1').send(changes)).status).toBe(403);
  expect((await request(appFor(1)).put('/api/events/99').send(changes)).status).toBe(404);
  expect((await request(appFor(null)).put('/api/events/1').send(changes)).status).toBe(401);
});

test('event edits are validated and past events cannot change', async () => {
  for (const body of [{}, { ...valid, title: '' }, { ...valid, event_date: day(-1) }, { ...valid, event_time: '7pm' }]) {
    expect((await request(appFor(2)).put('/api/events/1').send(body)).status).toBe(400);
  }
  expect((await request(appFor(1)).put('/api/events/2').send(valid)).status).toBe(409);
  expect((await query(db, 'get', 'SELECT title FROM events WHERE id = 1')).title).toBe('Review session');
});

test('managers see who responded; other members and non-members cannot', async () => {
  await query(db, 'run', "INSERT INTO users(id,name,email,password_hash) VALUES (4,'dave','d@example.test','x')");
  await query(db, 'run', 'INSERT INTO group_members(group_id,user_id) VALUES (1,4)');
  await request(appFor(1)).put('/api/events/1/rsvp').send({ status: 'not_attending' });
  await request(appFor(4)).put('/api/events/1/rsvp').send({ status: 'attending' });
  await request(appFor(2)).put('/api/events/1/rsvp').send({ status: 'attending' });
  const res = await request(appFor(2)).get('/api/events/1/rsvps');
  expect(res.status).toBe(200);
  expect(res.body).toEqual([{ id: 2, name: 'Bob', status: 'attending' }, { id: 4, name: 'dave', status: 'attending' }, { id: 1, name: 'Alice', status: 'not_attending' }]);
  expect((await request(appFor(1)).get('/api/events/1/rsvps')).status).toBe(200);
  expect((await request(appFor(4)).get('/api/events/1/rsvps')).status).toBe(403);
  expect((await request(appFor(3)).get('/api/events/1/rsvps')).status).toBe(403);
  await request(appFor(4)).delete('/api/groups/1/members/me').expect(204);
  expect((await request(appFor(2)).get('/api/events/1/rsvps')).body.map(r => r.id)).toEqual([2, 1]);
});
