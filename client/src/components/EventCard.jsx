import React, { useEffect, useState } from 'react';

// The schema allows only these two RSVP states.
export const RSVP_OPTIONS = [['attending', 'Going'], ['not_attending', "Can't go"]];
const RSVP_STATUS = { attending: "You're going", not_attending: "You can't make it" };

// Dates are YYYY-MM-DD strings; compare them as whole days.
const dayNumber = date => Date.parse(date + 'T00:00:00Z') / 864e5;
export const daysBetween = (from, to) => Math.round(dayNumber(to) - dayNumber(from));

export function eventDay(date, today) {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const options = diff < 7 ? { weekday: 'long' } : { weekday: 'short', month: 'short', day: 'numeric' };
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, options);
}
export const eventTime = time => new Date(`2000-01-01T${time}:00`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

const names = (list, none) => list.length ? list.map(person => person.name).join(', ') : none;

// Who has responded. Only the organizer and the group creator can open it.
// It reloads when the event's own counts change.
function EventResponses({ event, api, onSignedOut }) {
  const [responses, setResponses] = useState(null), [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api(`/events/${event.id}/rsvps`, { signal: controller.signal })
      .then(list => { if (!controller.signal.aborted) { setResponses(list); setError(''); } })
      .catch(e => {
        if (controller.signal.aborted) return;
        if (e.status === 401) onSignedOut?.();
        else setError(e.message);
      });
    return () => controller.abort();
  }, [api, event.id, event.going_count, event.my_rsvp, onSignedOut]);
  if (error) return <p className="feedback failure" role="alert">{error}</p>;
  if (!responses) return <p className="rsvp-status" role="status">Loading responses...</p>;
  const going = responses.filter(r => r.status === 'attending'), notGoing = responses.filter(r => r.status === 'not_attending');
  return <div className="event-responses" role="region" aria-label={`Responses for ${event.title}`}>
    <p><strong>Going ({going.length}):</strong> {names(going, 'No one yet')}</p>
    <p><strong>Can't go ({notGoing.length}):</strong> {names(notGoing, 'No one')}</p>
  </div>;
}

// One event with RSVP buttons. Clicking the active RSVP clears it, so
// onRsvp receives the event and the new status or null. Organizer controls
// show when the viewer can manage the event and the page passes handlers.
export default function EventCard({ event, today, busy, onRsvp, onEdit, onCancel, api, onSignedOut, showGroup = true }) {
  const [showResponses, setShowResponses] = useState(false);
  const date = new Date(event.event_date + 'T12:00:00');
  const status = event.my_rsvp;
  const manage = event.can_manage && (onEdit || onCancel || api);
  return <li className="event">
    <div className="date-block" aria-hidden="true"><span>{date.toLocaleDateString(undefined, { month: 'short' })}</span><strong>{date.getDate()}</strong></div>
    <div className="event-body">
      <h3>{event.title}</h3>
      {showGroup && <p className="event-meta"><a href={`#/groups/${event.group_id}`}>{event.group_name}</a></p>}
      <p className="event-meta event-when">{eventDay(event.event_date, today)}, {eventTime(event.event_time)}{event.location && <><br />{event.location}</>}</p>
      {event.description && <p className="event-description">{event.description}</p>}
      <p className="event-meta event-when">{event.going_count} going. Organized by {event.organizer_name}.</p>
      <div className="rsvp-group" role="group" aria-label={`RSVP for ${event.title}`}>
        {RSVP_OPTIONS.map(([value, label]) => <button key={value} type="button" disabled={busy}
          className={'btn btn-sm ' + (status === value ? 'btn-primary' : 'btn-outline-secondary')}
          aria-pressed={status === value} onClick={() => onRsvp(event, status === value ? null : value)}>{label}</button>)}
      </div>
      <p className="rsvp-status">{status ? RSVP_STATUS[status] : 'Not responded yet'}</p>
      {manage && <div className="event-manage">
        {api && <button type="button" className="text-button" aria-expanded={showResponses}
          aria-label={`Who responded to ${event.title}`} onClick={() => setShowResponses(open => !open)}>Who responded</button>}
        {onEdit && <button type="button" className="text-button" disabled={busy}
          aria-label={`Edit ${event.title}`} onClick={() => onEdit(event)}>Edit</button>}
        {onCancel && <button type="button" className="text-button danger-text" disabled={busy}
          aria-label={`Cancel ${event.title}`} onClick={() => onCancel(event)}>Cancel event</button>}
      </div>}
      {manage && api && showResponses && <EventResponses event={event} api={api} onSignedOut={onSignedOut} />}
    </div>
  </li>;
}
