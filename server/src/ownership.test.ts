import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { loggedInAgent } from "./test-helpers";

type Agent = Awaited<ReturnType<typeof loggedInAgent>>;

describe("route protection", () => {
  it("returns 401 on every protected route when not logged in", async () => {
    const app = createApp(createDb(":memory:"));
    const routes: Array<["get" | "post" | "patch" | "delete", string]> = [
      ["get", "/students"],
      ["post", "/students"],
      ["get", "/students/1/lessons"],
      ["get", "/students/1/goals"],
      ["post", "/students/1/goals"],
      ["patch", "/goals/1"],
      ["get", "/lessons"],
      ["post", "/lessons"],
      ["get", "/lessons/1"],
      ["patch", "/lessons/1"],
      ["patch", "/lessons/1/students/1"],
      ["delete", "/lessons/1"],
    ];
    for (const [method, path] of routes) {
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401);
    }
  });
});

describe("data ownership", () => {
  let app: ReturnType<typeof createApp>;
  let alice: Agent;
  let bob: Agent;
  let aliceStudent: number;
  let aliceLesson: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    alice = await loggedInAgent(app, "alice@example.com");
    bob = await loggedInAgent(app, "bob@example.com");
    aliceStudent = (await alice.post("/students").send({ name: "Alice's Student" })).body.id;
    aliceLesson = (
      await alice.post("/lessons").send({
        student_ids: [aliceStudent],
        date: "2026-12-10",
        planned_topic: "Original",
      })
    ).body.id;
  });

  it("does not list another teacher's students", async () => {
    const res = await bob.get("/students");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("returns 404 when reading another teacher's student data", async () => {
    expect((await bob.get(`/students/${aliceStudent}/lessons`)).status).toBe(404);
    expect((await bob.get(`/students/${aliceStudent}/goals`)).status).toBe(404);
  });

  it("returns 404 when scheduling with another teacher's student", async () => {
    const bobStudent = (await bob.post("/students").send({ name: "Bob's Student" })).body.id;
    const alone = await bob
      .post("/lessons")
      .send({ student_ids: [aliceStudent], date: "2026-12-10" });
    const mixed = await bob
      .post("/lessons")
      .send({ student_ids: [bobStudent, aliceStudent], date: "2026-12-10" });
    expect(alone.status).toBe(404);
    expect(mixed.status).toBe(404);
    const mine = await bob.get("/lessons").query({ from: "2026-12-01", to: "2026-12-31" });
    expect(mine.body).toEqual([]);
  });

  it("returns 404 and changes nothing when touching another teacher's lesson", async () => {
    expect((await bob.get(`/lessons/${aliceLesson}`)).status).toBe(404);
    expect(
      (await bob.patch(`/lessons/${aliceLesson}`).send({ planned_topic: "Hacked" })).status
    ).toBe(404);
    expect(
      (
        await bob
          .patch(`/lessons/${aliceLesson}/students/${aliceStudent}`)
          .send({ attendance: "absent" })
      ).status
    ).toBe(404);
    expect((await bob.delete(`/lessons/${aliceLesson}`)).status).toBe(404);

    const lesson = await alice.get(`/lessons/${aliceLesson}`);
    expect(lesson.status).toBe(200);
    expect(lesson.body.planned_topic).toBe("Original");
    expect(lesson.body.students[0].attendance).toBeNull();
  });

  it("does not show another teacher's lessons in the calendar range", async () => {
    const query = { from: "2026-12-01", to: "2026-12-31" };
    expect((await alice.get("/lessons").query(query)).body).toHaveLength(1);
    expect((await bob.get("/lessons").query(query)).body).toEqual([]);
  });

  it("does not let a teacher add another teacher's student to their own lesson", async () => {
    const bobStudent = (await bob.post("/students").send({ name: "Bob's Student" })).body.id;
    const bobLesson = (
      await bob.post("/lessons").send({ student_ids: [bobStudent], date: "2026-12-10" })
    ).body.id;
    const res = await bob
      .patch(`/lessons/${bobLesson}`)
      .send({ student_ids: [bobStudent, aliceStudent] });
    expect(res.status).toBe(404);
    expect((await bob.get(`/lessons/${bobLesson}`)).body.students).toHaveLength(1);
  });

  it("returns 404 and changes nothing when touching another teacher's goals", async () => {
    const add = await bob
      .post(`/students/${aliceStudent}/goals`)
      .send({ text: "Sneaky goal" });
    expect(add.status).toBe(404);

    const goal = await alice
      .post(`/students/${aliceStudent}/goals`)
      .send({ text: "Original goal" });
    const edit = await bob.patch(`/goals/${goal.body.id}`).send({ status: "dropped" });
    expect(edit.status).toBe(404);

    const list = await alice.get(`/students/${aliceStudent}/goals`);
    expect(list.body[0].status).toBe("active");
  });
});
