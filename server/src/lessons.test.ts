import { loggedInAgent } from "./test-helpers";
import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";

describe("lessons API", () => {
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;
  let studentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    agent = await loggedInAgent(app);
    const res = await agent
      .post("/students")
      .send({ name: "Test Student 1", level: "B2" });
    studentId = res.body.id;
  });

  it("creates a lesson for a student", async () => {
    const res = await agent
      .post(`/students/${studentId}/lessons`)
      .send({ date: "2026-12-10", planned_topic: "Conditionals" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      student_id: studentId,
      date: "2026-12-10",
      planned_topic: "Conditionals",
      attendance: null,
    });
  });

  it("returns 404 when the student does not exist", async () => {
    const res = await agent
      .post("/students/9999/lessons")
      .send({ date: "2026-12-10" });
    expect(res.status).toBe(404);
  });

  it("rejects an impossible date", async () => {
    const res = await agent
      .post(`/students/${studentId}/lessons`)
      .send({ date: "2026-02-31" });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid attendance value", async () => {
    const res = await agent
      .post(`/students/${studentId}/lessons`)
      .send({ date: "2026-12-10", attendance: "maybe" });
    expect(res.status).toBe(400);
  });

  it("records attendance, summary and homework after class", async () => {
    const created = await agent
      .post(`/students/${studentId}/lessons`)
      .send({ date: "2026-12-10", planned_topic: "Conditionals" });
    const res = await agent
      .patch(`/lessons/${created.body.id}`)
      .send({
        attendance: "attended",
        summary: "Practiced second conditional",
        homework: "Write 5 sentences",
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      attendance: "attended",
      summary: "Practiced second conditional",
      homework: "Write 5 sentences",
    });
  });

  it("rejects an update with nothing to change", async () => {
    const created = await agent
      .post(`/students/${studentId}/lessons`)
      .send({ date: "2026-12-10" });
    const res = await agent.patch(`/lessons/${created.body.id}`).send({});
    expect(res.status).toBe(400);
  });

  it("lists a student's lessons, newest first", async () => {
    await agent.post(`/students/${studentId}/lessons`).send({ date: "2026-12-01" });
    await agent.post(`/students/${studentId}/lessons`).send({ date: "2026-12-15" });
    const res = await agent.get(`/students/${studentId}/lessons`);
    expect(res.status).toBe(200);
    expect(res.body.map((l: { date: string }) => l.date)).toEqual([
      "2026-12-15",
      "2026-12-01",
    ]);
  });
});
