import express from "express";
import type Database from "better-sqlite3";
import { registerAuthRoutes, requireAuth } from "./auth";
import { registerGoalRoutes } from "./goals";
import { registerLessonRoutes } from "./lessons";
import { isBadText } from "./validation";

export function createApp(db: Database.Database) {
  const app = express();
  app.use(express.json());

  registerAuthRoutes(app, db);
  app.use(["/students", "/lessons", "/goals"], requireAuth(db));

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

  registerLessonRoutes(app, db);
  registerGoalRoutes(app, db);

  return app;
}
