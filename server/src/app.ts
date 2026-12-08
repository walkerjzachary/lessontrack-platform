import express from "express";
import type Database from "better-sqlite3";
import { registerAuthRoutes, requireAuth } from "./auth";
import { registerGoalRoutes } from "./goals";

const ATTENDANCE = ["attended", "absent", "late", "cancelled"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isBadText = (v: unknown) =>
  v !== undefined && v !== null && typeof v !== "string";

function isValidDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function createApp(db: Database.Database) {
  const app = express();
  app.use(express.json());

  registerAuthRoutes(app, db);
  app.use(["/students", "/lessons", "/goals"], requireAuth(db));

  const studentOwned = (studentId: number, userId: number) =>
    db
      .prepare("SELECT 1 FROM students WHERE id = ? AND user_id = ?")
      .get(studentId, userId) !== undefined;

  // ---------- Students ----------
  app.post("/students", (req, res) => {
    const userId = res.locals.user.id as number;
    const { name, level, notes } = req.body ?? {};
    if (typeof name !== "string" || name.trim() === "") {
      return res.status(400).json({ error: "name is required" });
    }
    if (isBadText(level) || isBadText(notes)) {
      return res.status(400).json({ error: "level and notes must be text" });
    }
    const result = db
      .prepare("INSERT INTO students (user_id, name, level, notes) VALUES (?, ?, ?, ?)")
      .run(userId, name.trim(), level ?? null, notes ?? null);
    const student = db
      .prepare("SELECT id, name, level, notes FROM students WHERE id = ?")
      .get(result.lastInsertRowid);
    res.status(201).json(student);
  });

  app.get("/students", (_req, res) => {
    const userId = res.locals.user.id as number;
    res.json(
      db
        .prepare("SELECT id, name, level, notes FROM students WHERE user_id = ? ORDER BY name")
        .all(userId)
    );
  });

  // ---------- Lessons ----------
  app.post("/students/:id/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    const { date, planned_topic, attendance } = req.body ?? {};
    if (!isValidDate(date)) {
      return res.status(400).json({ error: "date must be a real date, YYYY-MM-DD" });
    }
    if (isBadText(planned_topic)) {
      return res.status(400).json({ error: "planned_topic must be text" });
    }
    if (attendance != null && !ATTENDANCE.includes(attendance)) {
      return res.status(400).json({ error: `attendance must be one of: ${ATTENDANCE.join(", ")}` });
    }
    const result = db
      .prepare(
        "INSERT INTO lessons (student_id, date, planned_topic, attendance) VALUES (?, ?, ?, ?)"
      )
      .run(studentId, date, planned_topic ?? null, attendance ?? null);
    const lesson = db
      .prepare("SELECT * FROM lessons WHERE id = ?")
      .get(result.lastInsertRowid);
    res.status(201).json(lesson);
  });

  app.get("/students/:id/lessons", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    res.json(
      db
        .prepare("SELECT * FROM lessons WHERE student_id = ? ORDER BY date DESC, id DESC")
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
    const updates: Record<string, string | null> = {};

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
        return res.status(400).json({ error: "date must be a real date, YYYY-MM-DD" });
      }
      updates.date = body.date;
    }
    if ("attendance" in body) {
      if (body.attendance !== null && !ATTENDANCE.includes(body.attendance)) {
        return res.status(400).json({ error: `attendance must be one of: ${ATTENDANCE.join(", ")}` });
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

  registerGoalRoutes(app, db);

  return app;
}
