# LessonTrack

![CI](https://github.com/walkerjzachary/lessontrack-platform/actions/workflows/ci.yml/badge.svg)

A lightweight lesson and student management app for independent teachers. Track students, set goals, plan lessons, record what happened in class, and keep attendance in one place.

<!-- Add a screenshot or short screen recording here, e.g.:
![LessonTrack screenshot](docs/screenshot.png)
-->

## Why this exists

I teach English remotely for several schools and platforms. Each one tracks things differently, and none of them give me a single view of a student's goals, lesson history and attendance. LessonTrack is the tool I want for that. It was also a way to practice building a full-stack app with a serious automated test suite.

## Features

- [x] Accounts and login, so each teacher only sees their own students
- [x] Students with a level and notes
- [x] Goals per student, with an optional target date and a status (active, achieved, dropped)
- [x] Lessons with a date, planned topic, summary of what happened and homework
- [x] Attendance for each lesson: attended, absent, late or cancelled
- [x] Student page showing goals and lesson history in one view

**Planned**
- [ ] Monthly attendance and lesson counts, exportable to CSV
- [ ] Reusable lesson templates
- [ ] Filters (for example, all cancelled lessons this month)

## Tech stack

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express, TypeScript
- **Database:** SQLite (better-sqlite3)
- **Testing:** Vitest and Supertest for the API, Playwright for end-to-end browser tests
- **CI:** GitHub Actions

## Testing

- **33 API tests** cover every endpoint, including invalid input, missing records, expired sessions, and a teacher trying to read or change another teacher's data
- **14 Playwright tests** cover the main user flows: registering, logging in and out, adding students and goals, recording attendance, and error messages. Each test creates its own account and runs against a fresh in-memory database
- GitHub Actions runs both suites on every push

## Security notes

- Passwords are hashed with scrypt and a per-user salt, never stored in plain text
- Sessions use a random token in an httpOnly cookie, and only a hash of the token is stored in the database
- Every student, lesson and goal belongs to one teacher; requests for someone else's records return 404
- This is a portfolio project that has not been deployed. Before hosting it, you would also add HTTPS (the session cookie is already marked Secure when `NODE_ENV=production`), rate limiting on login, and CSRF protection

## Getting started

**Prerequisites:** Node.js 20 or newer.

```bash
git clone https://github.com/walkerjzachary/lessontrack-platform.git
cd lessontrack-platform
```

Start the API (runs on port 3001):

```bash
cd server
npm install
npm run dev
```

In a second terminal, start the frontend (runs on port 5173):

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173 and create an account. The database is a local file, `server/lessontrack.db`, created on first run.

### Running the tests

```bash
# API tests
cd server
npm test

# End-to-end tests (stop any dev servers first; Playwright starts its own)
cd client
npx playwright install chromium
npm run e2e
```

## Data and privacy

All sample data in this repository is fictional. Don't commit a real database file; `*.db` is in `.gitignore`.

## Project structure

```
server/   Express API, SQLite database, API tests
client/   React frontend and Playwright end-to-end tests
.github/  GitHub Actions workflow
```

## Author

Zachary Walker, Wrocław, Poland. [LinkedIn](https://linkedin.com/in/walkerjzachary)
