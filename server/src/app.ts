import express from "express";
import type Database from "better-sqlite3";

const notTextOrEmpty = (v: unknown) =>
  v !== undefined && v !== null && typeof v !== "string";

export function createApp(db: Database.Database) {
  const app = express();
  app.use(express.json());

  app.post("/students", (req, res) => {
    const { name, level, notes } = req.body ?? {};
    if (typeof name !== "string" || name.trim() === "") {
      return res.status(400).json({ error: "name is required" });
    }
    if (notTextOrEmpty(level) || notTextOrEmpty(notes)) {
      return res.status(400).json({ error: "level and notes must be text" });
    }
    const result = db
      .prepare("INSERT INTO students (name, level, notes) VALUES (?, ?, ?)")
      .run(name.trim(), level ?? null, notes ?? null);
    const student = db
      .prepare("SELECT * FROM students WHERE id = ?")
      .get(result.lastInsertRowid);
    res.status(201).json(student);
  });

  app.get("/students", (_req, res) => {
    res.json(db.prepare("SELECT * FROM students ORDER BY name").all());
  });

  return app;
}
