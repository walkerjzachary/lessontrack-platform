# LessonTrack

![CI](https://github.com/walkerjzachary/lessontrack-platform/actions/workflows/ci.yml/badge.svg)

A lightweight lesson and student management app for independent teachers. Track students, set goals, plan lessons, record what happened in class, and keep attendance in one place.

> **Status:** in development. This README describes the plan; features are checked off as they're built.

## Why this exists

I teach English remotely for several schools and platforms. Each one tracks things differently, and none of them give me a single view of a student's goals, lesson history and attendance. LessonTrack is the tool I want for that.

## Features

**Version 1**
- [ ] Students: name, level, notes on goals
- [ ] Goals: per-student goals with a target date and status (active, achieved, dropped)
- [ ] Lessons: date, planned topic, summary of what happened, homework
- [ ] Attendance: attended, absent, late or cancelled
- [ ] Student page: lesson and goal history in one view
- [ ] Login, so each teacher only sees their own students

**Later**
- [ ] Monthly attendance and lesson counts, exportable to CSV
- [ ] Reusable lesson templates
- [ ] Filters (for example, all cancelled lessons this month)

## Tech stack

- **Frontend:** React, TypeScript
- **Backend:** Node.js, Express, TypeScript
- **Database:** SQLite
- **Testing:** Playwright (end-to-end), API tests for every endpoint
- **CI:** GitHub Actions, running the full test suite on every push

## Data model

| Table | Columns |
|-------|---------|
| `users` | id, email, password_hash |
| `students` | id, user_id, name, level, notes |
| `goals` | id, student_id, text, target_date, status |
| `lessons` | id, student_id, date, planned_topic, summary, homework, attendance |

## Testing approach

- API tests cover each endpoint, including bad input and unauthorized access
- Playwright tests cover the main flows: log in, add a student, record a lesson, mark attendance
- Every push runs the whole suite in GitHub Actions

## Getting started

_Coming soon, once there's something to run._

## Data and privacy

All student data in this repository is fictional sample data. No real student information is stored here.

## Roadmap

1. Backend for students and lessons, with API tests
2. Basic frontend to add and view students and lessons
3. Goals and attendance
4. Login
5. Playwright tests and CI pipeline
6. Screenshots and full setup instructions

## Author

Zachary Walker, Wrocław, Poland. [LinkedIn](https://linkedin.com/in/walkerjzachary)
