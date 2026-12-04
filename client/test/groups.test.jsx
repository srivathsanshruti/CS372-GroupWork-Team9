import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupsPage from '../src/GroupsPage';

const user = { id: 1, name: 'Alex' };
const group = (id, fields) => ({ id, name: 'Group ' + id, course: null, description: null, meeting_info: null, creator_id: 2, creator_name: 'Bob', member_count: 1, is_member: false, is_owner: false, ...fields });
let records, list, encouragements;
const response = (status, body) => ({ status, ok: status < 400, json: async () => body });
beforeEach(() => {
  records = [];
  encouragements = [];
  list = [
    group(1, { name: 'Algorithms Crew', course: 'CS 372', description: 'Weekly problem sets', meeting_info: 'Library 204', member_count: 2 }),
    group(2, { name: 'Morning Runners', is_member: true, member_count: 3 }),
    group(3, { name: 'Chem Lab', creator_id: 1, creator_name: 'Alex', is_member: true, is_owner: true })
  ];
  global.fetch = jest.fn(async (url, options = {}) => {
    records.push({ url, method: options.method || 'GET', body: options.body && JSON.parse(options.body) });
    if (url.endsWith('/encouragements')) {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        const created = { id: encouragements.length + 1, user_id: 1, author_name: 'Alex', message: body.message, created_at: '2026-01-02 12:00:00' };
        encouragements = [created, ...encouragements];
        return response(201, created);
      }
      return response(200, encouragements);
    }
    if (url === '/api/groups/courses') return response(200, ['CS 372']);
    if (options.method === 'POST' && url === '/api/groups') return response(201, group(9, { name: 'New' }));
    if (options.method === 'DELETE') return response(204, null);
    if (options.method === 'POST') return response(201, list[0]);
    return response(200, list);
  });
});
afterEach(() => jest.restoreAllMocks());
const groupItem = name => screen.getByText(name).closest('li');
const lastGet = prefix => records.filter(r => r.method === 'GET' && r.url.startsWith(prefix)).at(-1).url;

test('lists groups with details and the right action for each', async () => {
  render(<GroupsPage user={user} />);
  await screen.findByText('Algorithms Crew');
  const algo = groupItem('Algorithms Crew');
  expect(within(algo).getByText('CS 372')).toBeInTheDocument();
  expect(within(algo).getByText('Weekly problem sets')).toBeInTheDocument();
  expect(within(algo).getByText('2 members')).toBeInTheDocument();
  expect(within(algo).getByText('Created by Bob')).toBeInTheDocument();
  expect(within(algo).getByRole('button', { name: 'Join Algorithms Crew' })).toBeInTheDocument();
  expect(within(algo).queryByRole('button', { name: 'Encouragement for Algorithms Crew' })).not.toBeInTheDocument();
  expect(within(groupItem('Morning Runners')).getByRole('button', { name: 'Leave Morning Runners' })).toBeInTheDocument();
  const own = groupItem('Chem Lab');
  expect(within(own).getByText('1 member')).toBeInTheDocument();
  expect(within(own).getByText('Created by you')).toBeInTheDocument();
  expect(within(own).queryByRole('button', { name: /Leave/ })).not.toBeInTheDocument();
});

test('join and leave call the membership endpoints and refresh', async () => {
  const actor = userEvent.setup();
  render(<GroupsPage user={user} />);
  await actor.click(await screen.findByRole('button', { name: 'Join Algorithms Crew' }));
  expect(await screen.findByText('You joined Algorithms Crew.')).toBeInTheDocument();
  expect(records).toContainEqual(expect.objectContaining({ url: '/api/groups/1/members', method: 'POST' }));
  await actor.click(screen.getByRole('button', { name: 'Leave Morning Runners' }));
  expect(await screen.findByText('You left Morning Runners.')).toBeInTheDocument();
  expect(records).toContainEqual(expect.objectContaining({ url: '/api/groups/2/members/me', method: 'DELETE' }));
  expect(records.filter(r => r.method === 'GET' && r.url.startsWith('/api/groups?')).length).toBe(3);
});

test('search, course and membership filters build the query string', async () => {
  const actor = userEvent.setup();
  render(<GroupsPage user={user} />);
  await screen.findByText('Algorithms Crew');
  await actor.type(screen.getByLabelText('Search groups'), 'algo');
  await waitFor(() => expect(lastGet('/api/groups?')).toBe('/api/groups?q=algo'));
  await actor.selectOptions(screen.getByLabelText('Course'), 'CS 372');
  await waitFor(() => expect(lastGet('/api/groups?')).toBe('/api/groups?q=algo&course=CS+372'));
  await actor.click(screen.getByLabelText('My groups only'));
  await waitFor(() => expect(lastGet('/api/groups?')).toBe('/api/groups?q=algo&course=CS+372&mine=1'));
});

test('creates a group from the form', async () => {
  const actor = userEvent.setup();
  render(<GroupsPage user={user} />);
  await actor.click(await screen.findByRole('button', { name: '+ New group' }));
  await actor.type(screen.getByLabelText('Name'), 'Study Hall');
  await actor.type(screen.getByLabelText('Course (optional)'), 'CS 101');
  await actor.click(screen.getByRole('button', { name: 'Create group' }));
  expect(await screen.findByText('Group created.')).toBeInTheDocument();
  expect(records.find(r => r.method === 'POST').body).toEqual({ name: 'Study Hall', course: 'CS 101', description: '', meeting_info: '' });
  expect(screen.queryByRole('button', { name: 'Create group' })).not.toBeInTheDocument();
});

test('owners confirm before deleting a group', async () => {
  const actor = userEvent.setup();
  render(<GroupsPage user={user} />);
  await actor.click(await screen.findByRole('button', { name: 'Delete Chem Lab' }));
  expect(records.some(r => r.method === 'DELETE')).toBe(false);
  await actor.click(screen.getByRole('button', { name: 'Delete group' }));
  expect(await screen.findByText('Chem Lab was deleted.')).toBeInTheDocument();
  expect(records).toContainEqual(expect.objectContaining({ url: '/api/groups/3', method: 'DELETE' }));
});

test('shows server errors and an empty state', async () => {
  const actor = userEvent.setup();
  list = [];
  render(<GroupsPage user={user} />);
  expect(await screen.findByRole('heading', { name: 'No groups yet' })).toBeInTheDocument();
  global.fetch = jest.fn(async url => url.endsWith('/courses') ? response(200, []) : response(500, { error: 'Something went wrong. Please try again.' }));
  await actor.click(screen.getByLabelText('My groups only'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
});

test('a 401 hands control back to the app', async () => {
  global.fetch = jest.fn(async () => response(401, { error: 'Please sign in to view groups.' }));
  const onSignedOut = jest.fn();
  render(<GroupsPage user={user} onSignedOut={onSignedOut} />);
  await waitFor(() => expect(onSignedOut).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('a slow failing request for an old search does not show its error', async () => {
  const actor = userEvent.setup();
  let failOld;
  global.fetch = jest.fn(async url => {
    if (url === '/api/groups/courses') return response(200, []);
    if (url === '/api/groups?q=a') return new Promise(resolve => { failOld = () => resolve(response(500, { error: 'Stale failure' })); });
    if (url === '/api/groups?q=ab') return response(200, [group(5, { name: 'Ab Group' })]);
    return response(200, list);
  });
  render(<GroupsPage user={user} />);
  await screen.findByText('Algorithms Crew');
  await actor.type(screen.getByLabelText('Search groups'), 'a');
  await waitFor(() => expect(failOld).toBeDefined());
  await actor.type(screen.getByLabelText('Search groups'), 'b');
  expect(await screen.findByText('Ab Group')).toBeInTheDocument();
  await act(async () => { failOld(); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByText('Ab Group')).toBeInTheDocument();
});

test('the selected course stays visible after its last group is deleted', async () => {
  const actor = userEvent.setup();
  let courses = ['CHEM 1'];
  list = [group(3, { name: 'Chem Lab', course: 'CHEM 1', creator_id: 1, is_member: true, is_owner: true })];
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url === '/api/groups/courses') return response(200, courses);
    if (options.method === 'DELETE') { courses = []; list = []; return response(204, null); }
    return response(200, list);
  });
  render(<GroupsPage user={user} />);
  await screen.findByText('Chem Lab');
  await actor.selectOptions(screen.getByLabelText('Course'), 'CHEM 1');
  await actor.click(screen.getByRole('button', { name: 'Delete Chem Lab' }));
  await actor.click(screen.getByRole('button', { name: 'Delete group' }));
  expect(await screen.findByText('Chem Lab was deleted.')).toBeInTheDocument();
  expect(screen.getByLabelText('Course')).toHaveValue('CHEM 1');
});

test('opens the live progress panel only for members and clears it after leaving', async () => {
  const actor = userEvent.setup();
  const defaultFetch = global.fetch;
  global.fetch = jest.fn((url, options) => url === '/api/groups/2/progress'
    ? Promise.resolve(response(200, { expected: 4, completions: 3, percentage: 75 }))
    : defaultFetch(url, options));
  render(<GroupsPage user={user} />);
  await actor.click(await screen.findByRole('button', { name: 'Progress for Morning Runners' }));
  expect(await screen.findByText('75% complete')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Progress for Algorithms Crew' })).not.toBeInTheDocument();
  await actor.click(screen.getByRole('button', { name: 'Leave Morning Runners' }));
  await screen.findByText('You left Morning Runners.');
  expect(screen.queryByText('75% complete')).not.toBeInTheDocument();
});

test('members can read and post encouragement messages', async () => {
  const actor = userEvent.setup();
  render(<GroupsPage user={user} />);
  await actor.click(await screen.findByRole('button', { name: 'Encouragement for Morning Runners' }));
  const panel = await screen.findByRole('region', { name: 'Morning Runners encouragement messages' });
  expect(within(panel).getByText('No messages yet. Send the group some encouragement!')).toBeInTheDocument();
  expect(records).toContainEqual(expect.objectContaining({
    url: '/api/groups/2/encouragements', method: 'GET'
  }));
  await actor.type(within(panel).getByLabelText('Write an encouragement message'), 'You can do this!');
  await actor.click(within(panel).getByRole('button', { name: 'Post message' }));
  expect(await within(panel).findByText('You can do this!')).toBeInTheDocument();
  expect(within(panel).getByText(/Alex ·/)).toBeInTheDocument();
  expect(records).toContainEqual(expect.objectContaining({
    url: '/api/groups/2/encouragements', method: 'POST', body: { message: 'You can do this!' }
  }));
});
