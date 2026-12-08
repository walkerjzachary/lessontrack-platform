import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";

describe("goals API", () => {
  let app: ReturnType<typeof createApp>;
  let studentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    const res = await request(app)
      .post("/students")
      .send({ name: "Test Student 1", level: "B2" });
    studentId = res.body.id;
  });

  it("creates a goal that defaults to active", async () => {
    const res = await request(app)
      .post(`/students/${studentId}/goals`)
      .send({ text: "Pass the IELTS exam", target_date: "2027-03-01" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      student_id: studentId,
      text: "Pass the IELTS exam",
      target_date: "2027-03-01",
      status: "active",
    });
  });

  it("returns 404 when the student does not exist", async () => {
    const res = await request(app).post("/students/9999/goals").send({ text: "Anything" });
    expect(res.status).toBe(404);
  });

  it("rejects a goal with no text", async () => {
    const res = await request(app).post(`/students/${studentId}/goals`).send({ text: "  " });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid status", async () => {
    const res = await request(app)
      .post(`/students/${studentId}/goals`)
      .send({ text: "Speak more fluently", status: "done" });
    expect(res.status).toBe(400);
  });

  it("marks a goal as achieved", async () => {
    const created = await request(app)
      .post(`/students/${studentId}/goals`)
      .send({ text: "Give a presentation" });
    const res = await request(app)
      .patch(`/goals/${created.body.id}`)
      .send({ status: "achieved" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("achieved");
  });

  it("rejects an update with a bad date", async () => {
    const created = await request(app)
      .post(`/students/${studentId}/goals`)
      .send({ text: "Give a presentation" });
    const res = await request(app)
      .patch(`/goals/${created.body.id}`)
      .send({ target_date: "2027-13-45" });
    expect(res.status).toBe(400);
  });

  it("lists only the goals of the requested student", async () => {
    const other = await request(app).post("/students").send({ name: "Test Student 2" });
    await request(app).post(`/students/${studentId}/goals`).send({ text: "Goal for student 1" });
    await request(app).post(`/students/${other.body.id}/goals`).send({ text: "Goal for student 2" });
    const res = await request(app).get(`/students/${studentId}/goals`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].text).toBe("Goal for student 1");
  });
});
