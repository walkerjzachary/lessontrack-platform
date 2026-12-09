import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi, goToWeek } from "./helpers";
import { addDays, mondayOfThisWeek } from "./dates";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

const addDialog = (page: Page) => page.getByRole("dialog", { name: "Add lesson" });
const optionsDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Lesson options" });

// The calendar starts at 07:00 and uses 1px per minute, so this clicks
// a little after the given hour in that day's column.
async function rightClickSlot(page: Page, date: string, hour: number) {
  await page.locator(`[data-date="${date}"]`).click({
    button: "right",
    position: { x: 10, y: (hour - 7) * 60 + 5 },
  });
}

async function createStudent(page: Page, name: string, level = "B2") {
  const res = await page.request.post("/api/students", { data: { name, level } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).id as number;
}

test("right-clicking an empty slot adds a one-off lesson for a new student", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  await page.goto("/");
  await rightClickSlot(page, monday, 10);

  const dialog = addDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Date")).toHaveValue(monday);
  await expect(dialog.getByLabel("Start time")).toHaveValue("10:00");

  await dialog.getByRole("radio", { name: "New student" }).check();
  await dialog.getByLabel("Student name").fill("Scheduled Student A");
  await dialog.getByLabel("Level").fill("B2");
  await dialog.getByLabel("Notes").fill("Prefers speaking practice");
  await dialog.getByLabel("Planned topic").fill("Conditionals");
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(
    page
      .locator(`[data-date="${monday}"]`)
      .getByRole("button", { name: `Scheduled Student A, ${monday} 10:00` })
  ).toContainText("Conditionals");

  const students = await (await page.request.get("/api/students")).json();
  expect(students).toMatchObject([
    { name: "Scheduled Student A", level: "B2", notes: "Prefers speaking practice" },
  ]);
});

test("adds a lesson for an existing student with a longer duration", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Existing Student", "C1");
  await page.goto("/");
  await rightClickSlot(page, monday, 14);

  const dialog = addDialog(page);
  await dialog.getByLabel("Choose student").selectOption({ label: "Existing Student (C1)" });
  await dialog.getByLabel("Duration (minutes)").selectOption("90");
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Existing Student, ${monday} 14:00` })
  ).toContainText("14:00-15:30");
});

test("adds a weekly repeating lesson with a fixed number of lessons", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Series Student");
  await page.goto("/");
  await rightClickSlot(page, monday, 18);

  const dialog = addDialog(page);
  await dialog.getByLabel("Choose student").selectOption({ label: "Series Student (B2)" });
  await dialog.getByLabel("Repeat").selectOption("weekly");
  await dialog.getByLabel("Total lessons").fill("3");
  await expect(dialog.getByText(`Last lesson: ${addDays(monday, 14)}`)).toBeVisible();
  await dialog.getByRole("button", { name: "Add lesson" }).click();
  await expect(dialog).toHaveCount(0);

  const lesson = (date: string) =>
    page.getByRole("button", { name: `Series Student, ${date} 18:00` });
  await expect(lesson(monday)).toBeVisible();
  await goToWeek(page, "Next week");
  await expect(lesson(addDays(monday, 7))).toBeVisible();
  await goToWeek(page, "Next week");
  await expect(lesson(addDays(monday, 14))).toBeVisible();
  await goToWeek(page, "Next week");
  await expect(page.getByRole("button", { name: /^Series Student, / })).toHaveCount(0);
});

test("does not create a duplicate student when the lesson step fails and is retried", async ({
  page,
}) => {
  const monday = mondayOfThisWeek();
  await page.goto("/");
  await rightClickSlot(page, monday, 9);

  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: "New student" }).check();
  await dialog.getByLabel("Student name").fill("Retry Student");
  await dialog.getByLabel("Start time").fill("");
  await dialog.getByRole("button", { name: "Add lesson" }).click();
  await expect(dialog.getByRole("alert")).toContainText("start_time must be HH:MM");

  await dialog.getByLabel("Start time").fill("09:00");
  await dialog.getByRole("button", { name: "Add lesson" }).click();
  await expect(dialog).toHaveCount(0);

  const students = await (await page.request.get("/api/students")).json();
  expect(students).toHaveLength(1);
  expect(students[0].name).toBe("Retry Student");
});

test("shows an error and keeps the dialog open when a new student has no name", async ({
  page,
}) => {
  await page.goto("/");
  await rightClickSlot(page, mondayOfThisWeek(), 11);

  const dialog = addDialog(page);
  await dialog.getByRole("radio", { name: "New student" }).check();
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog.getByRole("alert")).toContainText("name is required");
  await expect(dialog).toBeVisible();
  const students = await (await page.request.get("/api/students")).json();
  expect(students).toHaveLength(0);
});

test("Escape closes the dialog without creating anything", async ({ page }) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Escape Student");
  await page.goto("/");
  await rightClickSlot(page, monday, 12);
  await expect(addDialog(page)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(addDialog(page)).toHaveCount(0);

  const lessons = await (
    await page.request.get(`/api/lessons?from=${monday}&to=${addDays(monday, 6)}`)
  ).json();
  expect(lessons).toEqual([]);
});

test("the Add lesson button opens the same dialog", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add lesson" }).click();
  const dialog = addDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Date")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
});

test("deletes a one-off lesson from its right-click options", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Delete Student");
  await page.request.post(`/api/students/${id}/lessons`, {
    data: { date: monday, start_time: "10:00" },
  });
  await page.goto("/");

  const lesson = page.getByRole("button", { name: `Delete Student, ${monday} 10:00` });
  await lesson.click({ button: "right" });

  const options = optionsDialog(page);
  await expect(options).toBeVisible();
  await expect(
    options.getByRole("button", { name: "Delete this and all following lessons" })
  ).toHaveCount(0);

  await options.getByRole("button", { name: "Delete this lesson", exact: true }).click();
  await options.getByRole("button", { name: "Yes, delete" }).click();

  await expect(options).toHaveCount(0);
  await expect(lesson).toHaveCount(0);
});

test("deletes this and all following lessons in a series", async ({ page }) => {
  const monday = mondayOfThisWeek();
  const id = await createStudent(page, "Series Delete Student");
  await page.request.post(`/api/students/${id}/lessons`, {
    data: { date: monday, start_time: "18:00", repeat_weeks: 2 },
  });
  await page.goto("/");

  const lesson = (date: string) =>
    page.getByRole("button", { name: `Series Delete Student, ${date} 18:00` });

  await goToWeek(page, "Next week");
  await lesson(addDays(monday, 7)).click({ button: "right" });

  const options = optionsDialog(page);
  await options
    .getByRole("button", { name: "Delete this and all following lessons" })
    .click();
  await options.getByRole("button", { name: "Yes, delete" }).click();
  await expect(options).toHaveCount(0);
  await expect(lesson(addDays(monday, 7))).toHaveCount(0);

  await goToWeek(page, "Next week");
  await expect(lesson(addDays(monday, 14))).toHaveCount(0);

  await goToWeek(page, "Previous week");
  await goToWeek(page, "Previous week");
  await expect(lesson(monday)).toBeVisible();
});
