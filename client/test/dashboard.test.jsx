import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PersonalDashboard from '../src/PersonalDashboard';
import { localDate } from '../src/api';

const today = localDate();
const habit = {id:1,user_id:1,title:'Read chapter',goal:'Read 10 pages',frequency:'daily',start_date:today,status:'active',completion_count:0,expected:1,completions:0,percentage:0,dueToday:true,completedToday:false};
const progress = {habits:[habit],history:[],percentage:0,expected:1,completions:0,asOf:today};
let records;
beforeEach(() => {
  records=[];
  global.fetch=jest.fn(async (url,options={}) => {
    records.push({url,options});
    return {ok:true,status:200,json:async () => url.endsWith('/me') ? {id:1,name:'Alex',email:'alex@example.test'} : progress};
  });
});
afterEach(() => jest.restoreAllMocks());
async function load() {
  render(<PersonalDashboard />);
  await screen.findAllByText('Read chapter');
}
test('uses current account and has no sample account selector or demo requests', async () => {
  await load();
  expect(screen.getByText('Alex')).toBeInTheDocument();
  expect(screen.queryByText(/Shruti Demo|Local meeting demo/)).not.toBeInTheDocument();
  expect(records.some(record => record.url.includes('/demo'))).toBe(false);
});
test('creates a real habit via the API', async () => {
  const user=userEvent.setup(); await load();
  await user.click(screen.getByRole('button',{name:'+ Add habit'}));
  await user.type(screen.getByLabelText('Name'),'Solve practice problems');
  await user.type(screen.getByLabelText('Goal'),'Solve five problems');
  await user.click(screen.getByRole('button',{name:'Add habit'}));
  await screen.findByText('Habit added.');
  const record=records.find(item=>item.options.method==='POST');
  expect(record.url).toBe('/api/habits');
  expect(JSON.parse(record.options.body)).toEqual({title:'Solve practice problems',goal:'Solve five problems',frequency:'daily',start_date:today});
});
test('completion checkbox writes the actual date and refreshes progress', async () => {
  const user=userEvent.setup(); await load();
  await user.click(screen.getByRole('checkbox'));
  await screen.findByText('Completion saved.');
  const record=records.find(item=>item.options.method==='POST');
  expect(record.url).toBe('/api/habits/1/completions');
  expect(JSON.parse(record.options.body)).toEqual({completed_date:today});
});
test('edit saves updates through PUT', async () => {
  const user=userEvent.setup(); await load();
  await user.click(screen.getByRole('button',{name:'Edit Read chapter'}));
  await user.clear(screen.getByLabelText('Goal'));
  await user.type(screen.getByLabelText('Goal'),'Read 15 pages');
  await user.click(screen.getByRole('button',{name:'Save changes'}));
  await screen.findByText('Habit updated.');
  expect(JSON.parse(records.find(item=>item.options.method==='PUT').options.body).goal).toBe('Read 15 pages');
});
test('delete requires confirmation; cancelling makes no delete request', async () => {
  const user=userEvent.setup(); await load();
  await user.click(screen.getByRole('button',{name:'Delete Read chapter'}));
  expect(screen.getByText('This also removes its completion history. This cannot be undone.')).toBeInTheDocument();
  await user.click(screen.getByRole('button',{name:'Keep habit'}));
  expect(records.some(item=>item.options.method==='DELETE')).toBe(false);
  await user.click(screen.getByRole('button',{name:'Delete Read chapter'}));
  await user.click(screen.getByRole('button',{name:'Delete habit'}));
  await screen.findByText('Habit deleted.');
  expect(records.find(item=>item.options.method==='DELETE').url).toBe('/api/habits/1');
});
test('progress period is sent to the API', async () => {
  const user=userEvent.setup(); await load();
  await user.click(screen.getByRole('button',{name:'Progress'}));
  const beforeFilter = records.length;
  await user.selectOptions(screen.getByLabelText('Reporting period'),'7');
  await waitFor(()=>expect(records.slice(beforeFilter).some(item=>item.url.includes('from='))).toBe(true));
  expect(screen.getByRole('progressbar',{name:'Overall completion'})).toHaveAttribute('aria-valuenow','0');
});
test('expired session clears private data and uses the host login callback', async () => {
  const user=userEvent.setup(); const signIn=jest.fn();
  global.fetch.mockImplementation(async ()=>({ok:false,status:401,json:async()=>({error:'Please sign in.'})}));
  render(<PersonalDashboard onSignIn={signIn}/>);
  await screen.findByText('Sign in to see your habits');
  expect(screen.queryByText('Read chapter')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button',{name:'Sign in'})); expect(signIn).toHaveBeenCalledTimes(1);
});
test('backend errors display without pretending a save succeeded', async () => {
  const user=userEvent.setup(); await load();
  global.fetch.mockImplementation(async ()=>({ok:false,status:409,json:async()=>({error:'Already completed.'})}));
  await user.click(screen.getByRole('checkbox'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Already completed.');
  expect(screen.queryByText('Completion saved.')).not.toBeInTheDocument();
});

test('Weekly Reset shows this week’s habit check-ins and opens the goal editor', async () => {
  const actor = userEvent.setup();
  const fallback = global.fetch;
  global.fetch = jest.fn((url, options) => {
    const from = new URL(url, 'http://localhost').searchParams.get('from');
    if (from && (!options || options.method === 'GET')) {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({
        ...progress, from, habits: [{ ...habit, completedToday: true, completions: 1, percentage: 100 }], completions: 1
      }) });
    }
    return fallback(url, options);
  });
  render(<PersonalDashboard />);
  expect(await screen.findByRole('heading', { name: 'Weekly Reset' })).toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Read chapter this week' })).toHaveAttribute('aria-valuenow', '100');
  await actor.click(screen.getByRole('button', { name: 'Adjust goal for Read chapter' }));
  expect(screen.getByRole('textbox', { name: 'Goal' })).toHaveValue('Read 10 pages');
});

test('custom habit schedules submit the selected weekdays', async () => {
  const actor = userEvent.setup();
  await load();
  await actor.click(screen.getByRole('button', { name: '+ Add habit' }));
  await actor.type(screen.getByLabelText('Name'), 'Run after class');
  await actor.type(screen.getByLabelText('Goal'), 'Jog for 20 minutes');
  await actor.selectOptions(screen.getByLabelText('Repeat'), 'weekdays');
  expect(screen.getByRole('button', { name: 'Add habit' })).toBeDisabled();
  await actor.click(screen.getByRole('checkbox', { name: 'Mon' }));
  await actor.click(screen.getByRole('checkbox', { name: 'Fri' }));
  await actor.click(screen.getByRole('button', { name: 'Add habit' }));
  await screen.findByText('Habit added.');
  expect(JSON.parse(records.find(item => item.options.method === 'POST').options.body))
    .toMatchObject({ frequency: 'weekdays', weekdays: [1, 5] });
});

test('a starter template fills an editable goal and selected-day schedule', async () => {
  const actor = userEvent.setup();
  await load();
  await actor.click(screen.getByRole('button', { name: '+ Add habit' }));
  await actor.click(screen.getByRole('button', { name: 'Pack lunch' }));
  expect(screen.getByLabelText('Name')).toHaveValue('Pack lunch');
  expect(screen.getByLabelText('Repeat')).toHaveValue('weekdays');
  expect(screen.getByRole('checkbox', { name: 'Mon' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Sun' })).not.toBeChecked();
  await actor.clear(screen.getByLabelText('Goal'));
  await actor.type(screen.getByLabelText('Goal'), 'Pack lunch before lab');
  await actor.click(screen.getByRole('button', { name: 'Add habit' }));
  await screen.findByText('Habit added.');
  expect(JSON.parse(records.find(item => item.options.method === 'POST').options.body))
    .toMatchObject({ title: 'Pack lunch', goal: 'Pack lunch before lab', frequency: 'weekdays', weekdays: [1, 2, 3, 4, 5] });
});
