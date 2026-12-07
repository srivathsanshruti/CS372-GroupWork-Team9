const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { openDatabase } = require('./db');
const { initializeDatabase } = require('./initDb');
const { query } = require('./lib/database');
const { currentDate } = require('./lib/progress');
const { storeFrequency, isScheduled } = require('./lib/habitSchedule');

const demoPath = path.join(__dirname, 'database', 'demo.db');
const password = 'CampusDemo2026!';

async function prepareDemo() {
  try {
    await fs.access(demoPath);
    return initializeDatabase(demoPath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const draft = path.join(path.dirname(demoPath), `.demo-${randomUUID()}.db`);
  const db = await openDatabase(draft);
  const run = (sql, params) => query(db, 'run', sql, params);
  const today = Date.parse(currentDate(Intl.DateTimeFormat().resolvedOptions().timeZone));
  const date = offset => new Date(today + offset * 86400000).toISOString().slice(0, 10);

  try {
    try {
      const schema = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
      await new Promise((resolve, reject) => db.exec(schema, error => error ? reject(error) : resolve()));
      const hash = await bcrypt.hash(password, 12);
      for (const [id, name, email] of [
        [1, 'Alex Rivera', 'alex@groupwork.example'],
        [2, 'Jordan Lee', 'jordan@groupwork.example'],
        [3, 'Sam Patel', 'sam@groupwork.example']
      ]) {
        await run('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)', [id, name, email, hash]);
      }
      for (const [id, user, title, goal, frequency, start, completed] of [
        [1, 1, 'Morning run', 'Run or jog for 25 minutes', 'daily', -5, [-5, -4, -2, 0]],
        [2, 1, 'Pack lunch', 'Pack lunch and a snack before class', 'daily', -5, [-5, -3, -1]],
        [3, 1, 'Sunday reset', 'Do laundry and plan the week', storeFrequency({ frequency: 'weekdays', weekdays: [0] }), -7, [-7, -6, -5, -4, -3, -2, -1, 0]],
        [4, 2, 'Walk after class', 'Take a 20-minute walk before heading home', 'daily', -4, [-4, -3, -1]],
        [5, 3, 'Read before bed', 'Read 15 pages with my phone put away', 'daily', -4, [-4, -2, 0]],
        [6, 1, 'Reset my desk', 'Clear the desk and write tomorrow’s first task', 'daily', -6, [-5, -3, -1]],
        [7, 2, 'Cook at home', 'Make a simple dinner and save a portion for lunch',
          storeFrequency({ frequency: 'weekdays', weekdays: [1, 3, 5] }), -8, [-7, -6, -5, -3, -2, -1]],
        [8, 3, 'Stretch before class', 'Do five minutes of easy stretches',
          storeFrequency({ frequency: 'weekdays', weekdays: [2, 4] }), -8, [-7, -6, -5, -3, -2, -1]]
      ]) {
        await run('INSERT INTO habits (id, user_id, title, goal, frequency, start_date) VALUES (?, ?, ?, ?, ?, ?)',
          [id, user, title, goal, frequency, date(start)]);
        for (const offset of completed.filter(offset =>
          isScheduled({ frequency, start_date: date(start) }, date(offset)))) {
          await run('INSERT INTO habit_completions (habit_id, completed_date) VALUES (?, ?)', [id, date(offset)]);
        }
      }
      await run(`INSERT INTO study_groups (id, creator_id, name, course, description, meeting_info) VALUES
        (1, 1, 'Web Dev Study Circle', 'CS 372', 'Review full-stack concepts and practice for the final demo.', 'Campus library, Room 204'),
        (2, 3, 'Database Lab Partners', 'CS 360', 'Pair up for SQL practice and database design.', 'Computing lab')`);
      await run('INSERT INTO group_members (group_id, user_id) VALUES (1, 1), (1, 2), (2, 3)');
      await run(`INSERT INTO encouragement_messages (group_id, user_id, message) VALUES
        (1, 2, 'Nice work keeping up with the morning runs this week!'),
        (1, 1, 'I’ll bring a few sample problems to our next study session.')`);
      await run(`INSERT INTO events (id, group_id, organizer_id, title, event_date, event_time, location, description) VALUES
        (1, 1, 1, 'CS 372 Demo Dress Rehearsal', ?, '16:00', 'Library, Room 204', 'Bring a laptop. Run the demo with two accounts, then spend ten minutes checking the mobile layout.'),
        (2, 1, 2, 'React Forms and API Debugging Lab', ?, '15:00', 'Computing lab', 'Pair up to build a React form, then swap laptops and test an API validation error.')`,
        [date(2), date(4)]);
      await run(`INSERT INTO rsvps (event_id, user_id, status) VALUES (1, 2, 'attending'), (2, 1, 'not_attending')`);
    } finally {
      await new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
    }
    try { await fs.link(draft, demoPath); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  } finally {
    await fs.unlink(draft);
  }
}

async function startDemo() {
  if (process.env.NODE_ENV === 'production') throw new Error('The demo is for local use only.');
  await prepareDemo();
  process.env.DATABASE_PATH = demoPath;
  process.env.HOST = '127.0.0.1';
  process.env.PORT = '3002';
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  // The server reads DATABASE_PATH on import. Use a separate entry process.
  const { spawn } = require('node:child_process');
  const server = spawn(process.execPath, [path.join(__dirname, 'index.js')], { stdio: 'inherit' });
  server.on('error', error => { console.error(error.message); process.exitCode = 1; });
  server.on('exit', (code, signal) => { process.exitCode = code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? 0 : 1); });
  process.on('SIGINT', () => server.kill('SIGINT'));
  process.on('SIGTERM', () => server.kill('SIGTERM'));
}

startDemo().catch(error => { console.error(error.message); process.exitCode = 1; });
