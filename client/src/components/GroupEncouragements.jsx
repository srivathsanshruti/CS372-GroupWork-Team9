import React, { useEffect, useState } from 'react';

function formatTimestamp(value) {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function GroupEncouragements({ group, api, onSignedOut }) {
  const [messages, setMessages] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api(`/groups/${group.id}/encouragements`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setMessages(data); })
      .catch(e => {
        if (controller.signal.aborted) return;
        if (e.status === 401) onSignedOut?.();
        else setError(e.message);
      });
    return () => controller.abort();
  }, [api, group.id, onSignedOut]);

  async function postMessage(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await api(`/groups/${group.id}/encouragements`, {
        method: 'POST', body: { message }
      });
      setMessages(current => [created, ...(current || [])].slice(0, 50));
      setMessage('');
    } catch (e) {
      if (e.status === 401) onSignedOut?.();
      else setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return <section aria-label={`${group.name} encouragement messages`} className="group-encouragement mt-3">
    <h4>Encouragement</h4>
    {error && <p role="alert">{error}</p>}
    {messages === null
      ? <p role="status">Loading encouragement messages…</p>
      : messages.length === 0
        ? <p className="encouragement-empty">No messages yet. Send the group some encouragement!</p>
        : <ul className="encouragement-list" aria-label="Encouragement messages">
          {messages.map(item => <li key={item.id}>
            <p>{item.message}</p>
            <span>{item.author_name} · {formatTimestamp(item.created_at)}</span>
          </li>)}
        </ul>}
    <form onSubmit={postMessage}>
      <label className="visually-hidden" htmlFor={`encouragement-${group.id}`}>Write an encouragement message</label>
      <textarea id={`encouragement-${group.id}`} className="form-control" rows={2} maxLength={500}
        value={message} onChange={event => setMessage(event.target.value)} placeholder="Write an encouraging note…" />
      <div className="encouragement-compose">
        <span>{message.length}/500</span>
        <button className="btn btn-sm btn-primary" type="submit"
          disabled={saving || !messages || !message.trim()}>
          {saving ? 'Posting…' : 'Post message'}
        </button>
      </div>
    </form>
  </section>;
}
