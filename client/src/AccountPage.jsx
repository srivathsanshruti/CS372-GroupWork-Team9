import React, { useMemo, useRef, useEffect, useState } from 'react';
import { createPersonalApi } from './api';
import SiteHeader from './components/SiteHeader';
import './style.css';

const EMPTY_PASSWORDS = { current: '', next: '', confirm: '' };
const sessionsText = count => count === 1 ? '1 other session was signed out.' : `${count} other sessions were signed out.`;

// Name, password and session settings for the signed-in user. onUserChange
// lets App update the name shown in the header.
export default function AccountPage({ user, apiBase = '/api', onSignOut, onSignedOut, onUserChange }) {
  const api = useMemo(() => createPersonalApi(apiBase), [apiBase]);
  const [name, setName] = useState(user?.name || '');
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS);
  const [saving, setSaving] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  async function run(work) {
    setSaving(true); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      if (!mounted.current) return;
      if (e.status === 401) onSignedOut?.();
      else setError(e.message);
    }
    finally { if (mounted.current) setSaving(false); }
  }
  const saveName = event => {
    event.preventDefault();
    run(async () => {
      const result = await api('/account', { method: 'PUT', body: { name: name.trim() } });
      onUserChange?.(result.user);
      setName(result.user.name);
      setNotice('Name updated.');
    });
  };
  const changePassword = event => {
    event.preventDefault();
    if (passwords.next !== passwords.confirm) return setError('New passwords do not match.');
    if (new TextEncoder().encode(passwords.next).length > 72) return setError('Use a password no longer than 72 UTF-8 bytes.');
    run(async () => {
      const result = await api('/account/password', { method: 'PUT', body: { current_password: passwords.current, new_password: passwords.next } });
      setPasswords(EMPTY_PASSWORDS);
      setNotice('Password changed. ' + sessionsText(result.signed_out));
    });
  };
  const signOutOthers = () => run(async () => {
    const result = await api('/account/sign-out-others', { method: 'POST' });
    setNotice(result.signed_out ? sessionsText(result.signed_out) : 'No other sessions were signed in.');
  });
  const updatePassword = event => setPasswords({ ...passwords, [event.target.name]: event.target.value });

  return <div className="personal-app">
    <SiteHeader current="account" user={user} onSignOut={onSignOut} busy={saving} />
    <main className="page-width workspace account-page">
      <div className="page-heading"><div><h1>Account</h1><p className="muted mb-0">{user?.email}</p></div></div>
      {notice && <div className="feedback success" role="status">{notice}</div>}
      {error && <div className="feedback failure" role="alert">{error}</div>}

      <section className="home-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <form onSubmit={saveName}><fieldset disabled={saving}>
          <label className="form-label" htmlFor="account-name">Name</label>
          <input id="account-name" className="form-control mb-3" required maxLength={100} autoComplete="name" value={name} onChange={event => setName(event.target.value)} />
          <button className="btn btn-primary" type="submit">Save name</button>
        </fieldset></form>
      </section>

      <section className="home-card" aria-labelledby="password-heading">
        <h2 id="password-heading">Password</h2>
        <p className="card-note">Changing your password signs you out everywhere else.</p>
        <form onSubmit={changePassword}><fieldset disabled={saving}>
          <label className="form-label" htmlFor="current-password">Current password</label>
          <input id="current-password" name="current" type="password" className="form-control mb-3" required autoComplete="current-password" value={passwords.current} onChange={updatePassword} />
          <label className="form-label" htmlFor="new-password">New password</label>
          <input id="new-password" name="next" type="password" className="form-control mb-2" required minLength={8} autoComplete="new-password" value={passwords.next} onChange={updatePassword} aria-describedby="new-password-help" />
          <p id="new-password-help" className="field-note mt-0">At least 8 characters; no more than 72 UTF-8 bytes.</p>
          <label className="form-label" htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" name="confirm" type="password" className="form-control mb-3" required autoComplete="new-password" value={passwords.confirm} onChange={updatePassword} />
          <button className="btn btn-primary" type="submit">Change password</button>
        </fieldset></form>
      </section>

      <section className="home-card" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">Sessions</h2>
        <p className="card-note">Sign out on every other browser and device. You stay signed in here.</p>
        <button className="btn btn-outline-secondary mb-3" disabled={saving} onClick={signOutOthers}>Sign out other sessions</button>
      </section>
    </main>
  </div>;
}
