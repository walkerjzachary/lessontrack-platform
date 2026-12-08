import { loggedInAgent } from "./test-helpers";
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";

describe("students API", () => {
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    agent = await loggedInAgent(app);
  });

  it("creates a student", async () => {
    const res = await agent
      .post("/students")
      .send({ name: "Test Student 1", level: "B2" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Test Student 1", level: "B2" });
    expect(res.body.id).toBeDefined();
  });

  it("rejects a student with no name", async () => {
    const res = await agent.post("/students").send({ level: "B2" });
    expect(res.status).toBe(400);
  });

  it("lists students in name order", async () => {
    await agent.post("/students").send({ name: "Test Student B" });
    await agent.post("/students").send({ name: "Test Student A" });
    const res = await agent.get("/students");
    expect(res.status).toBe(200);
    expect(res.body.map((s: { name: string }) => s.name)).toEqual([
      "Test Student A",
      "Test Student B",
    ]);
  });
});
