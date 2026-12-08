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
  `);
  return db;
}
