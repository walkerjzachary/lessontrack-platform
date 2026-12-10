import { describe, it, expect } from "vitest";
import { createApp } from "./app";
import { createDb } from "./db";
import { loggedInAgent } from "./test-helpers";

type Agent = Awaited<ReturnType<typeof loggedInAgent>>;
type Participant = { id: number; name: string; attendance: string | null };
type Lesson = {
  id: number;
  date: string;
  start_time: string;
  duration_minutes: number;
  series_id: number | null;
  planned_topic: string | null;
  summary: string | null;
  homework: string | null;
  students: Participant[];
  attendance?: string | null;
};

const makeStudent = async (agent: Agent, name: string) =>
  (await agent.post("/students").send({ name })).body.id as number;

const createLesson = (agent: Agent, body: object) =>
  agent.post("/lessons").send(body);

const lessonsBetween = async (agent: Agent, from: string, to: string) =>
  (await agent.get("/lessons").query({ from, to })).body as Lesson[];

const names = (l: Lesson) => l.students.map((s) => s.name);

async function setup() {
  const app = createApp(createDb(":memory:"));
  const agent = await loggedInAgent(app);
  const anna = await makeStudent(agent, "Anna Test");
  const ben = await makeStudent(agent, "Ben Test");
  const cara = await makeStudent(agent, "Cara Test");
  return { app, agent, anna, ben, cara };
}

describe("creating lessons", () => {
  it("creates a one-off lesson for one student", async () => {
    const { agent, anna } = await setup();
    const res = await createLesson(agent, {
      student_ids: [anna],
      date: "2026-12-14",
      start_time: "16:30",
      duration_minutes: 45,
      planned_topic: "Conditionals",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      date: "2026-12-14",
      start_time: "16:30",
      duration_minutes: 45,
      planned_topic: "Conditionals",
      series_id: null,
      lessons_created: 1,
      students: [{ id: anna, name: "Anna Test", attendance: null }],
    });
    expect(res.body).not.toHaveProperty("user_id");
  });

  it("creates a group lesson with several students, sorted by name", async () => {
    const { agent, anna, ben, cara } = await setup();
    const res = await createLesson(agent, {
      student_ids: [cara, anna, ben],
      date: "2026-12-14",
    });
    expect(res.status).toBe(201);
    expect(names(res.body)).toEqual(["Anna Test", "Ben Test", "Cara Test"]);
    expect(
      res.body.students.every((s: Participant) => s.attendance === null)
    ).toBe(true);
  });

  it("defaults to 09:00 and 60 minutes", async () => {
    const { agent, anna } = await setup();
    const res = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ start_time: "09:00", duration_minutes: 60 });
  });

  it("rejects a missing or invalid student list", async () => {
    const { agent, anna } = await setup();
    const bad: unknown[] = [
      undefined,
      null,
      [],
      "1",
      1,
      [1.5],
      [0],
      [-1],
      ["1"],
      [anna, anna],
      Array.from({ length: 21 }, (_, i) => i + 1),
    ];
    for (const student_ids of bad) {
      const res = await createLesson(agent, { student_ids, date: "2026-12-14" });
      expect(res.status, JSON.stringify(student_ids)).toBe(400);
    }
  });

  it("returns 404 for a student that does not exist and creates nothing", async () => {
    const { agent, anna } = await setup();
    expect(
      (await createLesson(agent, { student_ids: [9999], date: "2026-12-14" })).status
    ).toBe(404);
    expect(
      (await createLesson(agent, { student_ids: [anna, 9999], date: "2026-12-14" }))
        .status
    ).toBe(404);
    expect(await lessonsBetween(agent, "2026-12-14", "2026-12-20")).toEqual([]);
  });

  it("rejects an impossible date", async () => {
    const { agent, anna } = await setup();
    const res = await createLesson(agent, { student_ids: [anna], date: "2026-02-31" });
    expect(res.status).toBe(400);
  });

  it("rejects an invalid start time", async () => {
    const { agent, anna } = await setup();
    for (const start_time of ["25:00", "9:30", "12:60", "noon", 930, null]) {
      const res = await createLesson(agent, {
        student_ids: [anna],
        date: "2026-12-14",
        start_time,
      });
      expect(res.status, `start_time ${JSON.stringify(start_time)}`).toBe(400);
    }
  });

  it("rejects an invalid duration", async () => {
    const { agent, anna } = await setup();
    for (const duration_minutes of [5, 500, 60.5, "60", null]) {
      const res = await createLesson(agent, {
        student_ids: [anna],
        date: "2026-12-14",
        duration_minutes,
      });
      expect(res.status, `duration ${JSON.stringify(duration_minutes)}`).toBe(400);
    }
  });

  it("rejects an invalid repeat count", async () => {
    const { agent, anna } = await setup();
    for (const repeat_weeks of [-1, 53, 1.5, "2", null]) {
      const res = await createLesson(agent, {
        student_ids: [anna],
        date: "2026-12-14",
        repeat_weeks,
      });
      expect(res.status, `repeat_weeks ${JSON.stringify(repeat_weeks)}`).toBe(400);
    }
  });

  it("rejects a planned topic that is not text", async () => {
    const { agent, anna } = await setup();
    const res = await createLesson(agent, {
      student_ids: [anna],
      date: "2026-12-14",
      planned_topic: 5,
    });
    expect(res.status).toBe(400);
  });

  it("creates a weekly series with the same students in every lesson", async () => {
    const { agent, anna, ben } = await setup();
    const res = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-14",
      start_time: "16:00",
      repeat_weeks: 3,
    });
    expect(res.status).toBe(201);
    expect(res.body.lessons_created).toBe(4);

    const lessons = await lessonsBetween(agent, "2026-12-14", "2027-01-10");
    expect(lessons.map((l) => l.date)).toEqual([
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
      "2027-01-04",
    ]);
    for (const lesson of lessons) {
      expect(names(lesson)).toEqual(["Anna Test", "Ben Test"]);
    }
    const seriesIds = new Set(lessons.map((l) => l.series_id));
    expect(seriesIds.size).toBe(1);
    expect(seriesIds.has(res.body.id)).toBe(true);
  });

  it("handles a leap day when repeating", async () => {
    const { agent, anna } = await setup();
    await createLesson(agent, {
      student_ids: [anna],
      date: "2028-02-22",
      repeat_weeks: 2,
    });
    const lessons = await lessonsBetween(agent, "2028-02-22", "2028-03-10");
    expect(lessons.map((l) => l.date)).toEqual([
      "2028-02-22",
      "2028-02-29",
      "2028-03-07",
    ]);
  });

  it("keeps the same wall-clock time across the daylight-saving change", async () => {
    const { agent, anna } = await setup();
    await createLesson(agent, {
      student_ids: [anna],
      date: "2027-03-22",
      start_time: "10:00",
      repeat_weeks: 2,
    });
    const lessons = await lessonsBetween(agent, "2027-03-22", "2027-04-05");
    expect(lessons.map((l) => `${l.date} ${l.start_time}`)).toEqual([
      "2027-03-22 10:00",
      "2027-03-29 10:00",
      "2027-04-05 10:00",
    ]);
  });
});

describe("reading lessons", () => {
  it("returns lessons in a date range, inclusive, ordered, with their students", async () => {
    const { agent, anna, ben, cara } = await setup();
    await createLesson(agent, { student_ids: [anna], date: "2026-12-13", start_time: "10:00" });
    await createLesson(agent, { student_ids: [anna], date: "2026-12-14", start_time: "10:00" });
    await createLesson(agent, { student_ids: [ben, cara], date: "2026-12-14", start_time: "09:00" });
    await createLesson(agent, { student_ids: [anna], date: "2026-12-20", start_time: "18:00" });
    await createLesson(agent, { student_ids: [anna], date: "2026-12-21", start_time: "10:00" });

    const lessons = await lessonsBetween(agent, "2026-12-14", "2026-12-20");
    expect(
      lessons.map((l) => `${l.date} ${l.start_time} ${names(l).join(", ")}`)
    ).toEqual([
      "2026-12-14 09:00 Ben Test, Cara Test",
      "2026-12-14 10:00 Anna Test",
      "2026-12-20 18:00 Anna Test",
    ]);
  });

  it("returns an empty list when there are no lessons", async () => {
    const { agent } = await setup();
    expect(await lessonsBetween(agent, "2026-12-14", "2026-12-20")).toEqual([]);
  });

  it("rejects missing, invalid, reversed and oversized ranges", async () => {
    const { agent } = await setup();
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

  it("returns one lesson with its students, or 404", async () => {
    const { agent, anna, ben } = await setup();
    const created = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-14",
    });
    const res = await agent.get(`/lessons/${created.body.id}`);
    expect(res.status).toBe(200);
    expect(names(res.body)).toEqual(["Anna Test", "Ben Test"]);
    expect((await agent.get("/lessons/9999")).status).toBe(404);
  });

  it("returns a student's history with their own attendance", async () => {
    const { agent, anna, ben } = await setup();
    await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const group = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-21",
    });
    await createLesson(agent, { student_ids: [ben], date: "2026-12-28" });
    await agent
      .patch(`/lessons/${group.body.id}/students/${anna}`)
      .send({ attendance: "attended" });

    const annaHistory = (await agent.get(`/students/${anna}/lessons`)).body as Lesson[];
    expect(annaHistory.map((l) => l.date)).toEqual(["2026-12-21", "2026-12-14"]);
    expect(annaHistory[0].attendance).toBe("attended");
    expect(annaHistory[0].students).toHaveLength(2);
    expect(annaHistory[1].attendance).toBeNull();

    const benHistory = (await agent.get(`/students/${ben}/lessons`)).body as Lesson[];
    expect(benHistory.map((l) => l.date)).toEqual(["2026-12-28", "2026-12-21"]);
    expect(benHistory[1].attendance).toBeNull();

    expect((await agent.get("/students/9999/lessons")).status).toBe(404);
  });
});

describe("editing lessons", () => {
  it("records what happened and the homework", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const res = await agent.patch(`/lessons/${created.body.id}`).send({
      planned_topic: "Past simple",
      summary: "Practiced regular and irregular verbs",
      homework: "Write 5 sentences",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      planned_topic: "Past simple",
      summary: "Practiced regular and irregular verbs",
      homework: "Write 5 sentences",
    });
  });

  it("changes the date, start time and duration", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const res = await agent.patch(`/lessons/${created.body.id}`).send({
      date: "2026-12-15",
      start_time: "11:15",
      duration_minutes: 90,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      date: "2026-12-15",
      start_time: "11:15",
      duration_minutes: 90,
    });
  });

  it("rejects invalid values", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const bad = [
      { date: "2026-02-31" },
      { start_time: "24:00" },
      { duration_minutes: 10 },
      { summary: 5 },
      { attendance: "attended" },
    ];
    for (const body of bad) {
      const res = await agent.patch(`/lessons/${created.body.id}`).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("rejects an update with nothing to change", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const res = await agent.patch(`/lessons/${created.body.id}`).send({});
    expect(res.status).toBe(400);
  });

  it("changes who is in the lesson and keeps attendance for those who stay", async () => {
    const { agent, anna, ben, cara } = await setup();
    const created = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-14",
    });
    const id = created.body.id;
    await agent.patch(`/lessons/${id}/students/${anna}`).send({ attendance: "attended" });

    const res = await agent.patch(`/lessons/${id}`).send({ student_ids: [anna, cara] });
    expect(res.status).toBe(200);
    expect(res.body.students).toEqual([
      { id: anna, name: "Anna Test", attendance: "attended" },
      { id: cara, name: "Cara Test", attendance: null },
    ]);
    expect((await agent.get(`/students/${ben}/lessons`)).body).toEqual([]);
  });

  it("rejects an empty student list", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const res = await agent.patch(`/lessons/${created.body.id}`).send({ student_ids: [] });
    expect(res.status).toBe(400);
  });
});

describe("attendance", () => {
  it("is tracked separately for each student in a group lesson", async () => {
    const { agent, anna, ben } = await setup();
    const created = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-14",
    });
    const id = created.body.id;
    expect(
      (await agent.patch(`/lessons/${id}/students/${anna}`).send({ attendance: "attended" }))
        .status
    ).toBe(200);
    const res = await agent
      .patch(`/lessons/${id}/students/${ben}`)
      .send({ attendance: "absent" });
    const expected = [
      { id: anna, name: "Anna Test", attendance: "attended" },
      { id: ben, name: "Ben Test", attendance: "absent" },
    ];
    expect(res.body.students).toEqual(expected);
    expect((await agent.get(`/lessons/${id}`)).body.students).toEqual(expected);
  });

  it("can be cleared with null", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const id = created.body.id;
    await agent.patch(`/lessons/${id}/students/${anna}`).send({ attendance: "late" });
    const res = await agent
      .patch(`/lessons/${id}/students/${anna}`)
      .send({ attendance: null });
    expect(res.status).toBe(200);
    expect(res.body.students[0].attendance).toBeNull();
  });

  it("rejects an invalid or missing value and changes nothing", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const id = created.body.id;
    expect(
      (await agent.patch(`/lessons/${id}/students/${anna}`).send({ attendance: "maybe" }))
        .status
    ).toBe(400);
    expect((await agent.patch(`/lessons/${id}/students/${anna}`).send({})).status).toBe(400);
    expect((await agent.get(`/lessons/${id}`)).body.students[0].attendance).toBeNull();
  });

  it("returns 404 for a student who is not in the lesson, or a lesson that does not exist", async () => {
    const { agent, anna, cara } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const notInLesson = await agent
      .patch(`/lessons/${created.body.id}/students/${cara}`)
      .send({ attendance: "attended" });
    expect(notInLesson.status).toBe(404);
    const noLesson = await agent
      .patch(`/lessons/9999/students/${anna}`)
      .send({ attendance: "attended" });
    expect(noLesson.status).toBe(404);
  });
});

describe("deleting lessons", () => {
  const dates = async (agent: Agent) =>
    (await lessonsBetween(agent, "2026-12-01", "2027-01-31")).map((l) => l.date);

  // Oldest first: 2026-12-14, 2026-12-21, 2026-12-28, 2027-01-04
  async function makeSeries(agent: Agent, studentId: number) {
    await createLesson(agent, {
      student_ids: [studentId],
      date: "2026-12-14",
      start_time: "16:00",
      repeat_weeks: 3,
    });
    return lessonsBetween(agent, "2026-12-01", "2027-01-31");
  }

  it("deletes one lesson and leaves the rest of the series", async () => {
    const { agent, anna } = await setup();
    const series = await makeSeries(agent, anna);
    const res = await agent.delete(`/lessons/${series[1].id}`);
    expect(res.status).toBe(204);
    expect(await dates(agent)).toEqual(["2026-12-14", "2026-12-28", "2027-01-04"]);
  });

  it("deletes this and all following lessons, keeping earlier ones", async () => {
    const { agent, anna } = await setup();
    const series = await makeSeries(agent, anna);
    const res = await agent
      .delete(`/lessons/${series[1].id}`)
      .query({ scope: "following" });
    expect(res.status).toBe(204);
    expect(await dates(agent)).toEqual(["2026-12-14"]);
  });

  it("deletes only that lesson when 'following' is used on a one-off", async () => {
    const { agent, anna } = await setup();
    const first = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    await createLesson(agent, { student_ids: [anna], date: "2026-12-21" });
    const res = await agent
      .delete(`/lessons/${first.body.id}`)
      .query({ scope: "following" });
    expect(res.status).toBe(204);
    expect(await dates(agent)).toEqual(["2026-12-21"]);
  });

  it("rejects an unknown scope and deletes nothing", async () => {
    const { agent, anna } = await setup();
    const created = await createLesson(agent, { student_ids: [anna], date: "2026-12-14" });
    const res = await agent
      .delete(`/lessons/${created.body.id}`)
      .query({ scope: "everything" });
    expect(res.status).toBe(400);
    expect(await dates(agent)).toEqual(["2026-12-14"]);
  });

  it("returns 404 for a lesson that does not exist", async () => {
    const { agent } = await setup();
    expect((await agent.delete("/lessons/9999")).status).toBe(404);
  });

  it("removes the lesson from every student's history", async () => {
    const { agent, anna, ben } = await setup();
    const created = await createLesson(agent, {
      student_ids: [anna, ben],
      date: "2026-12-14",
    });
    await agent.delete(`/lessons/${created.body.id}`);
    expect((await agent.get(`/students/${anna}/lessons`)).body).toEqual([]);
    expect((await agent.get(`/students/${ben}/lessons`)).body).toEqual([]);
  });
});
