# Group Work

A local final-demo prototype for tracking study habits and finding study groups.
Uses React, Bootstrap, Express, SQLite, bcrypt, express-session, and Jest.

## Run locally

Use Node.js 22.12+ (tested on Node 24).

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
name/email/password, and use the dashboard. Registration signs you in. There are
no seeded users, sample credentials, or demo login endpoints. Your data is saved
in `server/database/groupwork.db`. Initialization preserves existing records.

For frontend development, run `npm run dev` inside `client` in another terminal.
Vite proxies `/api` to the backend. Stop either server with Ctrl+C.

## Implemented

- Registration, email/password sign-in, session restoration, and sign-out.
- Unique normalized emails; bcrypt password hashes with work factor 12.
- New session IDs on registration/login; server-side session invalidation on logout.
- SQLite session persistence; HttpOnly/SameSite cookies, cross-origin mutation
  checks, no-store API responses, and rate limiting of failed auth attempts.
- Habit creation, editing, deletion, daily/weekly schedules, and completion/undo.
- Overall/per-habit progress and history with all-time, seven-day and thirty-day windows.
- Server-side user ownership checks on every personal read and write.
- Study groups: create, browse, search, filter by course, join, leave, edit and
  delete, with creator-only edit and delete APIs and member-only member lists.
- Home loads saved habits and current group memberships.
- Group members can open a seven-day progress summary based on actual habit completions.
- Current group members can read and post encouragement messages; access ends when they leave.

## Final submission handoff

Shruti’s local work covers authentication and personal habits documentation,
tests and screenshots, live Home data, and the member-only progress portion of
US09. Brandon’s US09 encouragement-message work is implemented with member-only
read/post access and tests.

| Owner | Remaining final work |
| --- | --- |
| Brandon | US09 group progress and member-only encouragement messages are implemented. |
| Dhruvan | Finish US10–US12 by adding event creation, upcoming events, persistent RSVPs, and organizer attendance, editing, and cancellation. Lead the Render deployment for US13 and verify the public URL. |
| Everyone | Integrate the final changes, rerun Jest and the production build, test encouragement and RSVP with two accounts, update Jira, and rehearse the 5–8 minute hosted demo. Document the public URL here. |

The **Progress** button on each joined group opens the existing seven-day
aggregate. Reuse `client/src/components/GroupProgress.jsx` when adding
encouragement to the group view. Add the event router after session setup and
before the API 404 handler. The event and RSVP tables are already in
`server/schema.sql`. Use `createPersonalApi('/api')` for client requests and
the session user for authorization.

## API contract

All responses are JSON except successful deletes/logout (204).
Errors use `{ "error": "message" }`.

| Method | Route | Request / response |
| --- | --- | --- |
| POST | `/api/auth/register` | `{name,email,password}` → `{user:{id,name,email}}`, 201; signs in |
| POST | `/api/auth/login` | `{email,password}` → `{user:{id,name,email}}`, 200 |
| POST | `/api/auth/logout` | No body; destroys session, 204 |
| GET | `/api/me` | Current `{id,name,email}`, or 401 |
| GET | `/api/habits` | Current user's habits |
| POST | `/api/habits` | `{title,goal,frequency,start_date}` → created habit, 201 |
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
| DELETE | `/api/groups/:id` | Creator only; removes members, messages and events, 204 |
| POST | `/api/groups/:id/members` | Join as the signed-in user, 201; already a member returns 409 |
| DELETE | `/api/groups/:id/members/me` | Leave, 204; the creator gets 409 |

Only registration/login/logout are public. All personal endpoints verify a
numeric `req.session.userId` and an existing user. A nonexistent or another user's
habit returns 404 on writes. Frontend requests use same-origin cookies; no user ID
or token is stored in localStorage. Logout/expiry removes access to private data.

Names are 1–100 trimmed characters; emails up to 254 characters are trimmed and
lowercased. Registration passwords are at least eight characters, at most 72
UTF-8 bytes (bcrypt's limit); password whitespace is not trimmed. The UI also
requires matching confirmation. Failed registration/login attempts are limited
to 20 per IP per 15 minutes; restart resets this single-process limiter.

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

## Session storage and local secrets

`auth_sessions` is an additional infrastructure table; the original eight product
tables remain. Session data contains cookie settings and userId, not passwords.
Expired sessions are rejected, and expired rows are pruned when sessions are saved.

Local startup creates an ignored `server/database/.session-secret` with mode 0600.
Keeping it lets existing signed session cookies work after a restart. Do not
commit/share that file or either database. Set a stable SESSION_SECRET of at least
32 bytes for production; production startup fails if it is missing or too short.
Sessions expire after 24 hours of inactivity.

Deployment still needs the team's Render setup: a persistent SQLite disk path,
a stable secret, HTTPS, appropriate proxy configuration (`TRUST_PROXY=1` only
behind the expected single trusted proxy), and `HOST=0.0.0.0`. Production cookies
are Secure. Keep database and session storage on the same persistent volume.
Multiple replicas require a shared limiter/store design; the local implementation
is intended for a single Node process. Password resets/email verification are
outside the planned registration/login stories.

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
npm test --prefix server -- --coverage
npm test --prefix client -- --coverage --collectCoverageFrom='src/**/*.{js,jsx}'
npm run build --prefix client
```

79 tests passed, with 51 backend and 28 frontend. Jest reported 95.09% backend
line coverage for loaded modules and 90.77% frontend line coverage across
`client/src`. Both measurements exceed the plan's 30% target for this prototype.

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
   the group, open Progress and Encouragement, post a message, then leave and
   verify that encouragement access closes again.
5. Once teammate features land, run the same two-account flow through
   encouragement, event creation, RSVP updates, and organizer attendance on
   the Render deployment.

Chrome smoke testing with an isolated database and two newly registered
accounts verified sign-in, sign-out, refresh, a saved habit completion on Home,
group creation, joining and leaving, and the 403 response before joining and
after leaving.

### Screenshots

Captured from the running prototype with synthetic accounts and habits.

- [Sign in](docs/screenshots/sign-in.png)
- [Home with saved habits and memberships](docs/screenshots/home.png)
- [Home on mobile](docs/screenshots/home-mobile.png)
- [Habit check-ins](docs/screenshots/habits.png)
- [Personal progress](docs/screenshots/personal-progress.png)
- [Member-only group progress](docs/screenshots/group-progress.png)
- [Member-only group progress on mobile](docs/screenshots/group-progress-mobile.png)
