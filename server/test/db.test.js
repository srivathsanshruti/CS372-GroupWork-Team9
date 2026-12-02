const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('DATABASE_PATH moves the database, creating its folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'groupwork-'));
  const file = path.join(dir, 'disk', 'groupwork.db');
  try {
    const out = execFileSync(process.execPath, [path.join(__dirname, '../initDb.js')], { env: { ...process.env, DATABASE_PATH: file }, encoding: 'utf8' });
    expect(out).toContain(file);
    expect(fs.statSync(file).size).toBeGreaterThan(0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
