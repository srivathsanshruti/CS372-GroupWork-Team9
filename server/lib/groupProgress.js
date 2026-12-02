const { query } = require('./database');
const { summarize } = require('./progress');

async function getGroupProgress(db, groupId, viewerId, asOf, from) {
  // Verify membership in the same statement that reads the progress data.
  const rows = await query(db, 'all', `
    SELECT h.id, h.frequency, h.start_date, h.status, c.completed_date
    FROM group_members viewer
    JOIN group_members member ON member.group_id = viewer.group_id
    LEFT JOIN habits h ON h.user_id = member.user_id AND h.start_date <= ?
    LEFT JOIN habit_completions c ON c.habit_id = h.id AND c.completed_date BETWEEN ? AND ?
    WHERE viewer.group_id = ? AND viewer.user_id = ?
  `, [asOf, from, asOf, groupId, viewerId]);
  if (!rows.length) return null;

  const habits = new Map();
  const history = [];
  for (const { id, frequency, start_date, status, completed_date } of rows) {
    if (id === null) continue;
    habits.set(id, { id, frequency, start_date, status });
    if (completed_date) history.push({ habit_id: id, completed_date });
  }
  const { expected, completions, percentage } = summarize([...habits.values()], history, asOf, from);
  return { asOf, from, expected, completions, percentage };
}

module.exports = { getGroupProgress };
