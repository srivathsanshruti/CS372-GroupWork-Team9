import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GroupDetail from '../src/GroupDetail';
import { localDate } from '../src/api';

const user = { id: 1, name: 'Alex' };
const today = localDate();
let group, events, records;
const response = (status, body) => ({ status, ok: status < 400, json: async () => body });
const event = (id, fields) => ({ id, group_id: 5, group_name: 'Algorithms', organizer_id: 2, organizer_name: 'Bob', title: 'Event ' + id, event_date: today, event_time: '19:00', location: null, description: null, going_count: 0, my_rsvp: null, can_manage: false, is_member: true, ...fields });
beforeEach(() => {
  records = [];
  group = { id: 5, name: 'Algorithms', course: 'CS 372', description: 'Problem sets', meeting_info: 'Tuesdays', creator_id: 2, creator_name: 'Bob', member_count: 2, is_member: true, is_owner: false, members: [{ id: 2, name: 'Bob' }, { id: 1, name: 'Alex' }] };
  events = [event(1, { title: 'Review session', location: 'Library', description: 'Bring notes', going_count: 2 }), event(2, { title: 'My session', organizer_id: 1, organizer_name: 'Alex', can_manage: true })];
  global.fetch = jest.fn(async (url, options = {}) => {
    const method = options.method || 'GET';
    records.push({ url, method, body: options.body && JSON.parse(options.body) });
    if (url === '/api/groups/5' && method === 'GET') return response(200, group);
    if (url === '/api/groups/5/progress') return response(200, { expected: 1, completions: 1, percentage: 100 });
    if (url === '/api/groups/5/encouragements') return response(200, []);
    if (url === '/api/groups/5/events' && method === 'GET') return response(200, events);
    if (url === '/api/events/2/rsvps') return response(200, [{ id: 3, name: 'Cara', status: 'attending' }, { id: 4, name: 'Dev', status: 'not_attending' }]);
    if (url === '/api/groups/99') return response(404, { error: 'Group not found.' });
    if (method === 'DELETE') return response(204, null);
    return response(201, events[0]);
  });
});
afterEach(() => jest.restoreAllMocks());
const load = async (id = '5') => {
  render(<GroupDetail user={user} groupId={id} />);
  await screen.findByRole('heading', { name: 'Algorithms' });
};

test('members see details, members and upcoming events', async () => {
  await load();
  expect(await screen.findByText('100% complete')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Post message' })).toBeInTheDocument();
  expect(screen.getByText('Problem sets')).toBeInTheDocument();
  expect(screen.getByText('Tuesdays')).toBeInTheDocument();
  const members = screen.getByRole('region', { name: 'Members' });
  expect(within(members).getAllByRole('listitem').map(li => li.textContent)).toEqual(['BobCreator', 'AlexYou']);
  const card = screen.getByRole('group', { name: 'RSVP for Review session' }).closest('li');
  expect(card).toHaveTextContent('Today, 7:00 PM');
  expect(card).toHaveTextContent('Library');
  expect(card).toHaveTextContent('Bring notes');
  expect(card).toHaveTextContent('2 going. Organized by Bob.');
  for (const name of [/Edit/, /Cancel/, /Who responded/]) expect(within(card).queryByRole('button', { name })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Leave group' })).toBeInTheDocument();
});

test('non-members see a join prompt and no events request is made', async () => {
  group = { ...group, is_member: false, members: undefined };
  const actor = userEvent.setup();
  await load();
  expect(screen.getByText(/Join this group to see its members and events/)).toBeInTheDocument();
  expect(records.some(r => /\/(events|progress|encouragements)$/.test(r.url))).toBe(false);
  await actor.click(screen.getByRole('button', { name: 'Join group' }));
  expect(await screen.findByText('You joined Algorithms.')).toBeInTheDocument();
  expect(records).toContainEqual({ url: '/api/groups/5/members', method: 'POST', body: undefined });
});

test('creates an event from the form', async () => {
  const actor = userEvent.setup();
  await load();
  await actor.click(screen.getByRole('button', { name: '+ New event' }));
  await actor.type(screen.getByLabelText('Title'), 'Midterm review');
  await actor.type(screen.getByLabelText('Location (optional)'), 'Room 204');
  await actor.click(screen.getByRole('button', { name: 'Create event' }));
  expect(await screen.findByText('Event created.')).toBeInTheDocument();
  expect(records.find(r => r.method === 'POST').body).toEqual({ title: 'Midterm review', event_date: today, event_time: '18:00', location: 'Room 204', description: '' });
  expect(screen.queryByRole('button', { name: 'Create event' })).not.toBeInTheDocument();
});

test('RSVP and cancel call the event endpoints', async () => {
  const actor = userEvent.setup();
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  await load();
  await actor.click(within(screen.getByRole('group', { name: 'RSVP for Review session' })).getByRole('button', { name: "Can't go" }));
  await waitFor(() => expect(records).toContainEqual({ url: '/api/events/1/rsvp', method: 'PUT', body: { status: 'not_attending' } }));
  await actor.click(screen.getByRole('button', { name: 'Cancel My session' }));
  expect(window.confirm).toHaveBeenCalledWith('Cancel My session? It is removed for everyone, along with its RSVPs.');
  expect(await screen.findByText('My session was canceled.')).toBeInTheDocument();
  expect(records).toContainEqual({ url: '/api/events/2', method: 'DELETE', body: undefined });
});

test('declining the cancel confirmation does nothing', async () => {
  const actor = userEvent.setup();
  jest.spyOn(window, 'confirm').mockReturnValue(false);
  await load();
  await actor.click(screen.getByRole('button', { name: 'Cancel My session' }));
  expect(records.some(r => r.method === 'DELETE')).toBe(false);
});

test('the organizer edits an event in the form', async () => {
  const actor = userEvent.setup();
  await load();
  await actor.click(screen.getByRole('button', { name: 'Edit My session' }));
  expect(screen.getByRole('heading', { name: 'Edit event' })).toBeInTheDocument();
  const title = screen.getByLabelText('Title');
  expect(title).toHaveValue('My session');
  await actor.clear(title);
  await actor.type(title, 'Moved session');
  await actor.clear(screen.getByLabelText('Time'));
  await actor.type(screen.getByLabelText('Time'), '20:30');
  await actor.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Event updated.')).toBeInTheDocument();
  expect(records).toContainEqual({ url: '/api/events/2', method: 'PUT', body: { title: 'Moved session', event_date: today, event_time: '20:30', location: '', description: '' } });
  expect(screen.queryByRole('heading', { name: 'Edit event' })).not.toBeInTheDocument();
});

test('the organizer sees who responded', async () => {
  const actor = userEvent.setup();
  await load();
  const toggle = screen.getByRole('button', { name: 'Who responded to My session' });
  await actor.click(toggle);
  const responses = await screen.findByRole('region', { name: 'Responses for My session' });
  expect(responses).toHaveTextContent('Going (1): Cara');
  expect(responses).toHaveTextContent("Can't go (1): Dev");
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await actor.click(toggle);
  expect(screen.queryByRole('region', { name: 'Responses for My session' })).not.toBeInTheDocument();
});

test('an unknown group shows a not found message', async () => {
  render(<GroupDetail user={user} groupId="99" />);
  expect(await screen.findByRole('heading', { name: 'Group not found' })).toBeInTheDocument();
});

test('a non-numeric group id is not found without asking the server', async () => {
  render(<GroupDetail user={user} groupId="courses" />);
  expect(await screen.findByRole('heading', { name: 'Group not found' })).toBeInTheDocument();
  expect(records).toEqual([]);
});
