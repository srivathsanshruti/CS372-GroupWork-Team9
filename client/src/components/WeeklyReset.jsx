import React from 'react';
import { displayDate } from '../api';

export default function WeeklyReset({ progress, onAdjustGoal, busy }) {
  const habits = progress.habits.filter(habit => habit.expected > 0);
  if (!habits.length) return null;

  return <section className="weekly-reset" aria-labelledby="weekly-reset-heading">
    <div className="weekly-reset-heading">
      <div>
        <h2 id="weekly-reset-heading">Weekly Reset</h2>
        <p>{displayDate(progress.from)} – {displayDate(progress.asOf)}</p>
      </div>
      <div className="weekly-reset-total">
        <strong>{progress.completions} / {progress.expected}</strong>
        <span>scheduled check-ins</span>
      </div>
    </div>
    <ul className="weekly-reset-list">
      {habits.map(habit => <li key={habit.id}>
        <div className="weekly-reset-habit">
          <strong>{habit.title}</strong>
          <span>{habit.completions} of {habit.expected} complete</span>
        </div>
        <div className="progress" role="progressbar" aria-label={`${habit.title} this week`}
          aria-valuenow={habit.percentage} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-bar" style={{ width: `${habit.percentage}%` }} />
        </div>
        <button type="button" className="text-button" disabled={busy} aria-label={`Adjust goal for ${habit.title}`}
          onClick={() => onAdjustGoal(habit)}>Adjust goal</button>
      </li>)}
    </ul>
  </section>;
}
