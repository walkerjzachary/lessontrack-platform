import request from "supertest";
import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { loggedInAgent } from "./test-helpers";

type Agent = Awaited<ReturnType<typeof loggedInAgent>>;

const createLesson = (agent: Agent, studentId: number, body: object) =>
  agent.post(`/students/${studentId}/lessons`).send(body);

describe("lesson times and repeating series", () => {
  let app: ReturnType<typeof createApp>;
  let agent: Agent;
  let studentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    agent = await loggedInAgent(app);
    const res = await agent.post("/students").send({ name: "Test Student 1" });
    studentId = res.body.id;
  });

  const listLessons = async () =>
    (await agent.get(`/students/${studentId}/lessons`)).body as Array<{
      id: number;
      date: string;
      start_time: string;
      duration_minutes: number;
      series_id: number | null;
    }>;

  it("stores a start time and duration", async () => {
    const res = await createLesson(agent, studentId, {
      date: "2026-12-14",
      start_time: "16:30",
      duration_minutes: 45,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      date: "2026-12-14",
      start_time: "16:30",
      duration_minutes: 45,
      lessons_created: 1,
    });
  });

  it("defaults to 09:00 and 60 minutes", async () => {
    const res = await createLesson(agent, studentId, { date: "2026-12-14" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ start_time: "09:00", duration_minutes: 60 });
  });

  it("rejects an invalid start time", async () => {
    for (const start_time of ["25:00", "9:30", "12:60", "noon", 930, null]) {
      const res = await createLesson(agent, studentId, {
        date: "2026-12-14",
        start_time,
      });
      expect(res.status, `start_time ${JSON.stringify(start_time)}`).toBe(400);
    }
  });

  it("rejects an invalid duration", async () => {
    for (const duration_minutes of [5, 500, 60.5, "60", null]) {
      const res = await createLesson(agent, studentId, {
        date: "2026-12-14",
        duration_minutes,
      });
      expect(res.status, `duration ${JSON.stringify(duration_minutes)}`).toBe(400);
    }
  });

  it("rejects an invalid repeat count", async () => {
    for (const repeat_weeks of [-1, 53, 1.5, "2", null]) {
      const res = await createLesson(agent, studentId, {
        date: "2026-12-14",
        repeat_weeks,
      });
      expect(res.status, `repeat_weeks ${JSON.stringify(repeat_weeks)}`).toBe(400);
    }
  });

  it("rejects attendance on a repeating series", async () => {
    const res = await createLesson(agent, studentId, {
      date: "2026-12-14",
      repeat_weeks: 2,
      attendance: "attended",
    });
    expect(res.status).toBe(400);
  });

  it("gives one-off lessons no series id", async () => {
    await createLesson(agent, studentId, { date: "2026-12-14" });
    const lessons = await listLessons();
    expect(lessons).toHaveLength(1);
    expect(lessons[0].series_id).toBeNull();
  });

  it("creates a weekly series across a year boundary", async () => {
    const res = await createLesson(agent, studentId, {
      date: "2026-12-14",
      start_time: "16:00",
      repeat_weeks: 3,
    });
    expect(res.status).toBe(201);
    expect(res.body.lessons_created).toBe(4);

    const lessons = await listLessons();
    expect(lessons.map((l) => l.date)).toEqual([
      "2027-01-04",
      "2026-12-28",
      "2026-12-21",
      "2026-12-14",
    ]);
    const seriesIds = new Set(lessons.map((l) => l.series_id));
    expect(seriesIds.size).toBe(1);
    expect(seriesIds.has(res.body.id)).toBe(true);
  });

  it("handles a leap day when repeating", async () => {
    await createLesson(agent, studentId, {
      date: "2028-02-22",
      repeat_weeks: 2,
    });
    const lessons = await listLessons();
    expect(lessons.map((l) => l.date)).toEqual([
      "2028-03-07",
      "2028-02-29",
      "2028-02-22",
    ]);
  });

  it("keeps the same wall-clock time across the daylight-saving change", async () => {
    await createLesson(agent, studentId, {
      date: "2027-03-22",
      start_time: "10:00",
      repeat_weeks: 2,
    });
    const lessons = await listLessons();
    expect(lessons.map((l) => `${l.date} ${l.start_time}`)).toEqual([
      "2027-04-05 10:00",
      "2027-03-29 10:00",
      "2027-03-22 10:00",
    ]);
  });

  it("changes the time and duration of one lesson", async () => {
    const created = await createLesson(agent, studentId, { date: "2026-12-14" });
    const res = await agent
      .patch(`/lessons/${created.body.id}`)
      .send({ start_time: "11:15", duration_minutes: 90 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ start_time: "11:15", duration_minutes: 90 });
  });

  it("rejects an invalid time when editing", async () => {
    const created = await createLesson(agent, studentId, { date: "2026-12-14" });
    const res = await agent
      .patch(`/lessons/${created.body.id}`)
      .send({ start_time: "24:00" });
    expect(res.status).toBe(400);
  });
});

describe("lessons in a date range (calendar)", () => {
  let app: ReturnType<typeof createApp>;
  let agent: Agent;
  let studentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    agent = await loggedInAgent(app);
    const res = await agent.post("/students").send({ name: "Test Student 1" });
    studentId = res.body.id;
  });

  it("returns lessons across students, inclusive, ordered by date and time", async () => {
    const other = await agent.post("/students").send({ name: "Test Student 2" });
    await createLesson(agent, studentId, { date: "2026-12-13", start_time: "10:00" });
    await createLesson(agent, studentId, { date: "2026-12-14", start_time: "10:00" });
    await createLesson(agent, other.body.id, { date: "2026-12-14", start_time: "09:00" });
    await createLesson(agent, studentId, { date: "2026-12-20", start_time: "18:00" });
    await createLesson(agent, studentId, { date: "2026-12-21", start_time: "10:00" });

    const res = await agent
      .get("/lessons")
      .query({ from: "2026-12-14", to: "2026-12-20" });
    expect(res.status).toBe(200);
    expect(
      res.body.map(
        (l: { date: string; start_time: string; student_name: string }) =>
          `${l.date} ${l.start_time} ${l.student_name}`
      )
    ).toEqual([
      "2026-12-14 09:00 Test Student 2",
      "2026-12-14 10:00 Test Student 1",
      "2026-12-20 18:00 Test Student 1",
    ]);
  });

  it("returns an empty list when there are no lessons", async () => {
    const res = await agent
      .get("/lessons")
      .query({ from: "2026-12-14", to: "2026-12-20" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("rejects missing, invalid, reversed and oversized ranges", async () => {
    const bad = [
      {},
      { from: "2026-12-14" },
      { from: "2026-12-14", to: "not-a-date" },
      { from: "2026-12-20", to: "2026-12-14" },
      { from: "2026-01-01", to: "2026-12-31" },
    ];
    for (const query of bad) {
      const res = await agent.get("/lessons").query(query);
      expect(res.status, JSON.stringify(query)).toBe(400);
    }
  });

  it("only returns the logged-in teacher's lessons", async () => {
    await createLesson(agent, studentId, { date: "2026-12-14" });
    const bob = await loggedInAgent(app, "bob@example.com");
    const res = await bob
      .get("/lessons")
      .query({ from: "2026-12-14", to: "2026-12-20" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("requires login", async () => {
    const res = await request(app)
      .get("/lessons")
      .query({ from: "2026-12-14", to: "2026-12-20" });
    expect(res.status).toBe(401);
  });
});

describe("deleting lessons", () => {
  let app: ReturnType<typeof createApp>;
  let agent: Agent;
  let studentId: number;

  beforeEach(async () => {
    app = createApp(createDb(":memory:"));
    agent = await loggedInAgent(app);
    const res = await agent.post("/students").send({ name: "Test Student 1" });
    studentId = res.body.id;
  });

  // Newest first: 2027-01-04, 2026-12-28, 2026-12-21, 2026-12-14
  async function makeSeries() {
    await createLesson(agent, studentId, {
      date: "2026-12-14",
      start_time: "16:00",
      repeat_weeks: 3,
    });
    return (await agent.get(`/students/${studentId}/lessons`)).body as Array<{
      id: number;
      date: string;
    }>;
  }

  const dates = async () =>
    (await agent.get(`/students/${studentId}/lessons`)).body.map(
      (l: { date: string }) => l.date
    );

  it("deletes one lesson and leaves the rest of the series", async () => {
    const series = await makeSeries();
    const res = await agent.delete(`/lessons/${series[1].id}`);
    expect(res.status).toBe(204);
    expect(await dates()).toEqual(["2027-01-04", "2026-12-21", "2026-12-14"]);
  });

  it("deletes this and all following lessons, keeping earlier ones", async () => {
    const series = await makeSeries();
    const res = await agent
      .delete(`/lessons/${series[2].id}`)
      .query({ scope: "following" });
    expect(res.status).toBe(204);
    expect(await dates()).toEqual(["2026-12-14"]);
  });

  it("deletes only that lesson when 'following' is used on a one-off", async () => {
    const first = await createLesson(agent, studentId, { date: "2026-12-14" });
    await createLesson(agent, studentId, { date: "2026-12-21" });
    const res = await agent
      .delete(`/lessons/${first.body.id}`)
      .query({ scope: "following" });
    expect(res.status).toBe(204);
    expect(await dates()).toEqual(["2026-12-21"]);
  });

  it("rejects an unknown scope and deletes nothing", async () => {
    const created = await createLesson(agent, studentId, { date: "2026-12-14" });
    const res = await agent
      .delete(`/lessons/${created.body.id}`)
      .query({ scope: "everything" });
    expect(res.status).toBe(400);
    expect(await dates()).toEqual(["2026-12-14"]);
  });

  it("returns 404 and changes nothing for another teacher's lesson", async () => {
    const created = await createLesson(agent, studentId, { date: "2026-12-14" });
    const bob = await loggedInAgent(app, "bob@example.com");
    const res = await bob.delete(`/lessons/${created.body.id}`);
    expect(res.status).toBe(404);
    expect(await dates()).toEqual(["2026-12-14"]);
  });

  it("returns 404 for a lesson that does not exist", async () => {
    const res = await agent.delete("/lessons/9999");
    expect(res.status).toBe(404);
  });
});
