const dayNumber = date => Date.parse(date + 'T00:00:00Z') / 86400000;
const weekday = day => ((day + 4) % 7 + 7) % 7;
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const customPrefix = 'weekdays:';

function storeFrequency({ frequency, weekdays }) {
  if (frequency === 'daily' || frequency === 'weekly') return frequency;
  if (frequency !== 'weekdays' || !Array.isArray(weekdays) || weekdays.length < 1 ||
      weekdays.length > 7 || weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(weekdays).size !== weekdays.length) return null;
  return customPrefix + [...weekdays].sort((left, right) => left - right).join(',');
}

// Keep the existing database column and API shape for daily and weekly habits.
function publicSchedule(habit) {
  if (!habit.frequency.startsWith(customPrefix)) return habit;
  return { ...habit, frequency: 'weekdays', weekdays: habit.frequency.slice(customPrefix.length).split(',').map(Number) };
}

function scheduledWeekdays(habit) {
  if (habit.frequency === 'daily') return everyDay;
  if (habit.frequency === 'weekly') return [weekday(dayNumber(habit.start_date))];
  return publicSchedule(habit).weekdays || [];
}

function isScheduled(habit, date) {
  return date >= habit.start_date && scheduledWeekdays(habit).includes(weekday(dayNumber(date)));
}

function countScheduled(days, first, last) {
  if (last < first) return 0;
  const startWeekday = weekday(first);
  return days.reduce((total, day) => {
    const offset = (day - startWeekday + 7) % 7;
    return total + Math.max(0, Math.floor((last - first - offset) / 7) + 1);
  }, 0);
}

module.exports = { dayNumber, weekday, storeFrequency, publicSchedule, scheduledWeekdays, isScheduled, countScheduled };
