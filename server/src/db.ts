import Database from "better-sqlite3";

export function createDb(filename = "lessontrack.db") {
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      level TEXT,
      notes TEXT
    );
    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '09:00',
      duration_minutes INTEGER NOT NULL DEFAULT 60
        CHECK (duration_minutes BETWEEN 15 AND 480),
      series_id INTEGER,
      planned_topic TEXT,
      summary TEXT,
      homework TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_lessons_date ON lessons(date);
    CREATE INDEX IF NOT EXISTS idx_lessons_series ON lessons(series_id);
    CREATE TABLE IF NOT EXISTS lesson_students (
      lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      attendance TEXT CHECK (attendance IN ('attended', 'absent', 'late', 'cancelled')),
      PRIMARY KEY (lesson_id, student_id)
    );
    CREATE INDEX IF NOT EXISTS idx_lesson_students_student ON lesson_students(student_id);
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      target_date TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'achieved', 'dropped'))
    );
  `);
  return db;
}
