import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { loggedInAgent } from "./test-helpers";

describe("route protection", () => {
  it("returns 401 on every protected route when not logged in", async () => {
    const app = createApp(createDb(":memory:"));
    const routes: Array<["get" | "post" | "patch", string]> = [
      ["get", "/students"],
      ["post", "/students"],
      ["get", "/students/1/lessons"],
      ["post", "/students/1/lessons"],
      ["patch", "/lessons/1"],
      ["get", "/students/1/goals"],
      ["post", "/students/1/goals"],
      ["patch", "/goals/1"],
    ];
    for (const [method, path] of routes) {
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401);
    }
  });
});

describe("data ownership", () => {
  let app: ReturnType<typeof createApp>;
  let alice: Awaited<ReturnType<typeof loggedInAgent>>;
  let bob: Awaited<ReturnType<typeof loggedInAgent>>;
  let aliceStudentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    alice = await loggedInAgent(app, "alice@example.com");
    bob = await loggedInAgent(app, "bob@example.com");
    const res = await alice.post("/students").send({ name: "Alice's Student" });
    aliceStudentId = res.body.id;
  });

  it("does not list another teacher's students", async () => {
    const res = await bob.get("/students");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("returns 404 when reading another teacher's student data", async () => {
    expect((await bob.get(`/students/${aliceStudentId}/lessons`)).status).toBe(404);
    expect((await bob.get(`/students/${aliceStudentId}/goals`)).status).toBe(404);
  });

  it("returns 404 when adding lessons or goals to another teacher's student", async () => {
    const lesson = await bob
      .post(`/students/${aliceStudentId}/lessons`)
      .send({ date: "2026-12-10" });
    const goal = await bob
      .post(`/students/${aliceStudentId}/goals`)
      .send({ text: "Sneaky goal" });
    expect(lesson.status).toBe(404);
    expect(goal.status).toBe(404);
  });

  it("returns 404 and changes nothing when editing another teacher's lesson", async () => {
    const created = await alice
      .post(`/students/${aliceStudentId}/lessons`)
      .send({ date: "2026-12-10", planned_topic: "Original" });
    const res = await bob
      .patch(`/lessons/${created.body.id}`)
      .send({ planned_topic: "Hacked" });
    expect(res.status).toBe(404);

    const list = await alice.get(`/students/${aliceStudentId}/lessons`);
    expect(list.body[0].planned_topic).toBe("Original");
  });

  it("returns 404 and changes nothing when editing another teacher's goal", async () => {
    const created = await alice
      .post(`/students/${aliceStudentId}/goals`)
      .send({ text: "Original goal" });
    const res = await bob
      .patch(`/goals/${created.body.id}`)
      .send({ status: "dropped" });
    expect(res.status).toBe(404);

    const list = await alice.get(`/students/${aliceStudentId}/goals`);
    expect(list.body[0].status).toBe("active");
  });
});
