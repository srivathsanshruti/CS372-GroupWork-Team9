const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const request = require('supertest');
const { openDatabase } = require('../db');
const { createApp, query } = require('../app');
let db, app;
const account = {name:'Student One',email:'student1@example.test',password:'a-valid-password1'};
const secret = 'test-secret-with-at-least-thirty-two-bytes';
beforeEach(async () => {
  db = await openDatabase(':memory:');
  await new Promise((resolve,reject)=>db.exec(fs.readFileSync(path.join(__dirname,'../schema.sql'),'utf8'),e=>e?reject(e):resolve()));
  app=createApp(db,{sessionSecret:secret});
});
afterEach(async () => new Promise((resolve,reject)=>db.close(e=>e?reject(e):resolve())));
test('registration hashes the password and creates a protected session', async () => {
  const agent=request.agent(app);
  const response=await agent.post('/api/auth/register').send(account);
  expect(response.status).toBe(201);
  expect(response.body.user).toEqual({id:1,name:account.name,email:account.email});
  expect(JSON.stringify(response.body)).not.toMatch(/password/);
  const stored=await query(db,'get','SELECT password_hash FROM users WHERE id=1');
  expect(stored.password_hash).not.toBe(account.password);
  expect(await bcrypt.compare(account.password,stored.password_hash)).toBe(true);
  const cookie=response.headers['set-cookie'][0];
  expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('SameSite=Strict');
  expect((await agent.get('/api/me')).body.id).toBe(1);
  expect((await agent.get('/api/me')).headers['cache-control']).toBe('no-store');
});
test('duplicate emails are normalized and rejected', async () => {
  await request(app).post('/api/auth/register').send(account);
  const response=await request(app).post('/api/auth/register').send({...account,email:' STUDENT1@EXAMPLE.TEST '});
  expect(response.status).toBe(409);
  expect((await query(db,'get','SELECT COUNT(*) AS n FROM users')).n).toBe(1);
});
test('invalid fields, short passwords and bcrypt byte truncation are rejected', async () => {
  for(const body of [{...account,email:'invalid'}, {...account,name:' '}, {...account,password:'short'}, {...account,password:'é'.repeat(37)}, {...account,name:'x'.repeat(101)}]) {
    expect((await request(app).post('/api/auth/register').send(body)).status).toBe(400);
  }
});
test('wrong password and unknown account return the same message', async () => {
  await request(app).post('/api/auth/register').send(account);
  const wrong=await request(app).post('/api/auth/login').send({email:account.email,password:'wrong-password'});
  const missing=await request(app).post('/api/auth/login').send({email:'absent@example.test',password:'wrong-password'});
  expect(wrong.status).toBe(401); expect(missing.status).toBe(401); expect(wrong.body).toEqual(missing.body);
});
test('logout invalidates the session, including a replayed old cookie', async () => {
  const agent=request.agent(app);
  const registration=await agent.post('/api/auth/register').send(account);
  const cookie=registration.headers['set-cookie'][0].split(';')[0];
  expect((await agent.post('/api/auth/logout')).status).toBe(204);
  expect((await agent.get('/api/me')).status).toBe(401);
  expect((await request(app).get('/api/me').set('Cookie',cookie)).status).toBe(401);
});
test('login rotates the old session and password login works after logout', async () => {
  const agent=request.agent(app);
  const registration=await agent.post('/api/auth/register').send(account);
  const oldCookie=registration.headers['set-cookie'][0].split(';')[0];
  const login=await agent.post('/api/auth/login').send({email:'STUDENT1@EXAMPLE.TEST',password:account.password});
  expect(login.status).toBe(200);
  expect(login.headers['set-cookie'][0].split(';')[0]).not.toBe(oldCookie);
  expect((await request(app).get('/api/me').set('Cookie',oldCookie)).status).toBe(401);
  await agent.post('/api/auth/logout');
  expect((await agent.post('/api/auth/login').send(account)).status).toBe(200);
});
test('saved SQLite sessions survive rebuilding the app and expiry revokes access', async () => {
  const registration=await request(app).post('/api/auth/register').send(account);
  const cookie=registration.headers['set-cookie'][0].split(';')[0];
  const restarted=createApp(db,{sessionSecret:secret});
  expect((await request(restarted).get('/api/me').set('Cookie',cookie)).body.id).toBe(1);
  await query(db,'run','UPDATE auth_sessions SET expires_at=0');
  expect((await request(restarted).get('/api/me').set('Cookie',cookie)).status).toBe(401);
});
test('two actual logins cannot access each other’s habits or history', async () => {
  const first=request.agent(app), second=request.agent(app);
  await first.post('/api/auth/register').send(account);
  await second.post('/api/auth/register').send({...account,email:'student2@example.test',name:'Student Two'});
  const created=await first.post('/api/habits').send({title:'Private habit',goal:'Read',frequency:'daily',start_date:'2026-01-01'});
  const id=created.body.id;
  expect((await first.post(`/api/habits/${id}/completions`).send({completed_date:'2026-01-01'})).status).toBe(201);
  const own=await first.get('/api/progress?asOf=2026-01-01');
  const other=await second.get('/api/progress?asOf=2026-01-01');
  expect(own.body.habits).toHaveLength(1); expect(own.body.history).toHaveLength(1);
  expect(other.body.habits).toEqual([]); expect(other.body.history).toEqual([]);
  expect((await second.delete('/api/habits/'+id)).status).toBe(404);
  expect((await second.post(`/api/habits/${id}/completions`).send({completed_date:'2026-01-02'})).status).toBe(404);
});
test('cross-origin login and logout are blocked before changing a session', async () => {
  const agent=request.agent(app);
  expect((await agent.post('/api/auth/register').set('Origin','https://untrusted.example').send(account)).status).toBe(403);
  await agent.post('/api/auth/register').send(account);
  expect((await agent.post('/api/auth/logout').set('Origin','https://untrusted.example')).status).toBe(403);
  expect((await agent.get('/api/me')).body.id).toBe(1);
});
test('repeated invalid auth attempts are rate limited', async () => {
  for(let n=0;n<20;n++) expect((await request(app).post('/api/auth/login').send({})).status).toBe(400);
  const limited=await request(app).post('/api/auth/login').send({});
  expect(limited.status).toBe(429); expect(limited.headers['retry-after']).toBeDefined();
});

const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
const otherAccount = { ...account, email: 'student2@example.test', name: 'Student Two' };

test('account endpoints require a signed-in user', async () => {
  expect((await request(app).put('/api/account').send({ name: 'x' })).status).toBe(401);
  expect((await request(app).put('/api/account/password').send({})).status).toBe(401);
  expect((await request(app).post('/api/account/sign-out-others')).status).toBe(401);
});

test('a user can change their display name', async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send(account);
  expect((await agent.put('/api/account').send({ name: '   ' })).status).toBe(400);
  expect((await agent.put('/api/account').send({ name: 'x'.repeat(101) })).status).toBe(400);
  const res = await agent.put('/api/account').send({ name: '  Renamed Student ', email: 'hijack@example.test' });
  expect(res.status).toBe(200);
  expect(res.body.user).toEqual({ id: 1, name: 'Renamed Student', email: account.email });
  expect((await agent.get('/api/me')).body.name).toBe('Renamed Student');
});

test('changing the password needs the current one and signs out other sessions', async () => {
  const phone = request.agent(app), laptop = request.agent(app);
  await phone.post('/api/auth/register').send(account);
  await laptop.post('/api/auth/login').send(account);
  const stranger = request.agent(app);
  await stranger.post('/api/auth/register').send(otherAccount);
  expect((await phone.put('/api/account/password').send({ current_password: 'wrong-password', new_password: 'new-password-123' })).status).toBe(403);
  expect((await phone.put('/api/account/password').send({ current_password: account.password, new_password: 'short' })).status).toBe(400);
  const changed = await phone.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' });
  expect(changed.status).toBe(200);
  expect(changed.body).toEqual({ user: { id: 1, name: account.name, email: account.email }, signed_out: 1 });
  expect((await phone.get('/api/me')).status).toBe(200);
  expect((await laptop.get('/api/me')).status).toBe(401);
  expect((await stranger.get('/api/me')).body.id).toBe(2);
  expect((await request(app).post('/api/auth/login').send(account)).status).toBe(401);
  expect((await request(app).post('/api/auth/login').send({ email: account.email, password: 'new-password-123' })).status).toBe(200);
  const hash = (await query(db, 'get', 'SELECT password_hash FROM users WHERE id = 1')).password_hash;
  expect(await bcrypt.compare('new-password-123', hash)).toBe(true);
});

test('changing the password rotates the current session id', async () => {
  const agent = request.agent(app);
  const old = cookieOf(await agent.post('/api/auth/register').send(account));
  const changed = await agent.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' });
  expect(cookieOf(changed)).not.toBe(old);
  expect((await request(app).get('/api/me').set('Cookie', old)).status).toBe(401);
});

test('sign out other sessions keeps only the current one', async () => {
  const phone = request.agent(app), laptop = request.agent(app), tablet = request.agent(app), stranger = request.agent(app);
  await phone.post('/api/auth/register').send(account);
  await laptop.post('/api/auth/login').send(account);
  await tablet.post('/api/auth/login').send(account);
  await stranger.post('/api/auth/register').send(otherAccount);
  expect((await phone.post('/api/account/sign-out-others')).body).toEqual({ signed_out: 2 });
  expect((await phone.get('/api/me')).status).toBe(200);
  expect((await laptop.get('/api/me')).status).toBe(401);
  expect((await tablet.get('/api/me')).status).toBe(401);
  expect((await stranger.get('/api/me')).status).toBe(200);
});

test('failed sign-ins are also limited per account across addresses', async () => {
  await request(app).post('/api/auth/register').send(account);
  for (let n = 0; n < 10; n++) {
    expect((await request(app).post('/api/auth/login').send({ email: account.email, password: 'wrong-password' })).status).toBe(401);
  }
  const limited = await request(app).post('/api/auth/login').send({ email: account.email.toUpperCase(), password: account.password });
  expect(limited.status).toBe(429);
  expect(limited.body.error).toMatch(/this account/);
  expect((await request(app).post('/api/auth/login').send({ email: otherAccount.email, password: 'wrong-password' })).status).toBe(401);
});

test('wrong current passwords are rate limited per account', async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send(account);
  for (let n = 0; n < 10; n++) {
    expect((await agent.put('/api/account/password').send({ current_password: 'wrong-password', new_password: 'new-password-123' })).status).toBe(403);
  }
  expect((await agent.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' })).status).toBe(429);
});

test('a request finishing after sign-out cannot bring the session back', async () => {
  const { SQLiteSessionStore } = require('../sessionStore');
  const store = new SQLiteSessionStore(db);
  const session = { cookie: { expires: new Date(Date.now() + 60000).toISOString() }, userId: 1 };
  await new Promise((resolve, reject) => store.set('kept', session, e => e ? reject(e) : resolve()));
  await new Promise((resolve, reject) => store.touch('kept', session, e => e ? reject(e) : resolve()));
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM auth_sessions WHERE sid = ?', ['kept'])).n).toBe(1);
  await new Promise((resolve, reject) => store.destroy('kept', e => e ? reject(e) : resolve()));
  await new Promise((resolve, reject) => store.touch('kept', session, e => e ? reject(e) : resolve()));
  expect((await query(db, 'get', 'SELECT COUNT(*) AS n FROM auth_sessions WHERE sid = ?', ['kept'])).n).toBe(0);
});

test('a password change that fails part way leaves the old password working', async () => {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send(account);
  // Session cleanup fails, the way a busy or full database would.
  await query(db, 'run', "CREATE TEMP TRIGGER fail_sessions BEFORE DELETE ON auth_sessions BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  const res = await agent.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' });
  expect(res.status).toBe(500);
  await query(db, 'run', 'DROP TRIGGER fail_sessions');
  expect((await request(app).post('/api/auth/login').send({ email: account.email, password: 'new-password-123' })).status).toBe(401);
  // The browser may be left on an empty session; signing in again and retrying works.
  const retry = request.agent(app);
  expect((await retry.post('/api/auth/login').send(account)).status).toBe(200);
  expect((await retry.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' })).status).toBe(200);
});

test('a sign-in that finishes after a password change cannot use the old password', async () => {
  const owner = request.agent(app), late = request.agent(app);
  await owner.post('/api/auth/register').send(account);
  await late.post('/api/auth/login').send(account);
  // The late sign-in checked the old password, then saved its session after
  // the change had already swept other sessions.
  const saved = await query(db, 'get', 'SELECT sid, data, expires_at FROM auth_sessions ORDER BY rowid DESC LIMIT 1');
  expect((await owner.put('/api/account/password').send({ current_password: account.password, new_password: 'new-password-123' })).status).toBe(200);
  await query(db, 'run', 'INSERT OR REPLACE INTO auth_sessions(sid, data, expires_at) VALUES (?,?,?)', [saved.sid, saved.data, saved.expires_at]);
  for (const url of ['/api/me', '/api/groups', '/api/events', '/api/account']) {
    const res = url === '/api/account' ? await late.put(url).send({ name: 'Taken over' }) : await late.get(url);
    expect(res.status).toBe(401);
  }
  expect((await owner.get('/api/me')).status).toBe(200);
  expect((await request(app).post('/api/auth/login').send({ email: account.email, password: 'new-password-123' })).status).toBe(200);
});
