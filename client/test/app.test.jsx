import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App';

const account={id:1,name:'Student',email:'student@example.test'};
const progress={habits:[],history:[],percentage:0,expected:0,completions:0};
const response=(status,body)=>({status,ok:status<400,json:async()=>body});
beforeEach(()=>{window.location.hash='';});
afterEach(()=>jest.restoreAllMocks());
test('restores an existing session on the homepage and sign-out returns to the login form', async()=>{
 const user=userEvent.setup();
 global.fetch=jest.fn(async(url,options={})=>{
  if(url.endsWith('/auth/logout')) return response(204,null);
  if(url.endsWith('/me')) return response(200,account);
  return response(200,url.includes('/groups') || url.endsWith('/events') ? [] : progress);
 });
 render(<App/>);
 expect(await screen.findByRole('heading',{name:'Welcome back, Student'})).toBeInTheDocument();
 await user.click(screen.getByRole('button',{name:'Sign out'}));
 expect(await screen.findByRole('heading',{name:'Sign in'})).toBeInTheDocument();
 expect(screen.queryByText('No habits yet')).not.toBeInTheDocument();
});
test('sign-in reaches the actual personal dashboard with session-based requests', async()=>{
 let authenticated=false;
 const user=userEvent.setup();
 global.fetch=jest.fn(async(url,options={})=>{
  if(url.endsWith('/auth/login')) { authenticated=true; return response(200,{user:account}); }
  if(url.endsWith('/me')) return authenticated ? response(200,account) : response(401,{error:'Please sign in.'});
  return response(200,url.includes('/groups') || url.endsWith('/events') ? [] : progress);
 });
 render(<App/>);
 await screen.findByRole('heading',{name:'Sign in'});
 await user.type(screen.getByLabelText('Email'),'student@example.test');
 await user.type(screen.getByLabelText('Password'),'a-valid-password');
 await user.click(screen.getByRole('button',{name:'Sign in'}));
 expect(await screen.findByRole('heading',{name:'Welcome back, Student'})).toBeInTheDocument();
 await user.click(screen.getByRole('link',{name:'My habits'}));
 expect(await screen.findByText('No habits yet')).toBeInTheDocument();
 expect(screen.getByText('Student')).toBeInTheDocument();
});
test('homepage links reach the personal dashboard and the groups route', async()=>{
 const user=userEvent.setup();
 global.fetch=jest.fn(async url=>url.endsWith('/me')?response(200,account):url.includes('/groups')||url.endsWith('/events')?response(200,[]):response(200,progress));
 render(<App/>);
 await screen.findByRole('heading',{name:'Welcome back, Student'});
 await user.click(screen.getByRole('link',{name:'Open my habits'}));
 expect(await screen.findByRole('heading',{name:'My habits'})).toBeInTheDocument();
 await user.click(screen.getByRole('link',{name:'Home'}));
 expect(await screen.findByRole('heading',{name:'Welcome back, Student'})).toBeInTheDocument();
 await user.click(screen.getByRole('link',{name:'Groups'}));
 expect(await screen.findByRole('heading',{name:'Groups'})).toBeInTheDocument();
 expect(await screen.findByRole('heading',{name:'No groups yet'})).toBeInTheDocument();
});
test('the group detail route renders that group', async()=>{
 global.fetch=jest.fn(async url=>{
  if(url.endsWith('/me')) return response(200,account);
  if(url==='/api/groups/7') return response(200,{id:7,name:'Chem Lab',course:null,description:null,meeting_info:null,creator_id:1,creator_name:'Student',member_count:1,is_member:true,is_owner:true,members:[{id:1,name:'Student'}]});
  if(url==='/api/groups/7/events') return response(200,[]);
  return response(200,url.includes('/groups')||url.endsWith('/events')?[]:progress);
 });
 window.location.hash='#/groups/7';
 render(<App/>);
 expect(await screen.findByRole('heading',{name:'Chem Lab'})).toBeInTheDocument();
 expect(screen.getByRole('heading',{name:'Upcoming events'})).toBeInTheDocument();
});
test('the account name in the header opens the account page', async()=>{
 global.fetch=jest.fn(async url=>url.endsWith('/me')?response(200,account):response(200,url.includes('/groups')||url.endsWith('/events')?[]:progress));
 render(<App/>);
 await screen.findByRole('heading',{name:'Welcome back, Student'});
 await userEvent.setup().click(screen.getByRole('link',{name:'Student'}));
 expect(await screen.findByRole('heading',{name:'Account'})).toBeInTheDocument();
 expect(screen.getByLabelText('Name')).toHaveValue('Student');
});
