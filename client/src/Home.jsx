import React, { useCallback, useEffect, useState } from 'react';
import SiteHeader from './components/SiteHeader';
import EventCard from './components/EventCard';
import { localDate, writeHabitCheckIn } from './api';
import './style.css';

export default function Home({ user, onSignOut, api, onSignedOut }) {
  const [home, setHome] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [checkInBusy, setCheckInBusy] = useState(false);
  const [checkInError, setCheckInError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([api('/progress', options), api('/groups?mine=1', options)])
      .then(([progress, groups]) => {
        if (!controller.signal.aborted) setHome({ progress, groups });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSignedOut();
        else setError(error.message);
      });
    return () => controller.abort();
  }, [api, attempt, onSignedOut]);

  async function checkIn(habit) {
    setCheckInBusy(true);
    setCheckInError('');
    let saved = false;
    try {
      const today = localDate();
      if (home.progress.asOf === today) {
        await writeHabitCheckIn(api, habit.id, today, !habit.completedToday);
        saved = true;
      }
      const progress = await api('/progress');
      setHome(current => ({ ...current, progress }));
    } catch (error) {
      if (error.status === 401) onSignedOut();
      else setCheckInError(saved ? 'Check-in saved. Refresh the page to see the updated total.' : error.message);
    } finally {
      setCheckInBusy(false);
    }
  }

  // Events load on their own so a failure here leaves the rest of the page.
  const [events, setEvents] = useState(null);
  const [eventsError, setEventsError] = useState('');
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const loadEvents = useCallback(signal => api('/events', { signal })
    .then(list => { if (!signal?.aborted) { setEvents(list); setEventsError(''); } })
    .catch(error => {
      if (signal?.aborted) return;
      if (error.status === 401) onSignedOut();
      else setEventsError(error.message);
    }), [api, onSignedOut]);
  useEffect(() => {
    const controller = new AbortController();
    loadEvents(controller.signal);
    return () => controller.abort();
  }, [loadEvents]);
  async function rsvp(event, status) {
    setRsvpBusy(true); setEventsError('');
    try {
      await api(`/events/${event.id}/rsvp`, status ? { method: 'PUT', body: { status } } : { method: 'DELETE' });
      await loadEvents();
    } catch (error) {
      if (error.status === 401) onSignedOut();
      else setEventsError(error.message);
    } finally { setRsvpBusy(false); }
  }

  const firstName = user.name.trim().split(/\s+/)[0];
  const habits = home?.progress.habits ?? [];
  const due = habits.filter(habit => habit.dueToday);
  const checkedIn = due.filter(habit => habit.completedToday).length;
  const todayPercentage = due.length ? Math.round(checkedIn / due.length * 100) : 0;

  return <div className="personal-app">
    <SiteHeader current="home" user={user} onSignOut={onSignOut} />
    <main className="page-width workspace">
      <div className="page-heading home-heading">
        <div>
          <p className="page-date">{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())}</p>
          <h1>Welcome back, {firstName}</h1>
        </div>
        <a className="btn btn-primary" href="#/dashboard">Open my habits <span aria-hidden="true" /></a>
      </div>
      {error && <div className="feedback failure" role="alert">
        {error} <button type="button" className="btn btn-sm btn-outline-secondary"
          onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button>
      </div>}
      {!home && !error && <p role="status">Loading your homepage…</p>}
      {home && <>
        <section className="home-checkin" aria-labelledby="checkin-heading">
          <div className="home-checkin-top">
            <div>
              <h2 id="checkin-heading">Today’s check-ins</h2>
              <p className="home-summary" aria-live="polite">{due.length
                ? `${checkedIn} of ${due.length} scheduled habits checked in today`
                : 'No habits scheduled for today.'}</p>
            </div>
            {due.length > 0 && <span className="home-checkin-rate" aria-hidden="true">{todayPercentage}<small>%</small></span>}
          </div>
          {due.length > 0 && <div className="checkin-track" role="progressbar" aria-label="Today’s habit completion"
            aria-valuenow={todayPercentage} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${todayPercentage}%` }} />
          </div>}
          {checkInError && <p className="home-checkin-error" role="alert">{checkInError}</p>}
          {due.length > 0 && <ul className="home-checkin-list" aria-label="Habits due today">
            {due.map(habit => <li key={habit.id}>
              <label>
                <input type="checkbox" checked={habit.completedToday} disabled={checkInBusy}
                  onChange={() => checkIn(habit)} />
                <span>{habit.title}</span>
              </label>
            </li>)}
          </ul>}
        </section>
        <div className="home-layout">
          <section className="home-card" aria-labelledby="my-goals-heading">
            <div className="section-heading"><h2 id="my-goals-heading">My recent habits</h2><a className="text-button" href="#/dashboard">View all</a></div>
            {!habits.length ? <p className="empty-copy"><a href="#/dashboard">Add your first habit.</a></p>
              : <ul className="goal-list">{habits.slice(0, 4).map(habit => <li key={habit.id}>
                <div className="goal-main">
                  <span className="goal-title">{habit.title}{habit.completedToday && <span className="status-tag done">Done today</span>}</span>
                  <span className="habit-goal">{habit.goal}</span>
                </div>
                <div className="home-habit-rate">
                  <span className="meter-label">{habit.percentage}% complete</span>
                  <div className="progress" aria-hidden="true">
                    <div className="progress-bar" style={{ width: `${habit.percentage}%` }} />
                  </div>
                </div>
              </li>)}</ul>}
          </section>
          <div className="home-side">
          <section className="home-card" aria-labelledby="my-groups-heading">
            <div className="section-heading"><h2 id="my-groups-heading">My study groups</h2><a className="text-button" href="#/groups">Manage groups</a></div>
            {!home.groups.length ? <p className="empty-copy"><a href="#/groups">Find a study group.</a></p>
              : <ul className="goal-list">{home.groups.map(group => <li key={group.id}>
                <div className="goal-main">
                  <span className="goal-title">{group.name}</span>
                  {Number.isInteger(group.member_count) && <span className="habit-goal">
                    {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
                  </span>}
                </div>
                {group.course && <span className="group-tag">{group.course}</span>}
              </li>)}</ul>}
          </section>
          <section className="home-card" aria-labelledby="events-heading">
            <div className="section-heading"><h2 id="events-heading">Upcoming events</h2></div>
            {eventsError && <p className="feedback failure" role="alert">{eventsError}</p>}
            {!events ? !eventsError && <p className="empty-copy" role="status">Loading events...</p>
              : !events.length ? <p className="empty-copy">No upcoming events. Open a group to plan one.</p>
              : <ul className="event-list">{events.map(event => <EventCard key={event.id} event={event} today={localDate()} busy={rsvpBusy} onRsvp={rsvp} />)}</ul>}
          </section>
          </div>
        </div>
      </>}
    </main>
  </div>;
}
