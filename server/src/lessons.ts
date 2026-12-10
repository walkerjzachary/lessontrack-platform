import type { Express } from "express";
import type Database from "better-sqlite3";
import { addDays, isBadText, isValidDate, isValidTime } from "./validation";

const ATTENDANCE = ["attended", "absent", "late", "cancelled"];
const MAX_RANGE_DAYS = 100;
const MAX_REPEAT_WEEKS = 52;
const MAX_STUDENTS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_ERROR = "date must be a real date, YYYY-MM-DD";
const TIME_ERROR = "start_time must be HH:MM (24-hour)";
const DURATION_ERROR = "duration_minutes must be a whole number from 15 to 480";
const ATTENDANCE_ERROR = `attendance must be one of: ${ATTENDANCE.join(", ")}`;
const STUDENT_IDS_ERROR = `student_ids must be a list of 1 to ${MAX_STUDENTS} different student ids`;

const LESSON_COLS =
  "l.id, l.date, l.start_time, l.duration_minutes, l.series_id, l.planned_topic, l.summary, l.homework";

const placeholders = (n: number) => new Array(n).fill("?").join(",");

const isIntInRange = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function parseStudentIds(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_STUDENTS) return null;
  if (!v.every((x) => Number.isInteger(x) && x > 0)) return null;
  if (new Set(v).size !== v.length) return null;
  return v as number[];
}

type Participant = { id: number; name: string; attendance: string | null };

// Adds a "students" list (with each student's attendance) to lesson rows.
function withStudents<T extends { id: number }>(db: Database.Database, rows: T[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const links = db
    .prepare(
      `SELECT ls.lesson_id, s.id, s.name, ls.attendance
       FROM lesson_students ls
       JOIN students s ON s.id = ls.student_id
       WHERE ls.lesson_id IN (${placeholders(ids.length)})
       ORDER BY s.name, s.id`
    )
    .all(...ids) as Array<{
    lesson_id: number;
    id: number;
    name: string;
    attendance: string | null;
  }>;
  const byLesson = new Map<number, Participant[]>();
  for (const link of links) {
    const list = byLesson.get(link.lesson_id) ?? [];
    list.push({ id: link.id, name: link.name, attendance: link.attendance });
    byLesson.set(link.lesson_id, list);
  }
  return rows.map((r) => ({ ...r, students: byLesson.get(r.id) ?? [] }));
}

export function registerLessonRoutes(app: Express, db: Database.Database) {
  const ownsAll = (studentIds: number[], userId: number) => {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS n FROM students
         WHERE user_id = ? AND id IN (${placeholders(studentIds.length)})`
      )
      .get(userId, ...studentIds) as { n: number };
    return row.n === studentIds.length;
  };

  const getLesson = (userId: number, lessonId: number) => {
    const row = db
      .prepare(`SELECT ${LESSON_COLS} FROM lessons l WHERE l.id = ? AND l.user_id = ?`)
      .get(lessonId, userId) as { id: number } | undefined;
    return row ? withStudents(db, [row])[0] : undefined;
  };

  // All of this teacher's lessons between two dates (inclusive) - for the calendar.
  app.get("/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const { from, to } = req.query;
    if (!isValidDate(from) || !isValidDate(to)) {
      return res
        .status(400)
        .json({ error: "from and to must be real dates, YYYY-MM-DD" });
    }
    if (from > to) {
      return res.status(400).json({ error: "from must not be after to" });
    }
    const days =
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;
    if (days > MAX_RANGE_DAYS) {
      return res
        .status(400)
        .json({ error: `the date range can be at most ${MAX_RANGE_DAYS} days` });
    }
    const rows = db
      .prepare(
        `SELECT ${LESSON_COLS} FROM lessons l
         WHERE l.user_id = ? AND l.date BETWEEN ? AND ?
         ORDER BY l.date, l.start_time, l.id`
      )
      .all(userId, from, to) as Array<{ id: number }>;
    res.json(withStudents(db, rows));
  });

  app.get("/lessons/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const lesson = getLesson(userId, Number(req.params.id));
    if (!lesson) return res.status(404).json({ error: "lesson not found" });
    res.json(lesson);
  });

  // Create one lesson, or a weekly series when repeat_weeks > 0.
  // Every lesson in the series gets the same students.
  app.post("/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const {
      student_ids,
      date,
      planned_topic,
      start_time = "09:00",
      duration_minutes = 60,
      repeat_weeks = 0,
    } = req.body ?? {};

    const studentIds = parseStudentIds(student_ids);
    if (!studentIds) {
      return res.status(400).json({ error: STUDENT_IDS_ERROR });
    }
    if (!isValidDate(date)) {
      return res.status(400).json({ error: DATE_ERROR });
    }
    if (!isValidTime(start_time)) {
      return res.status(400).json({ error: TIME_ERROR });
    }
    if (!isIntInRange(duration_minutes, 15, 480)) {
      return res.status(400).json({ error: DURATION_ERROR });
    }
    if (!isIntInRange(repeat_weeks, 0, MAX_REPEAT_WEEKS)) {
      return res.status(400).json({
        error: `repeat_weeks must be a whole number from 0 to ${MAX_REPEAT_WEEKS}`,
      });
    }
    if (isBadText(planned_topic)) {
      return res.status(400).json({ error: "planned_topic must be text" });
    }
    if (!ownsAll(studentIds, userId)) {
      return res.status(404).json({ error: "student not found" });
    }

    const insertLesson = db.prepare(
      `INSERT INTO lessons
         (user_id, date, start_time, duration_minutes, series_id, planned_topic)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const insertLink = db.prepare(
      "INSERT INTO lesson_students (lesson_id, student_id) VALUES (?, ?)"
    );
    const create = db.transaction(() => {
      let firstId = 0;
      for (let i = 0; i <= repeat_weeks; i++) {
        const result = insertLesson.run(
          userId,
          i === 0 ? date : addDays(date, 7 * i),
          start_time,
          duration_minutes,
          i === 0 ? null : firstId,
          planned_topic ?? null
        );
        const id = Number(result.lastInsertRowid);
        if (i === 0) {
          firstId = id;
          if (repeat_weeks > 0) {
            db.prepare("UPDATE lessons SET series_id = ? WHERE id = ?").run(id, id);
          }
        }
        for (const studentId of studentIds) insertLink.run(id, studentId);
      }
      return firstId;
    });

    const firstId = create();
    res
      .status(201)
      .json({ ...getLesson(userId, firstId)!, lessons_created: repeat_weeks + 1 });
  });

  // A student's lesson history; "attendance" is that student's own attendance.
  app.get("/students/:id/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    const owned = db
      .prepare("SELECT 1 FROM students WHERE id = ? AND user_id = ?")
      .get(studentId, userId);
    if (!owned) {
      return res.status(404).json({ error: "student not found" });
    }
    const rows = db
      .prepare(
        `SELECT ${LESSON_COLS}, ls.attendance AS attendance
         FROM lessons l
         JOIN lesson_students ls ON ls.lesson_id = l.id
         WHERE ls.student_id = ?
         ORDER BY l.date DESC, l.start_time DESC, l.id DESC`
      )
      .all(studentId) as Array<{ id: number }>;
    res.json(withStudents(db, rows));
  });

  // Edit what the lesson is: topic, summary, homework, time, or who is in it.
  // Attendance is set per student with PATCH /lessons/:id/students/:studentId.
  app.patch("/lessons/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const lessonId = Number(req.params.id);
    const exists = db
      .prepare("SELECT 1 FROM lessons WHERE id = ? AND user_id = ?")
      .get(lessonId, userId);
    if (!exists) {
      return res.status(404).json({ error: "lesson not found" });
    }
    const body = req.body ?? {};
    if ("attendance" in body) {
      return res.status(400).json({
        error: "set attendance with PATCH /lessons/:id/students/:studentId",
      });
    }
    const updates: Record<string, string | number | null> = {};

    for (const field of ["planned_topic", "summary", "homework"]) {
      if (field in body) {
        if (isBadText(body[field])) {
          return res.status(400).json({ error: `${field} must be text` });
        }
        updates[field] = body[field] ?? null;
      }
    }
    if ("date" in body) {
      if (!isValidDate(body.date)) {
        return res.status(400).json({ error: DATE_ERROR });
      }
      updates.date = body.date;
    }
    if ("start_time" in body) {
      if (!isValidTime(body.start_time)) {
        return res.status(400).json({ error: TIME_ERROR });
      }
      updates.start_time = body.start_time;
    }
    if ("duration_minutes" in body) {
      if (!isIntInRange(body.duration_minutes, 15, 480)) {
        return res.status(400).json({ error: DURATION_ERROR });
      }
      updates.duration_minutes = body.duration_minutes;
    }

    let studentIds: number[] | null = null;
    if ("student_ids" in body) {
      studentIds = parseStudentIds(body.student_ids);
      if (!studentIds) {
        return res.status(400).json({ error: STUDENT_IDS_ERROR });
      }
      if (!ownsAll(studentIds, userId)) {
        return res.status(404).json({ error: "student not found" });
      }
    }

    const keys = Object.keys(updates);
    if (keys.length === 0 && studentIds === null) {
      return res.status(400).json({ error: "nothing to update" });
    }

    db.transaction(() => {
      if (keys.length > 0) {
        db.prepare(
          `UPDATE lessons SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`
        ).run(...Object.values(updates), lessonId);
      }
      if (studentIds) {
        db.prepare(
          `DELETE FROM lesson_students
           WHERE lesson_id = ? AND student_id NOT IN (${placeholders(studentIds.length)})`
        ).run(lessonId, ...studentIds);
        const add = db.prepare(
          "INSERT OR IGNORE INTO lesson_students (lesson_id, student_id) VALUES (?, ?)"
        );
        for (const studentId of studentIds) add.run(lessonId, studentId);
      }
    })();

    res.json(getLesson(userId, lessonId));
  });

  // Mark one student's attendance in a lesson (null clears it).
  app.patch("/lessons/:id/students/:studentId", (req, res) => {
    const userId = res.locals.user.id as number;
    const lessonId = Number(req.params.id);
    const studentId = Number(req.params.studentId);
    const lesson = db
      .prepare("SELECT 1 FROM lessons WHERE id = ? AND user_id = ?")
      .get(lessonId, userId);
    if (!lesson) {
      return res.status(404).json({ error: "lesson not found" });
    }
    const link = db
      .prepare("SELECT 1 FROM lesson_students WHERE lesson_id = ? AND student_id = ?")
      .get(lessonId, studentId);
    if (!link) {
      return res.status(404).json({ error: "student is not in this lesson" });
    }
    const body = req.body ?? {};
    if (!("attendance" in body)) {
      return res
        .status(400)
        .json({ error: "attendance is required (use null to clear it)" });
    }
    if (body.attendance !== null && !ATTENDANCE.includes(body.attendance)) {
      return res.status(400).json({ error: ATTENDANCE_ERROR });
    }
    db.prepare(
      "UPDATE lesson_students SET attendance = ? WHERE lesson_id = ? AND student_id = ?"
    ).run(body.attendance, lessonId, studentId);
    res.json(getLesson(userId, lessonId));
  });

  // ?scope=one (default) deletes this lesson only.
  // ?scope=following deletes this lesson and every later one in its series.
  app.delete("/lessons/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const lessonId = Number(req.params.id);
    const lesson = db
      .prepare("SELECT id, date, series_id FROM lessons WHERE id = ? AND user_id = ?")
      .get(lessonId, userId) as
      | { id: number; date: string; series_id: number | null }
      | undefined;
    if (!lesson) {
      return res.status(404).json({ error: "lesson not found" });
    }
    const scope = req.query.scope === undefined ? "one" : req.query.scope;
    if (scope !== "one" && scope !== "following") {
      return res
        .status(400)
        .json({ error: "scope must be 'one' or 'following'" });
    }
    if (scope === "following" && lesson.series_id !== null) {
      db.prepare(
        "DELETE FROM lessons WHERE series_id = ? AND date >= ? AND user_id = ?"
      ).run(lesson.series_id, lesson.date, userId);
    } else {
      db.prepare("DELETE FROM lessons WHERE id = ?").run(lessonId);
    }
    res.status(204).end();
  });
}
