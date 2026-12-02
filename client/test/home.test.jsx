import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../src/Home';

const user = { id: 1, name: 'Alex Rivera' };

test('loads saved habits and memberships, and counts only habits due today', async () => {
  const api = jest.fn(async path => path === '/progress' ? { habits: [
    { id: 1, title: 'Review notes', goal: '15 minutes', percentage: 100, dueToday: true, completedToday: true },
    { id: 2, title: 'Weekly review', percentage: 0, dueToday: false, completedToday: false }
  ] } : [{ id: 3, name: 'Algorithms Crew', course: 'CS 372' }]);
  render(<Home user={user} api={api} />);
  expect(await screen.findByText('1 of 1 scheduled habits checked in today')).toBeInTheDocument();
  expect(screen.getByText('Review notes')).toBeInTheDocument();
  expect(screen.getByText('Algorithms Crew')).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/groups?mine=1', expect.anything());
});

test('offers a retry on failure and shows real empty states after recovery', async () => {
  const api = jest.fn()
    .mockRejectedValueOnce(new Error('Unable to load data.'))
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce({ habits: [] })
    .mockResolvedValueOnce([]);
  render(<Home user={user} api={api} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load data.');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('link', { name: 'Add your first habit.' })).toHaveAttribute('href', '#/dashboard');
  expect(screen.getByRole('link', { name: 'Find a study group.' })).toHaveAttribute('href', '#/groups');
});
