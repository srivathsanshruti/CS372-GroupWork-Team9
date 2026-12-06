const fs = require('node:fs');
const path = require('node:path');

// DATABASE_PATH lets a host keep the database on a persistent disk, for
// example /var/data/groupwork.db on Render. Locally it stays in database/.
const databasePath = process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : path.join(__dirname, 'database', 'groupwork.db');

// Resolve only after foreign-key enforcement is enabled on this connection.
function openDatabase(filePath = databasePath) {
  const sqlite3 = require('sqlite3');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(filePath, (error) => {
      if (error) return reject(error);
      db.configure('busyTimeout', 5000);
      db.exec('PRAGMA foreign_keys = ON;', (pragmaError) => {
        if (pragmaError) {
          db.close(() => reject(pragmaError));
          return;
        }
        resolve(db);
      });
    });
  });
}

module.exports = { openDatabase, databasePath };
