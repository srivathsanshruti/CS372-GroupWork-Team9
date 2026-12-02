import React, { useState } from 'react';
import { localDate } from '../api';

// Creates an event, or edits one when `event` is passed.
export default function EventForm({ event, saving, onSave, onCancel }) {
  const [values, setValues] = useState(() => event
    ? { title: event.title, event_date: event.event_date, event_time: event.event_time, location: event.location || '', description: event.description || '' }
    : { title: '', event_date: localDate(), event_time: '18:00', location: '', description: '' });
  const update = change => setValues({ ...values, [change.target.name]: change.target.value });
  const heading = event ? 'Edit event' : 'New event';
  return <section className="habit-editor" aria-labelledby="event-editor-title">
    <div className="section-heading">
      <h2 id="event-editor-title">{heading}</h2>
      <button className="btn btn-sm btn-link" disabled={saving} onClick={onCancel}>Close</button>
    </div>
    <form onSubmit={submit => { submit.preventDefault(); onSave(values); }}>
      <fieldset disabled={saving}>
        <label className="form-label" htmlFor="event-title">Title</label>
        <input autoFocus id="event-title" name="title" className="form-control mb-3" maxLength={120} required value={values.title} onChange={update} placeholder="Midterm review session" />
        <div className="form-row-2">
          <div><label className="form-label" htmlFor="event-date">Date</label>
            <input id="event-date" name="event_date" type="date" className="form-control mb-3" required min={localDate()} value={values.event_date} onChange={update} /></div>
          <div><label className="form-label" htmlFor="event-time">Time</label>
            <input id="event-time" name="event_time" type="time" className="form-control mb-3" required value={values.event_time} onChange={update} /></div>
        </div>
        <label className="form-label" htmlFor="event-location">Location (optional)</label>
        <input id="event-location" name="location" className="form-control mb-3" maxLength={200} value={values.location} onChange={update} placeholder="Library, Room 204" />
        <label className="form-label" htmlFor="event-description">Description (optional)</label>
        <textarea id="event-description" name="description" className="form-control mb-3" rows={3} maxLength={1000} value={values.description} onChange={update} />
        <button className="btn btn-primary w-100" type="submit">{saving ? 'Saving...' : event ? 'Save changes' : 'Create event'}</button>
      </fieldset>
    </form>
  </section>;
}
