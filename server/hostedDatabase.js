const fs = require('node:fs/promises');
const path = require('node:path');

async function openHostedDatabase(url, authToken) {
  // Hosted connections only need the network client, which has no native SQLite binding.
  const { createClient } = url.startsWith('file:')
    ? require('@libsql/client')
    : require('@libsql/client/web');
  const client = createClient({ url, authToken, intMode: 'number' });
  try {
    const { rows } = await client.execute('PRAGMA foreign_keys');
    if (rows[0]?.foreign_keys !== 1) throw new Error('The hosted database must enforce foreign keys.');
    const schema = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
    await client.executeMultiple(schema);
  } catch (error) {
    client.close();
    throw error;
  }

  // Match the sqlite3 interface used by the existing query adapter.
  function statement(method, sql, args, callback) {
    client.execute({ sql, args }).then(result => {
      if (method === 'run') {
        callback.call({ lastID: Number(result.lastInsertRowid), changes: result.rowsAffected }, null);
      } else {
        callback(null, method === 'get' ? result.rows[0] : result.rows);
      }
    }, error => {
      if (error.code?.startsWith('SQLITE_CONSTRAINT')) error.code = 'SQLITE_CONSTRAINT';
      callback(error);
    });
  }

  return {
    run: (sql, args, callback) => statement('run', sql, args, callback),
    get: (sql, args, callback) => statement('get', sql, args, callback),
    all: (sql, args, callback) => statement('all', sql, args, callback),
    close: () => client.close()
  };
}

module.exports = { openHostedDatabase };
