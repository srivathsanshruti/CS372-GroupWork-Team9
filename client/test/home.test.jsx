import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../src/Home';
import { localDate } from '../src/api';

const user = { id: 1, name: 'Alex Rivera' };

test('loads saved habits and memberships, and counts only habits due today', async () => {
  const api = jest.fn(async path => path === '/progress' ? { habits: [
    { id: 1, title: 'Review notes', goal: '15 minutes', percentage: 100, dueToday: true, completedToday: true },
    { id: 2, title: 'Weekly review', percentage: 0, dueToday: false, completedToday: false }
  ] } : path === '/events' ? [] : [{ id: 3, name: 'Algorithms Crew', course: 'CS 372' }]);
  render(<Home user={user} api={api} />);
  expect(await screen.findByText('1 of 1 scheduled habits checked in today')).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Review notes' })).toBeChecked();
  expect(screen.getByText('Algorithms Crew')).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/groups?mine=1', expect.anything());
});

test('offers a retry on failure and shows real empty states after recovery', async () => {
  let failed = false;
  const api = jest.fn(async path => {
    if (path === '/events') return [];
    if (path === '/progress' && !failed) { failed = true; throw new Error('Unable to load data.'); }
    return path === '/progress' ? { habits: [] } : [];
  });
  render(<Home user={user} api={api} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load data.');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('link', { name: 'Add your first habit.' })).toHaveAttribute('href', '#/dashboard');
  expect(screen.getByRole('link', { name: 'Find a study group.' })).toHaveAttribute('href', '#/groups');
});

test('lists upcoming events from my groups and saves an RSVP', async () => {
  const today = new Date().toLocaleDateString('en-CA');
  let event = { id: 4, group_id: 3, group_name: 'Algorithms Crew', organizer_id: 2, organizer_name: 'Bob', title: 'Review session',
    event_date: today, event_time: '19:00', location: 'Library', description: null, going_count: 0, my_rsvp: null, can_manage: false, is_member: true };
  const api = jest.fn(async (path, options = {}) => {
    if (path === '/events/4/rsvp') { event = { ...event, my_rsvp: options.body.status, going_count: 1 }; return event; }
    if (path === '/events') return [event];
    return path === '/progress' ? { habits: [] } : [];
  });
  render(<Home user={user} api={api} />);
  const events = await screen.findByRole('region', { name: 'Upcoming events' });
  expect(await within(events).findByText('Review session')).toBeInTheDocument();
  expect(within(events).getByRole('link', { name: 'Algorithms Crew' })).toHaveAttribute('href', '#/groups/3');
  await userEvent.click(within(events).getByRole('button', { name: 'Going' }));
  expect(api).toHaveBeenCalledWith('/events/4/rsvp', { method: 'PUT', body: { status: 'attending' } });
  expect(await within(events).findByText("You're going")).toBeInTheDocument();
  expect(within(events).getByText(/1 going/)).toBeInTheDocument();
});

test('an events failure keeps the rest of the homepage', async () => {
  const api = jest.fn(async path => {
    if (path === '/events') throw new Error('Unable to load events.');
    return path === '/progress' ? { habits: [] } : [];
  });
  render(<Home user={user} api={api} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load events.');
  expect(screen.getByRole('link', { name: 'Add your first habit.' })).toBeInTheDocument();
});

test('checks off and undoes a habit from Home using the saved state', async () => {
  const today = localDate();
  let completedToday = false;
  const api = jest.fn(async (path, options) => {
    if (path === '/progress') return {
      asOf: today, habits: [{ id: 5, title: 'Morning run', percentage: completedToday ? 100 : 0, completedToday, dueToday: true }]
    };
    if (path.startsWith('/habits/5/completions')) {
      completedToday = options.method === 'POST';
      return null;
    }
    return [];
  });
  render(<Home user={user} api={api} />);
  const checkbox = await screen.findByRole('checkbox', { name: 'Morning run' });
  await userEvent.click(checkbox);
  expect(await screen.findByText('1 of 1 scheduled habits checked in today')).toBeInTheDocument();
  expect(checkbox).toBeChecked();
  expect(api).toHaveBeenCalledWith('/habits/5/completions', { method: 'POST', body: { completed_date: today } });
  await userEvent.click(checkbox);
  expect(await screen.findByText('0 of 1 scheduled habits checked in today')).toBeInTheDocument();
  expect(checkbox).not.toBeChecked();
  expect(api).toHaveBeenCalledWith('/habits/5/completions/' + today, { method: 'DELETE' });
});
