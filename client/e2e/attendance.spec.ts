import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi, goToWeek } from "./helpers";
import { createStudent, createLesson } from "./api";
import { addDays, mondayOfThisWeek } from "./dates";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

const panelOf = (page: Page) => page.getByRole("region", { name: "Lesson details" });

test("marks a student's attendance from the calendar, and clears it", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Attendance Student");
  await createLesson(page, [id], { date: monday, start_time: "10:00" });
  await page.goto("/");

  const block = page.getByRole("button", { name: `Attendance Student, ${monday} 10:00` });
  await block.click();
  const attended = panelOf(page)
    .getByRole("group", { name: "Attendance for Attendance Student" })
    .getByRole("button", { name: "Attended" });

  await attended.click();
  await expect(attended).toHaveAttribute("aria-pressed", "true");
  await expect(block).toContainText("attended");

  await page.reload();
  await expect(block).toContainText("attended");

  await block.click();
  await attended.click();
  await expect(attended).toHaveAttribute("aria-pressed", "false");
  await expect(block).not.toContainText("attended");
});

test("tracks attendance separately for each student in a group", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const a = await createStudent(page, "Group Student A");
  const b = await createStudent(page, "Group Student B");
  await createLesson(page, [a, b], { date: monday, start_time: "11:00" });
  await page.goto("/");

  const block = page.getByRole("button", {
    name: `Group Student A & Group Student B, ${monday} 11:00`,
  });
  await block.click();
  const panel = panelOf(page);

  await panel
    .getByRole("group", { name: "Attendance for Group Student A" })
    .getByRole("button", { name: "Attended" })
    .click();
  await panel
    .getByRole("group", { name: "Attendance for Group Student B" })
    .getByRole("button", { name: "Absent" })
    .click();

  await expect(block).toContainText("1 attended, 1 absent");
});

test("saves what happened and the homework", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Notes Student");
  await createLesson(page, [id], { date: monday, start_time: "10:00" });
  await page.goto("/");

  const block = page.getByRole("button", { name: `Notes Student, ${monday} 10:00` });
  await block.click();
  const panel = panelOf(page);
  await panel.getByLabel("What happened").fill("Practiced second conditional");
  await panel.getByLabel("Homework").fill("Write 5 sentences");
  await panel.getByRole("button", { name: "Save lesson details" }).click();
  await expect(panel.getByRole("status")).toHaveText("Saved");

  await page.reload();
  await block.click();
  await expect(panel.getByLabel("What happened")).toHaveValue(
    "Practiced second conditional"
  );
  await expect(panel.getByLabel("Homework")).toHaveValue("Write 5 sentences");
});

test("changes the time, and follows a lesson moved to another week", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const nextMonday = addDays(monday, 7);
  const id = await createStudent(page, "Time Student");
  await createLesson(page, [id], { date: monday, start_time: "10:00" });
  await page.goto("/");

  await page.getByRole("button", { name: `Time Student, ${monday} 10:00` }).click();
  const panel = panelOf(page);

  await panel.getByLabel("Start time").fill("11:30");
  await panel.getByRole("button", { name: "Save lesson details" }).click();
  await expect(
    page.getByRole("button", { name: `Time Student, ${monday} 11:30` })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: `Time Student, ${monday} 10:00` })
  ).toHaveCount(0);

  await panel.getByLabel("Date").fill(nextMonday);
  await panel.getByRole("button", { name: "Save lesson details" }).click();
  await expect(
    page.getByRole("button", { name: `Time Student, ${nextMonday} 11:30` })
  ).toBeVisible();
});

test("adds a student to an existing lesson from the panel", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const a = await createStudent(page, "Roster Student A");
  await createStudent(page, "Roster Student B");
  await createLesson(page, [a], { date: monday, start_time: "10:00" });
  await page.goto("/");

  await page.getByRole("button", { name: `Roster Student A, ${monday} 10:00` }).click();
  const panel = panelOf(page);
  await panel.getByRole("checkbox", { name: "Roster Student B (B2)" }).check();
  await panel.getByRole("button", { name: "Save lesson details" }).click();

  await expect(
    page.getByRole("button", {
      name: `Roster Student A & Roster Student B, ${monday} 10:00`,
    })
  ).toBeVisible();
  await expect(
    panel.getByRole("group", { name: "Attendance for Roster Student B" })
  ).toBeVisible();
});

test("does not allow a lesson with no students", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Only Student");
  await createLesson(page, [id], { date: monday, start_time: "10:00" });
  await page.goto("/");

  await page.getByRole("button", { name: `Only Student, ${monday} 10:00` }).click();
  const panel = panelOf(page);
  await panel.getByRole("checkbox", { name: "Only Student (B2)" }).uncheck();
  await panel.getByRole("button", { name: "Save lesson details" }).click();
  await expect(panel.getByRole("alert")).toContainText(
    "A lesson needs at least one student"
  );
});

test("deletes a one-off lesson", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Delete Student");
  await createLesson(page, [id], { date: monday, start_time: "10:00" });
  await page.goto("/");

  const block = page.getByRole("button", { name: `Delete Student, ${monday} 10:00` });
  await block.click();
  const panel = panelOf(page);
  await expect(
    panel.getByRole("button", { name: "Delete this and all following lessons" })
  ).toHaveCount(0);

  await panel.getByRole("button", { name: "Delete this lesson", exact: true }).click();
  await panel.getByRole("button", { name: "Yes, delete" }).click();

  await expect(panel).toHaveCount(0);
  await expect(block).toHaveCount(0);
});

test("deletes this and all following lessons in a series", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Series Delete Student");
  await createLesson(page, [id], { date: monday, start_time: "18:00", repeat_weeks: 2 });
  await page.goto("/");

  const lesson = (date: string) =>
    page.getByRole("button", { name: `Series Delete Student, ${date} 18:00` });

  await goToWeek(page, "Next week");
  await lesson(addDays(monday, 7)).click();
  const panel = panelOf(page);
  await panel.getByRole("button", { name: "Delete this and all following lessons" }).click();
  await panel.getByRole("button", { name: "Yes, delete" }).click();
  await expect(panel).toHaveCount(0);
  await expect(lesson(addDays(monday, 7))).toHaveCount(0);

  await goToWeek(page, "Next week");
  await expect(lesson(addDays(monday, 14))).toHaveCount(0);

  await goToWeek(page, "Previous week");
  await goToWeek(page, "Previous week");
  await expect(lesson(monday)).toBeVisible();
});
