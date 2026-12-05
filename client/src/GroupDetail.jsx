import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPersonalApi, localDate } from './api';
import SiteHeader from './components/SiteHeader';
import EventCard from './components/EventCard';
import EventForm from './components/EventForm';
import GroupProgress from './components/GroupProgress';
import GroupEncouragements from './components/GroupEncouragements';
import './style.css';

// One group: details, membership, members and upcoming events.
// Members and events are shown only to members, matching the API.
export default function GroupDetail({ user, groupId, apiBase = '/api', onSignOut, onSignedOut }) {
  const api = useMemo(() => createPersonalApi(apiBase), [apiBase]);
  const [group, setGroup] = useState(null), [events, setEvents] = useState([]);
  // editor is null, 'new', or the event being edited.
  const [missing, setMissing] = useState(false), [editor, setEditor] = useState(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const handleError = useCallback(e => {
    if (!mounted.current) return;
    if (e.status === 401) onSignedOut?.();
    else setError(e.message);
  }, [onSignedOut]);
  const reload = useCallback(async () => {
    // Only numeric ids are groups; #/groups/courses would otherwise fetch the
    // course list and show it as a group.
    if (!/^[1-9]\d*$/.test(groupId)) { if (mounted.current) setMissing(true); return; }
    try {
      const details = await api(`/groups/${encodeURIComponent(groupId)}`);
      const list = details.is_member ? await api(`/groups/${details.id}/events`) : [];
      if (mounted.current) { setGroup(details); setEvents(list); setMissing(false); }
    } catch (e) {
      if (e.status === 404) { if (mounted.current) setMissing(true); }
      else throw e;
    }
  }, [api, groupId]);
  useEffect(() => {
    setLoading(true); setError('');
    reload().catch(handleError).finally(() => { if (mounted.current) setLoading(false); });
  }, [reload, handleError]);

  async function mutate(work, success, afterSave) {
    setSaving(true); setError(''); setNotice('');
    try {
      await work();
      if (mounted.current) { afterSave?.(); if (success) setNotice(success); }
      await reload();
    } catch (e) { handleError(e); }
    finally { if (mounted.current) setSaving(false); }
  }
  const join = () => mutate(() => api(`/groups/${group.id}/members`, { method: 'POST' }), `You joined ${group.name}.`);
  const leave = () => mutate(() => api(`/groups/${group.id}/members/me`, { method: 'DELETE' }), `You left ${group.name}.`, () => setEditor(null));
  const saveEvent = values => editor === 'new'
    ? mutate(() => api(`/groups/${group.id}/events`, { method: 'POST', body: values }), 'Event created.', () => setEditor(null))
    : mutate(() => api(`/events/${editor.id}`, { method: 'PUT', body: values }), 'Event updated.', () => setEditor(null));
  const openEditor = target => { setEditor(target); setNotice(''); };
  const rsvp = (event, status) => mutate(() => status
    ? api(`/events/${event.id}/rsvp`, { method: 'PUT', body: { status } })
    : api(`/events/${event.id}/rsvp`, { method: 'DELETE' }));
  const cancelEvent = event => {
    if (window.confirm(`Cancel ${event.title}? It is removed for everyone, along with its RSVPs.`)) {
      mutate(() => api(`/events/${event.id}`, { method: 'DELETE' }), `${event.title} was canceled.`,
        () => setEditor(current => current?.id === event.id ? null : current));
    }
  };

  return <div className="personal-app">
    <SiteHeader current="groups" user={user} onSignOut={onSignOut} busy={saving} />
    <main className="page-width workspace">
      <p className="back-link"><a href="#/groups">All groups</a></p>
      {notice && <div className="feedback success" role="status">{notice}</div>}
      {error && <div className="feedback failure" role="alert">{error}</div>}
      {loading && !group && !missing && <p className="loading-state" role="status">Loading group...</p>}
      {missing && <div className="empty-state"><h1>Group not found</h1><p>It may have been deleted. <a href="#/groups">Browse groups.</a></p></div>}
      {group && !missing && <>
        <div className="page-heading">
          <div>
            <h1>{group.name}</h1>
            <p className="event-meta group-heading-meta">
              {group.course && <span className="group-tag">{group.course}</span>}
              <span>{group.member_count} {group.member_count === 1 ? 'member' : 'members'}</span>
              <span>Created by {group.is_owner ? 'you' : group.creator_name}</span>
            </p>
          </div>
          {!group.is_member && <button className="btn btn-primary" disabled={saving} onClick={join}>Join group</button>}
          {group.is_member && !group.is_owner && <button className="btn btn-outline-secondary" disabled={saving} onClick={leave}>Leave group</button>}
        </div>
        {(group.description || group.meeting_info) && <section className="group-about">
          {group.description && <p>{group.description}</p>}
          {group.meeting_info && <p className="muted"><strong>Meets:</strong> {group.meeting_info}</p>}
        </section>}
        {!group.is_member ? <div className="empty-state"><h3>Members only</h3><p>Join this group to see its members and events.</p></div>
          : <div className={'habits-layout' + (editor ? ' with-editor' : '')}>
            <div className="group-detail-main">
              <section className="home-card" aria-labelledby="group-events-heading">
                <div className="section-heading">
                  <h2 id="group-events-heading">Upcoming events</h2>
                  <button className="btn btn-sm btn-primary" disabled={saving} onClick={() => openEditor('new')}>+ New event</button>
                </div>
                {!events.length ? <p className="empty-copy">No upcoming events. Plan a study session or meetup.</p>
                  : <ul className="event-list">{events.map(event => <EventCard key={event.id} event={event} today={localDate()} busy={saving} showGroup={false} onRsvp={rsvp}
                    onEdit={openEditor} onCancel={cancelEvent} api={api} onSignedOut={onSignedOut} />)}</ul>}
              </section>
              <section className="home-card" aria-labelledby="group-members-heading">
                <div className="section-heading"><h2 id="group-members-heading">Members</h2><span className="count-label">{group.members?.length || 0}</span></div>
                <ul className="member-list">{(group.members || []).map(member => <li key={member.id}>
                  {member.name}{member.id === group.creator_id && <span className="group-tag">Creator</span>}{member.id === user?.id && <span className="group-tag">You</span>}
                </li>)}</ul>
              </section>
              <div className="group-accountability">
                <GroupProgress group={group} api={api} onSignedOut={onSignedOut} />
                <GroupEncouragements group={group} api={api} onSignedOut={onSignedOut} />
              </div>
            </div>
            {editor && <EventForm key={editor === 'new' ? 'new' : editor.id} event={editor === 'new' ? null : editor} saving={saving} onCancel={() => setEditor(null)} onSave={saveEvent} />}
          </div>}
      </>}
    </main>
  </div>;
}
