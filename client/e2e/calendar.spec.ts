import { test, expect } from "@playwright/test";
import { signUpViaApi, goToWeek } from "./helpers";
import { createStudent, createLesson, markAttendance } from "./api";
import { addDays, mondayOfThisWeek } from "./dates";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

test("shows lessons in the right day column, with attendance and group names", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  const wednesday = addDays(monday, 2);
  const a = await createStudent(page, "Calendar Student A");
  const b = await createStudent(page, "Calendar Student B");
  const solo = await createLesson(page, [a], {
    date: monday,
    start_time: "10:00",
    planned_topic: "Conditionals",
  });
  await markAttendance(page, solo.id, a, "attended");
  await createLesson(page, [a, b], { date: wednesday, start_time: "15:30" });

  await page.goto("/");

  const soloBlock = page
    .locator(`[data-date="${monday}"]`)
    .getByRole("button", { name: `Calendar Student A, ${monday} 10:00` });
  await expect(soloBlock).toBeVisible();
  await expect(soloBlock).toContainText("attended");
  await expect(soloBlock).toContainText("Conditionals");

  const groupBlock = page
    .locator(`[data-date="${wednesday}"]`)
    .getByRole("button", {
      name: `Calendar Student A & Calendar Student B, ${wednesday} 15:30`,
    });
  await expect(groupBlock).toBeVisible();
  await expect(groupBlock).toContainText("Calendar Student B");
});

test("summarises mixed attendance in a group lesson", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const a = await createStudent(page, "Mixed Student A");
  const b = await createStudent(page, "Mixed Student B");
  const lesson = await createLesson(page, [a, b], { date: monday, start_time: "12:00" });
  await markAttendance(page, lesson.id, a, "attended");
  await markAttendance(page, lesson.id, b, "absent");

  await page.goto("/");
  await expect(
    page.getByRole("button", { name: `Mixed Student A & Mixed Student B, ${monday} 12:00` })
  ).toContainText("1 attended, 1 absent");
});

test("moves between weeks and back to today", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const nextMonday = addDays(monday, 7);
  const id = await createStudent(page, "Week Student");
  await createLesson(page, [id], { date: monday, start_time: "09:00" });
  await createLesson(page, [id], { date: nextMonday, start_time: "11:00" });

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
  await createLesson(page, [id], { date: monday, start_time: "18:00", repeat_weeks: 2 });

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

test("clicking a lesson opens its details with attendance buttons", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Profile Student");
  await createLesson(page, [id], {
    date: monday,
    start_time: "12:00",
    planned_topic: "Conditionals",
  });

  await page.goto("/");
  await page.getByRole("button", { name: `Profile Student, ${monday} 12:00` }).click();

  const panel = page.getByRole("region", { name: "Lesson details" });
  await expect(panel.getByRole("heading", { name: "Profile Student" })).toBeVisible();
  await expect(
    panel.getByRole("group", { name: "Attendance for Profile Student" })
  ).toBeVisible();
  await expect(panel.getByLabel("Planned topic")).toHaveValue("Conditionals");
});
