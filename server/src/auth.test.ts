import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";

describe("auth API", () => {
  let db: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createDb(":memory:");
    app = createApp(db);
  });

  const creds = { email: "teacher@example.com", password: "correct-horse-battery" };

  it("registers a user and starts a session", async () => {
    const agent = request.agent(app);
    const res = await agent.post("/auth/register").send(creds);
    expect(res.status).toBe(201);
    expect(res.body.email).toBe("teacher@example.com");
    expect(res.body).not.toHaveProperty("password_hash");

    const me = await agent.get("/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("teacher@example.com");
  });

  it("never stores the password in plain text", async () => {
    await request(app).post("/auth/register").send(creds);
    const row = db.prepare("SELECT password_hash FROM users").get() as {
      password_hash: string;
    };
    expect(row.password_hash).not.toContain(creds.password);
    expect(row.password_hash).toContain(":");
  });

  it("rejects an invalid email", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "not-an-email", password: creds.password });
    expect(res.status).toBe(400);
  });

  it("rejects a short password", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: creds.email, password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects a duplicate email, ignoring letter case", async () => {
    await request(app).post("/auth/register").send(creds);
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "TEACHER@example.com", password: creds.password });
    expect(res.status).toBe(409);
  });

  it("logs in with the right password", async () => {
    await request(app).post("/auth/register").send(creds);
    const agent = request.agent(app);
    const res = await agent.post("/auth/login").send(creds);
    expect(res.status).toBe(200);
    expect((await agent.get("/auth/me")).status).toBe(200);
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    await request(app).post("/auth/register").send(creds);
    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ email: creds.email, password: "wrong-password-123" });
    const unknownEmail = await request(app)
      .post("/auth/login")
      .send({ email: "nobody@example.com", password: creds.password });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownEmail.body.error);
  });

  it("rejects /auth/me when not logged in", async () => {
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
  });

  it("ends the session on logout", async () => {
    const agent = request.agent(app);
    await agent.post("/auth/register").send(creds);
    const out = await agent.post("/auth/logout");
    expect(out.status).toBe(204);
    expect((await agent.get("/auth/me")).status).toBe(401);
  });

  it("rejects an expired session", async () => {
    const agent = request.agent(app);
    await agent.post("/auth/register").send(creds);
    db.prepare("UPDATE sessions SET expires_at = 0").run();
    expect((await agent.get("/auth/me")).status).toBe(401);
  });
});
