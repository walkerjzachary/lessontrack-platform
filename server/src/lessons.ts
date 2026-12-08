import type { Express } from "express";
import type Database from "better-sqlite3";
import { addDays, isBadText, isValidDate, isValidTime } from "./validation";

const ATTENDANCE = ["attended", "absent", "late", "cancelled"];
const MAX_RANGE_DAYS = 100;
const MAX_REPEAT_WEEKS = 52;
const DAY_MS = 24 * 60 * 60 * 1000;

const isIntInRange = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const DATE_ERROR = "date must be a real date, YYYY-MM-DD";
const TIME_ERROR = "start_time must be HH:MM (24-hour)";
const DURATION_ERROR = "duration_minutes must be a whole number from 15 to 480";
const ATTENDANCE_ERROR = `attendance must be one of: ${ATTENDANCE.join(", ")}`;

export function registerLessonRoutes(app: Express, db: Database.Database) {
  const studentOwned = (studentId: number, userId: number) =>
    db
      .prepare("SELECT 1 FROM students WHERE id = ? AND user_id = ?")
      .get(studentId, userId) !== undefined;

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
    res.json(
      db
        .prepare(
          `SELECT l.*, s.name AS student_name
           FROM lessons l
           JOIN students s ON s.id = l.student_id
           WHERE s.user_id = ? AND l.date BETWEEN ? AND ?
           ORDER BY l.date, l.start_time, l.id`
        )
        .all(userId, from, to)
    );
  });

  // Create one lesson, or a weekly series when repeat_weeks > 0.
  app.post("/students/:id/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    const {
      date,
      planned_topic,
      attendance,
      start_time = "09:00",
      duration_minutes = 60,
      repeat_weeks = 0,
    } = req.body ?? {};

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
    if (attendance != null && !ATTENDANCE.includes(attendance)) {
      return res.status(400).json({ error: ATTENDANCE_ERROR });
    }
    if (attendance != null && repeat_weeks > 0) {
      return res.status(400).json({
        error: "attendance can't be set when creating a repeating series",
      });
    }

    const insert = db.prepare(
      `INSERT INTO lessons
         (student_id, date, start_time, duration_minutes, series_id, planned_topic, attendance)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const create = db.transaction(() => {
      const first = insert.run(
        studentId,
        date,
        start_time,
        duration_minutes,
        null,
        planned_topic ?? null,
        attendance ?? null
      );
      const firstId = Number(first.lastInsertRowid);
      if (repeat_weeks > 0) {
        db.prepare("UPDATE lessons SET series_id = ? WHERE id = ?").run(
          firstId,
          firstId
        );
        for (let i = 1; i <= repeat_weeks; i++) {
          insert.run(
            studentId,
            addDays(date, 7 * i),
            start_time,
            duration_minutes,
            firstId,
            planned_topic ?? null,
            null
          );
        }
      }
      return firstId;
    });

    const firstId = create();
    const lesson = db.prepare("SELECT * FROM lessons WHERE id = ?").get(firstId);
    res.status(201).json({ ...(lesson as object), lessons_created: repeat_weeks + 1 });
  });

  app.get("/students/:id/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    res.json(
      db
        .prepare(
          "SELECT * FROM lessons WHERE student_id = ? ORDER BY date DESC, start_time DESC, id DESC"
        )
        .all(studentId)
    );
  });

  app.patch("/lessons/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const lessonId = Number(req.params.id);
    const lesson = db
      .prepare(
        `SELECT l.id FROM lessons l
         JOIN students s ON s.id = l.student_id
         WHERE l.id = ? AND s.user_id = ?`
      )
      .get(lessonId, userId);
    if (!lesson) {
      return res.status(404).json({ error: "lesson not found" });
    }
    const body = req.body ?? {};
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
    if ("attendance" in body) {
      if (body.attendance !== null && !ATTENDANCE.includes(body.attendance)) {
        return res.status(400).json({ error: ATTENDANCE_ERROR });
      }
      updates.attendance = body.attendance;
    }

    const keys = Object.keys(updates);
    if (keys.length === 0) {
      return res.status(400).json({ error: "nothing to update" });
    }
    db.prepare(
      `UPDATE lessons SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`
    ).run(...Object.values(updates), lessonId);

    res.json(db.prepare("SELECT * FROM lessons WHERE id = ?").get(lessonId));
  });

  // ?scope=one (default) deletes this lesson only.
  // ?scope=following deletes this lesson and every later one in its series.
  app.delete("/lessons/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const lessonId = Number(req.params.id);
    const lesson = db
      .prepare(
        `SELECT l.id, l.date, l.series_id FROM lessons l
         JOIN students s ON s.id = l.student_id
         WHERE l.id = ? AND s.user_id = ?`
      )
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
      db.prepare("DELETE FROM lessons WHERE series_id = ? AND date >= ?").run(
        lesson.series_id,
        lesson.date
      );
    } else {
      db.prepare("DELETE FROM lessons WHERE id = ?").run(lessonId);
    }
    res.status(204).end();
  });
}
