import type { Express } from "express";
import type Database from "better-sqlite3";

const STATUSES = ["active", "achieved", "dropped"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function registerGoalRoutes(app: Express, db: Database.Database) {
  const studentOwned = (studentId: number, userId: number) =>
    db
      .prepare("SELECT 1 FROM students WHERE id = ? AND user_id = ?")
      .get(studentId, userId) !== undefined;

  app.post("/students/:id/goals", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    const { text, target_date, status } = req.body ?? {};
    if (typeof text !== "string" || text.trim() === "") {
      return res.status(400).json({ error: "text is required" });
    }
    if (target_date != null && !isValidDate(target_date)) {
      return res.status(400).json({ error: "target_date must be a real date, YYYY-MM-DD" });
    }
    if (status != null && !STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(", ")}` });
    }
    const result = db
      .prepare("INSERT INTO goals (student_id, text, target_date, status) VALUES (?, ?, ?, ?)")
      .run(studentId, text.trim(), target_date ?? null, status ?? "active");
    res
      .status(201)
      .json(db.prepare("SELECT * FROM goals WHERE id = ?").get(result.lastInsertRowid));
  });

  app.get("/students/:id/goals", (req, res) => {
    const userId = res.locals.user.id as number;
    const studentId = Number(req.params.id);
    if (!studentOwned(studentId, userId)) {
      return res.status(404).json({ error: "student not found" });
    }
    res.json(
      db.prepare("SELECT * FROM goals WHERE student_id = ? ORDER BY id").all(studentId)
    );
  });

  app.patch("/goals/:id", (req, res) => {
    const userId = res.locals.user.id as number;
    const goalId = Number(req.params.id);
    const goal = db
      .prepare(
        `SELECT g.id FROM goals g
         JOIN students s ON s.id = g.student_id
         WHERE g.id = ? AND s.user_id = ?`
      )
      .get(goalId, userId);
    if (!goal) {
      return res.status(404).json({ error: "goal not found" });
    }
    const body = req.body ?? {};
    const updates: Record<string, string | null> = {};

    if ("text" in body) {
      if (typeof body.text !== "string" || body.text.trim() === "") {
        return res.status(400).json({ error: "text must be non-empty text" });
      }
      updates.text = body.text.trim();
    }
    if ("target_date" in body) {
      if (body.target_date !== null && !isValidDate(body.target_date)) {
        return res.status(400).json({ error: "target_date must be a real date, YYYY-MM-DD" });
      }
      updates.target_date = body.target_date;
    }
    if ("status" in body) {
      if (!STATUSES.includes(body.status)) {
        return res.status(400).json({ error: `status must be one of: ${STATUSES.join(", ")}` });
      }
      updates.status = body.status;
    }

    const keys = Object.keys(updates);
    if (keys.length === 0) {
      return res.status(400).json({ error: "nothing to update" });
    }
    db.prepare(
      `UPDATE goals SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`
    ).run(...Object.values(updates), goalId);

    res.json(db.prepare("SELECT * FROM goals WHERE id = ?").get(goalId));
  });
}
