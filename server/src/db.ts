import Database from "better-sqlite3";

export function createDb(filename = "lessontrack.db") {
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      level TEXT,
      notes TEXT
    );
    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      planned_topic TEXT,
      summary TEXT,
      homework TEXT,
      attendance TEXT CHECK (attendance IN ('attended', 'absent', 'late', 'cancelled'))
    );
  `);
  return db;
}
