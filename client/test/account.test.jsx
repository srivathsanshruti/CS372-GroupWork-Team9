import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AccountPage from '../src/AccountPage';

const user = { id: 1, name: 'Alex Rivera', email: 'alex@example.test' };
let records, reply;
const response = (status, body) => ({ status, ok: status < 400, json: async () => body });
beforeEach(() => {
  records = []; reply = null;
  global.fetch = jest.fn(async (url, options = {}) => {
    records.push({ url, method: options.method || 'GET', body: options.body && JSON.parse(options.body) });
    if (reply) return reply;
    if (url === '/api/account') return response(200, { user: { ...user, name: JSON.parse(options.body).name } });
    if (url === '/api/account/password') return response(200, { user, signed_out: 2 });
    return response(200, { signed_out: 1 });
  });
});
afterEach(() => jest.restoreAllMocks());

test('saves a new name and reports it to the app', async () => {
  const actor = userEvent.setup(), onUserChange = jest.fn();
  render(<AccountPage user={user} onUserChange={onUserChange} />);
  expect(screen.getByText('alex@example.test')).toBeInTheDocument();
  await actor.clear(screen.getByLabelText('Name'));
  await actor.type(screen.getByLabelText('Name'), ' Alex R ');
  await actor.click(screen.getByRole('button', { name: 'Save name' }));
  expect(await screen.findByText('Name updated.')).toBeInTheDocument();
  expect(records[0]).toEqual({ url: '/api/account', method: 'PUT', body: { name: 'Alex R' } });
  expect(onUserChange).toHaveBeenCalledWith({ ...user, name: 'Alex R' });
});

test('changes the password and clears the form', async () => {
  const actor = userEvent.setup();
  render(<AccountPage user={user} />);
  await actor.type(screen.getByLabelText('Current password'), 'old-password');
  await actor.type(screen.getByLabelText('New password'), 'new-password-1');
  await actor.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
  await actor.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByText('Password changed. 2 other sessions were signed out.')).toBeInTheDocument();
  expect(records[0]).toEqual({ url: '/api/account/password', method: 'PUT', body: { current_password: 'old-password', new_password: 'new-password-1' } });
  expect(screen.getByLabelText('Current password')).toHaveValue('');
});

test('mismatched new passwords are caught before any request', async () => {
  const actor = userEvent.setup();
  render(<AccountPage user={user} />);
  await actor.type(screen.getByLabelText('Current password'), 'old-password');
  await actor.type(screen.getByLabelText('New password'), 'new-password-1');
  await actor.type(screen.getByLabelText('Confirm new password'), 'new-password-2');
  await actor.click(screen.getByRole('button', { name: 'Change password' }));
  expect(screen.getByRole('alert')).toHaveTextContent('New passwords do not match.');
  expect(records).toEqual([]);
});

test('a wrong current password shows the error and keeps the user signed in', async () => {
  const actor = userEvent.setup(), onSignedOut = jest.fn();
  reply = response(403, { error: 'Your current password is incorrect.' });
  render(<AccountPage user={user} onSignedOut={onSignedOut} />);
  await actor.type(screen.getByLabelText('Current password'), 'wrong');
  await actor.type(screen.getByLabelText('New password'), 'new-password-1');
  await actor.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
  await actor.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Your current password is incorrect.');
  expect(onSignedOut).not.toHaveBeenCalled();
});

test('signs out other sessions, and a 401 hands control back to the app', async () => {
  const actor = userEvent.setup(), onSignedOut = jest.fn();
  render(<AccountPage user={user} onSignedOut={onSignedOut} />);
  await actor.click(screen.getByRole('button', { name: 'Sign out other sessions' }));
  expect(await screen.findByText('1 other session was signed out.')).toBeInTheDocument();
  reply = response(401, { error: 'Please sign in to manage your account.' });
  await actor.click(screen.getByRole('button', { name: 'Sign out other sessions' }));
  await waitFor(() => expect(onSignedOut).toHaveBeenCalled());
});
