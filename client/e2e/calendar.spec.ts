import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi } from "./helpers";
import { addDays, mondayOfThisWeek } from "./dates";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

async function createStudent(page: Page, name: string): Promise<number> {
  const res = await page.request.post("/api/students", {
    data: { name, level: "B2" },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).id;
}

async function createLesson(page: Page, studentId: number, data: object) {
  const res = await page.request.post(`/api/students/${studentId}/lessons`, {
    data,
  });
  expect(res.ok()).toBeTruthy();
}

// Click a week-navigation button and wait for that week's lessons to arrive.
async function goToWeek(
  page: Page,
  name: "Previous week" | "Next week" | "Today"
) {
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/api/lessons?") && r.ok()
  );
  await page.getByRole("button", { name }).click();
  await loaded;
}

test("shows lessons in the right day column, with attendance", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const wednesday = addDays(monday, 2);
  const id = await createStudent(page, "Calendar Student A");
  await createLesson(page, id, {
    date: monday,
    start_time: "10:00",
    duration_minutes: 60,
    planned_topic: "Conditionals",
    attendance: "attended",
  });
  await createLesson(page, id, { date: wednesday, start_time: "15:30" });

  await page.goto("/");

  const mondayLesson = page
    .locator(`[data-date="${monday}"]`)
    .getByRole("button", { name: `Calendar Student A, ${monday} 10:00` });
  await expect(mondayLesson).toBeVisible();
  await expect(mondayLesson).toContainText("attended");

  await expect(
    page
      .locator(`[data-date="${wednesday}"]`)
      .getByRole("button", { name: `Calendar Student A, ${wednesday} 15:30` })
  ).toBeVisible();
});

test("moves between weeks and back to today", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const nextMonday = addDays(monday, 7);
  const id = await createStudent(page, "Week Student");
  await createLesson(page, id, { date: monday, start_time: "09:00" });
  await createLesson(page, id, { date: nextMonday, start_time: "11:00" });

  await page.goto("/");
  const thisWeek = page.getByRole("button", { name: `Week Student, ${monday} 09:00` });
  const nextWeek = page.getByRole("button", { name: `Week Student, ${nextMonday} 11:00` });
  await expect(thisWeek).toBeVisible();
  await expect(nextWeek).toHaveCount(0);

  await goToWeek(page, "Next week");
  await expect(nextWeek).toBeVisible();
  await expect(thisWeek).toHaveCount(0);

  await goToWeek(page, "Previous week");
  await expect(thisWeek).toBeVisible();
  await expect(nextWeek).toHaveCount(0);

  await goToWeek(page, "Next week");
  await goToWeek(page, "Today");
  await expect(thisWeek).toBeVisible();
});

test("shows a repeating lesson once a week, and stops when the series ends", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Series Student");
  await createLesson(page, id, {
    date: monday,
    start_time: "18:00",
    repeat_weeks: 2,
  });

  await page.goto("/");
  const lessons = page.getByRole("button", { name: /^Series Student, / });
  await expect(lessons).toHaveCount(1);

  await goToWeek(page, "Next week");
  await expect(lessons).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: `Series Student, ${addDays(monday, 7)} 18:00` })
  ).toBeVisible();

  await goToWeek(page, "Next week");
  await expect(lessons).toHaveCount(1);

  await goToWeek(page, "Next week");
  await expect(lessons).toHaveCount(0);
});

test("clicking a lesson opens the student's profile", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Profile Student");
  await page.request.post(`/api/students/${id}/goals`, {
    data: { text: "Pass the IELTS exam" },
  });
  await createLesson(page, id, {
    date: monday,
    start_time: "12:00",
    planned_topic: "Conditionals",
  });

  await page.goto("/");
  await page
    .getByRole("button", { name: `Profile Student, ${monday} 12:00` })
    .click();

  await expect(page.getByRole("heading", { name: "Profile Student" })).toBeVisible();
  await expect(page.getByText("Pass the IELTS exam")).toBeVisible();
});
