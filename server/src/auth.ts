import type { Express, Request, Response, NextFunction } from "express";
import type Database from "better-sqlite3";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";

const COOKIE = "lt_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

// Used when the email is unknown, so a failed login takes the same time
// whether or not the account exists.
const DUMMY_HASH = hashPassword("not-a-real-password");

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function cookieString(value: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

function startSession(db: Database.Database, res: Response, userId: number) {
  const token = randomBytes(32).toString("hex");
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"
  ).run(sha256(token), userId, Date.now() + SESSION_SECONDS * 1000);
  res.setHeader("Set-Cookie", cookieString(token, SESSION_SECONDS));
}

export function requireAuth(db: Database.Database) {
  return (req: Request, res: Response, next: NextFunction) => {
    const token = readCookie(req, COOKIE);
    if (token) {
      const user = db
        .prepare(
          `SELECT u.id, u.email FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.expires_at > ?`
        )
        .get(sha256(token), Date.now()) as { id: number; email: string } | undefined;
      if (user) {
        res.locals.user = user;
        return next();
      }
    }
    res.status(401).json({ error: "not logged in" });
  };
}

export function registerAuthRoutes(app: Express, db: Database.Database) {
  app.post("/auth/register", (req, res) => {
    const { email, password } = req.body ?? {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      !EMAIL_RE.test(email.trim())
    ) {
      return res.status(400).json({ error: "a valid email is required" });
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res
        .status(400)
        .json({ error: "password must be between 8 and 128 characters" });
    }
    const normalized = email.trim().toLowerCase();
    let userId: number;
    try {
      const result = db
        .prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)")
        .run(normalized, hashPassword(password));
      userId = Number(result.lastInsertRowid);
    } catch (e) {
      if ((e as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "that email is already registered" });
      }
      throw e;
    }
    startSession(db, res, userId);
    res.status(201).json({ id: userId, email: normalized });
  });

  app.post("/auth/login", (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string" || password.length > 128) {
      return res.status(400).json({ error: "email and password are required" });
    }
    const user = db
      .prepare("SELECT id, email, password_hash FROM users WHERE email = ?")
      .get(email.trim().toLowerCase()) as
      | { id: number; email: string; password_hash: string }
      | undefined;
    const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) {
      return res.status(401).json({ error: "invalid email or password" });
    }
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
    startSession(db, res, user.id);
    res.json({ id: user.id, email: user.email });
  });

  app.post("/auth/logout", (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token) {
      db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
    }
    res.setHeader("Set-Cookie", cookieString("", 0));
    res.status(204).end();
  });

  app.get("/auth/me", requireAuth(db), (_req, res) => {
    res.json(res.locals.user);
  });
}
