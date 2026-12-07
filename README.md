# Group Work

A local final-demo prototype for tracking study habits and finding study groups.
Uses React, Bootstrap, Express, SQLite, bcrypt, express-session, and Jest.

## Run locally

Use Node.js 22.12+ (tested on Node 24). `server/package.json` lists bcrypt and
sqlite3 under `allowScripts`, so npm 12 runs their native build steps during
`npm ci`; older npm versions ignore the field.

```sh
cd server
npm ci
npm run db:init
cd ../client
npm ci
npm run build
cd ../server
npm start
```

Open **http://127.0.0.1:3001**. Choose **Create an account**, register with your
name/email/password, and use the dashboard. Registration signs you in. The standard server saves your data in
`server/database/groupwork.db`. Initialization preserves existing records.

For frontend development, run `npm run dev` inside `client` in another terminal.
Vite proxies `/api` to the backend and keeps the browser's Host header, so the
same-origin check accepts writes. Open http://127.0.0.1:5173 for that setup.
Stop either server with Ctrl+C.

## Seeded presentation rehearsal

Build the client using the local setup above, then run
`npm run demo --prefix server` and open **http://localhost:3002**. This opt-in
server uses `server/database/demo.db`, a separate SQLite database with fictional
accounts, active habits, completion history, study groups, encouragement, and
upcoming events with responses. Sign in through the normal form.

| Demo account | Email | Password |
| --- | --- | --- |
| Alex Rivera, study group creator | `alex@groupwork.example` | `CampusDemo2026!` |
| Jordan Lee, study group member | `jordan@groupwork.example` | `CampusDemo2026!` |
| Sam Patel, outside the study group | `sam@groupwork.example` | `CampusDemo2026!` |

Use a second browser profile or private window for another account. For the
live sequence, use Alex to add, edit, check off, and delete a temporary habit.
Create a temporary group from **Groups**, open it to create and cancel an event,
then delete the group from the list. Use **Web Dev Study Circle** to show real
group progress, existing messages, and **Who responded** on the seeded event.

The demo retains your changes between runs. To refresh the dates and restore
the examples, stop the demo server, move `server/database/demo.db` aside, and
run the demo command again. Use these credentials only for local rehearsal.

On **Home**, use the checklist under **Today’s check-ins** to check off or
undo a habit. In **My Habits**, **Weekly Reset** summarizes scheduled check-ins
from Monday through today and links to the goal editor. When creating a habit,
pick a starter template or choose **Selected days** to schedule it for specific weekdays. Templates fill editable fields and save only when you submit.

## Implemented

- Registration, email/password sign-in, session restoration, and sign-out.
- Unique normalized emails; bcrypt password hashes with work factor 12.
- New session IDs on registration/login; server-side session invalidation on logout.
- SQLite session persistence; HttpOnly/SameSite cookies, cross-origin mutation
  checks, no-store API responses, and rate limiting of failed auth attempts.
- Habit creation, editing, deletion, daily, weekly, or selected-weekday schedules, and completion/undo from Home or My Habits.
- Overall/per-habit progress and history with all-time, seven-day and thirty-day windows.
- Server-side user ownership checks on every personal read and write.
- Study groups: create, browse, search, filter by course, join, leave, edit and
  delete, with creator-only edit and delete APIs and member-only member lists.
- Home loads saved habits and current group memberships.
- Group members can open a seven-day progress summary based on actual habit completions.
- Group pages (`#/groups/:id`) with details, members and upcoming events.
- Group events: members create events and RSVP Going or Can't go, on the group
  page or from Home, which lists upcoming events across the user's groups. The
  organizer or group creator can edit or cancel an event and see who responded.
- Account page (`#/account`, the name in the header): change display name or
  password, and sign out other sessions. Changing the password requires the
  current one and signs out every other session. Failed sign-ins are also
  limited per account.
- Current group members can read and post encouragement messages; access ends when they leave.

## Final submission handoff

Shruti’s local work covers authentication and personal habits documentation,
tests and screenshots, live Home data, and the member-only progress portion of
US09. Brandon’s US09 encouragement-message work is implemented with member-only
read/post access and tests. Dhruvan’s event, RSVP, organizer, and account
settings work is integrated.

| Owner | Remaining final work |
| --- | --- |
| Everyone | Confirm Jira is up to date, rehearse the 5–8 minute hosted demo, upload the project ZIP, and complete the individual peer reviews. |

Open a group from **Groups** to demo progress, encouragement, upcoming events,
and attendees together. The **Progress** and **Encouragement** buttons on the
group list also provide quick access for members.

## API contract

All responses are JSON except successful deletes/logout (204).
Errors use `{ "error": "message" }`.

| Method | Route | Request / response |
| --- | --- | --- |
| POST | `/api/auth/register` | `{name,email,password}` → `{user:{id,name,email}}`, 201; signs in |
| POST | `/api/auth/login` | `{email,password}` → `{user:{id,name,email}}`, 200 |
| POST | `/api/auth/logout` | No body; destroys session, 204 |
| GET | `/api/me` | Current `{id,name,email}`, or 401 |
| PUT | `/api/account` | `{name}`, returns `{user}`, 200 |
| PUT | `/api/account/password` | `{current_password,new_password}`, returns `{user,signed_out}`, 200; wrong current password 403 |
| POST | `/api/account/sign-out-others` | Ends your other sessions, returns `{signed_out}` |
| GET | `/api/habits` | Current user's habits |
| POST | `/api/habits` | `{title,goal,frequency,start_date,weekdays?}` → created habit, 201 |
| PUT | `/api/habits/:id` | Same habit fields → updated habit, 200 |
| DELETE | `/api/habits/:id` | Deletes owned habit and completions, 204 |
| GET | `/api/progress?asOf=YYYY-MM-DD&from=YYYY-MM-DD` | `{asOf,from,expected,completions,percentage,habits,history}` |
| POST | `/api/habits/:id/completions` | `{completed_date:"YYYY-MM-DD"}` → 201; duplicate → 409 |
| DELETE | `/api/habits/:id/completions/:date` | Undo owned completion, 204 |
| GET | `/api/groups?q=&course=&mine=1` | Groups sorted by name, at most 100 |
| GET | `/api/groups/courses` | Course names, one per course ignoring case |
| POST | `/api/groups` | `{name,course,description,meeting_info}`, returns the group, 201; creator joins |
| GET | `/api/groups/:id` | One group; includes `members` only for members |
| GET | `/api/groups/:id/progress` | Members only; seven-day aggregate `{asOf,from,expected,completions,percentage}`, 200; nonmember gets 403 |
| GET | `/api/groups/:id/encouragements` | Current members only; latest 50 messages with author names, 200; nonmember gets 403 |
| POST | `/api/groups/:id/encouragements` | `{message}` (1–500 trimmed characters); current member posts as the signed-in user, returns message, 201; nonmember gets 403 |
| PUT | `/api/groups/:id` | Same fields as create, creator only, 200 |
| PUT | `/api/groups/:id/visibility/private` | Creator only; keeps the group visible to its existing members, 204 |
| DELETE | `/api/groups/:id` | Creator only; removes members, messages and events, 204 |
| POST | `/api/groups/:id/members` | Join as the signed-in user, 201; already a member returns 409 |
| DELETE | `/api/groups/:id/members/me` | Leave, 204; the creator gets 409. Also removes your RSVPs to the group's events |
| GET | `/api/groups/:id/events` | Members only; upcoming events, soonest first, at most 100 |
| POST | `/api/groups/:id/events` | Members only; `{title,event_date,event_time,location,description}`, returns the event, 201 |
| GET | `/api/events` | Upcoming events across your groups, soonest first, at most 10 |
| PUT | `/api/events/:id` | Organizer or group creator; same fields as create, returns the event, 200; past event 409 |
| DELETE | `/api/events/:id` | Organizer or group creator; cancels the event and removes its RSVPs, 204 |
| GET | `/api/events/:id/rsvps` | Organizer or group creator; `[{id,name,status}]`, going first |
| PUT | `/api/events/:id/rsvp` | Members only; `{status}` is `attending` or `not_attending`, returns the event, 200; past event 409 |
| DELETE | `/api/events/:id/rsvp` | Clears your RSVP, 204; none returns 404 |

Only registration/login/logout are public. A password change starts a new
session ID for the current browser and deletes every other stored session for
that user; `sign-out-others` does the same without changing the password.
The new hash is saved after the session steps, so if the change fails the old
password still works. Refreshing a session only updates a row that still
exists, so a request that finishes after sign-out cannot bring a session back.
Each session also records a fingerprint of the password hash it signed in
with, so a sign-in that was still finishing during a password change is
rejected on its next request. All personal endpoints verify a
numeric `req.session.userId` and an existing user. A nonexistent or another user's
habit returns 404 on writes. Frontend requests use same-origin cookies; no user ID
or token is stored in localStorage. Logout/expiry removes access to private data.

Names are 1–100 trimmed characters; emails up to 254 characters are trimmed and
lowercased. Registration passwords are at least eight characters, at most 72
UTF-8 bytes (bcrypt's limit); password whitespace is not trimmed. The UI also
requires matching confirmation. Failed registration/login attempts are limited
to 20 per IP per 15 minutes. Failed logins are also limited to 10 per email
address per 15 minutes, so guesses spread across many IPs still slow down; the
tradeoff is that someone who knows an address can block its sign-in for 15
minutes. Wrong current passwords on the account page are limited to 10 per
account per 15 minutes. Restart resets these single-process limiters.

For a custom schedule, send `frequency: "weekdays"` and `weekdays` as distinct
integers from 0 (Sunday) to 6 (Saturday). Scheduled dates begin on or after the
start date. Existing daily and weekly habits retain their schedules. As with
other schedules, record the new weekday pattern before the first completion.

## Group behavior

Every group response has `id, name, course, description, meeting_info,
creator_id, creator_name, member_count, is_member, is_owner`. The last two are
computed for the signed-in user. `GET /api/groups/:id` adds `members`
(`id, name, joined_at`, no emails) when the viewer is a member.

List filters can be combined. `q` matches the name, course or description as a
literal substring (`%` and `_` are not wildcards). `course` is an exact,
case-insensitive match. `mine=1` (or `true`) keeps only groups the viewer is in.
`q` is limited to 100 characters and `course` to 40; longer values return 400.

Names are 1 to 100 trimmed characters. Course (up to 40), description (up to
1000) and meeting info (up to 200) are optional; blank values are stored as null.
The creator is added as the first member and cannot leave; they delete the group
instead. Edits and deletes from anyone else return 403. Unknown or malformed
group ids return 404. Membership is always taken from the session, never from
the request body.

Group progress uses the viewer's calendar date (the browser sends `X-Time-Zone`,
with UTC as the default). It totals completed and scheduled check-ins across
current members' habits for the seven calendar days ending today. The response
contains only group totals and reporting dates. Joining includes the member's
check-ins in that reporting window, and leaving removes them and revokes access.

Encouragement messages are visible only to current group members. Posting uses
the signed-in session identity, trims the message, and accepts up to 500
characters. The latest 50 messages are returned newest first; leaving revokes
read and post access.

SQL lives in `server/lib/groups.js` (`listGroups`, `getGroup`, `listMembers`,
`listCourses`, `createGroup`, `updateGroup`, `deleteGroup`, `joinGroup`,
`leaveGroup`) so other routers, such as events or the homepage, can reuse it.

## Events and RSVPs

Every event response has `id, group_id, group_name, organizer_id,
organizer_name, title, event_date, event_time, location, description,
going_count, my_rsvp, can_manage, is_member`. `going_count` counts only
`attending` RSVPs from current members. `my_rsvp` is the viewer's status or
null. `can_manage` is true for the organizer and the group creator, who can
edit and cancel the event and list who responded. Only current members can see,
create or RSVP to a group's events, and leaving a group removes your RSVPs.

Titles are 1 to 120 characters, dates are `YYYY-MM-DD` from today on, and times
are 24-hour `HH:MM`. Location (up to 200) and description (up to 1000) are
optional; blank values are stored as null. "Today" is the viewer's date from
the `X-Time-Zone` header (UTC without it). Upcoming lists include events dated
today, even if their time has passed. Events before today cannot be edited or
RSVPed (409). The schema allows only `attending` and `not_attending`, so the UI
offers Going and Can't go. The schema has no cancelled state, so cancelling
deletes the event and its RSVPs after a confirmation.

## Session storage and local secrets

`auth_sessions` is an additional infrastructure table; the original eight product
tables remain. Session data contains cookie settings and userId, not passwords.
Expired sessions are rejected, and expired rows are pruned when sessions are saved.

Local startup creates an ignored `server/database/.session-secret` with mode 0600.
Keeping it lets existing signed session cookies work after a restart. Do not
commit/share that file or either database. Set a stable SESSION_SECRET of at least
32 bytes for production; production startup fails if it is missing or too short.
Sessions expire after 24 hours of inactivity.

Multiple replicas require a shared limiter/store design; the local implementation
is intended for a single Node process. Password resets/email verification are
outside the planned registration/login stories.

## Deploying to Render with Turso

The public deployment is [Group Work](https://cs372-groupwork-team9.onrender.com/).

Use an empty Turso Cloud libSQL database and deploy the `final-integration`
branch with the Render Blueprint in `render.yaml`. It creates one free Node
web service for both the frontend and API. Render prompts for
`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Enter the database URL and its
application token in Render’s dashboard. Render generates the session secret.

The server initializes the hosted schema on startup. Turso stores accounts,
habits, events, and sessions across Render restarts. The local setup still uses
SQLite, and `npm run demo --prefix server` still uses the separate local
rehearsal database.

After deployment, open the HTTPS URL on a second device. Register two test
accounts, check off a habit, and verify that an RSVP survives an app restart.
The free web service
can take about a minute to wake after inactivity.

## Habit and progress behavior

Titles allow 1–120 characters, goals 1–500. Schedules are `daily` or `weekly`.
Weekly means the start weekday, every seven days. After any recorded completion,
the schedule/start date are fixed to preserve history; name/goal remain editable.
The UI confirms habit deletion, which permanently cascades to its history.

Percentage is completed scheduled dates divided by expected scheduled dates,
rounded. Overall progress weights all opportunities. Reporting boundaries are
inclusive, future dates and dates before start are excluded, and empty periods
show 0%. The frontend sends the student's IANA `X-Time-Zone`; the server defaults
to UTC without it. Existing inactive habits retain historical expected dates
because the schema has no pause periods. Streaks are not implemented; percentage
satisfies US06.

## Verification

Run from the repository root.

```sh
npm test --prefix server -- --coverage --testTimeout=20000
npm test --prefix client -- --coverage --collectCoverageFrom='src/**/*.{js,jsx}'
npm run build --prefix client
```

131 tests passed (81 backend and 50 frontend), and the production build
succeeded. The integration coverage run reported 96.95% server line coverage for loaded modules and
90.55% frontend line coverage across `client/src`. The longer server test
timeout accommodates the repeated bcrypt checks on slower machines.

### Local demo checklist

1. Register an account, sign out, try an invalid password, then sign in and
   refresh. The valid session should survive the refresh.
2. Add a daily habit starting today. Check it off, open **Progress** and
   **History**, and confirm one scheduled completion. Visit **Home** to confirm
   the saved habit and check-in show there.
3. Create a study group. Open **Progress** on its card and verify the group shows
   one of one scheduled check-ins. Undo the habit check-in and reopen the group
   panel to verify it shows zero of one.
4. In a second browser profile, register a second account. Its habit list should
   be empty. Browse the group and confirm the Progress button is absent. Join
   the group, open progress and post a message. Verify another member can read it.
5. As the first account, open the group's page and create an event for today.
   As the second account, choose **Going** on Home. As the
   first account, open **Who responded**, edit the event's time, then cancel it
   and confirm it disappears from both accounts' Home pages.
6. Sign the first account in from a third browser profile too. On **Account**
   in the first profile, change its password; the third profile is signed out
   on its next request and the first stays signed in.
7. Leave the group from the second account and verify progress, encouragement,
   and events are no longer visible. Repeat the flow after Render deployment.

The integrated Chrome check used two newly registered accounts and an isolated
database. It covered habit completion and group progress, posting and reading
encouragement, creating an event, RSVPing and refreshing, viewing responses,
editing and canceling the event, and checking member-only access before
joining and after leaving.

### Screenshots

Captured from the running prototype with synthetic accounts and habits.

- [Sign in](docs/screenshots/sign-in.png)
- [Home with saved habits and memberships](docs/screenshots/home.png)
- [Home on mobile](docs/screenshots/home-mobile.png)
- [Habit check-ins](docs/screenshots/habits.png)
- [Personal progress](docs/screenshots/personal-progress.png)
- [Member-only group progress](docs/screenshots/group-progress.png)
- [Member-only group progress on mobile](docs/screenshots/group-progress-mobile.png)
- [Integrated Home with upcoming events](docs/screenshots/integrated-home.png)
- [Integrated group view](docs/screenshots/integrated-group.png)
