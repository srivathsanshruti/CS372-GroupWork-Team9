import React, { useEffect, useState } from 'react';

export default function GroupProgress({ group, api, onSignedOut }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api(`/groups/${group.id}/progress`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setSummary(data); })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSignedOut?.();
        else setError(error.message);
      });
    return () => controller.abort();
  }, [api, group.id, onSignedOut]);

  return <section aria-label={`${group.name} progress`} className="group-progress mt-3">
    <h4>Group progress · Last 7 days</h4>
    {error ? <p role="alert">{error}</p> : !summary ? <p role="status">Loading group progress…</p>
      : summary.expected === 0 ? <p>No scheduled habit check-ins in this period.</p>
        : <>
          <p className="mb-0"><strong>{summary.percentage}% complete</strong> · {summary.completions} of {summary.expected} scheduled check-ins</p>
          <div className="progress" role="progressbar" aria-label="Group habit completion"
            aria-valuenow={summary.percentage} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-bar" style={{ width: `${summary.percentage}%` }} />
          </div>
        </>}
  </section>;
}
