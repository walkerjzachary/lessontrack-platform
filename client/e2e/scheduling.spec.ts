import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi, goToWeek } from "./helpers";
import { createStudent } from "./api";
import { addDays, mondayOfThisWeek } from "./dates";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

const addDialog = (page: Page) => page.getByRole("dialog", { name: "Add lesson" });

// The calendar starts at 07:00 and uses 1px per minute, so this clicks
// a little after the given hour in that day's column.
async function rightClickSlot(page: Page, date: string, hour: number) {
  await page.locator(`[data-date="${date}"]`).click({
    button: "right",
    position: { x: 10, y: (hour - 7) * 60 + 5 },
  });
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

  // With no students yet, the dialog opens with one blank new-student form.
  await dialog.getByLabel("New student 1 name").fill("Scheduled Student A");
  await dialog.getByLabel("New student 1 level").fill("B2");
  await dialog.getByLabel("New student 1 notes").fill("Prefers speaking practice");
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

test("adds a lesson for an existing student with a longer duration", async ({ page }) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Existing Student", "C1");
  await page.goto("/");
  await rightClickSlot(page, monday, 14);

  const dialog = addDialog(page);
  await dialog.getByRole("checkbox", { name: "Existing Student (C1)" }).check();
  await dialog.getByLabel("Duration (minutes)").selectOption("90");
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `Existing Student, ${monday} 14:00` })
  ).toContainText("14:00-15:30");
});

test("creates a group lesson from existing and new students", async ({ page }) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Group Student A");
  await createStudent(page, "Group Student B");
  await page.goto("/");
  await rightClickSlot(page, monday, 16);

  const dialog = addDialog(page);
  await dialog.getByRole("checkbox", { name: "Group Student A (B2)" }).check();
  await dialog.getByRole("checkbox", { name: "Group Student B (B2)" }).check();
  await dialog.getByRole("button", { name: "Add a new student" }).click();
  await dialog.getByLabel("New student 1 name").fill("Group Student C");
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: `Group Student A & Group Student B & Group Student C, ${monday} 16:00`,
    })
  ).toBeVisible();
});

test("adds a weekly repeating lesson with a fixed number of lessons", async ({ page }) => {
  const monday = mondayOfThisWeek();
  await createStudent(page, "Series Student");
  await page.goto("/");
  await rightClickSlot(page, monday, 18);

  const dialog = addDialog(page);
  await dialog.getByRole("checkbox", { name: "Series Student (B2)" }).check();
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
  await dialog.getByLabel("New student 1 name").fill("Retry Student");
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
  await expect(dialog.getByLabel("New student 1 name")).toBeVisible();
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect(dialog.getByRole("alert")).toContainText("name is required");
  await expect(dialog).toBeVisible();
  const students = await (await page.request.get("/api/students")).json();
  expect(students).toHaveLength(0);
});

test("asks for at least one student", async ({ page }) => {
  await createStudent(page, "Unchosen Student");
  await page.goto("/");
  await rightClickSlot(page, mondayOfThisWeek(), 11);

  const dialog = addDialog(page);
  await expect(
    dialog.getByRole("checkbox", { name: "Unchosen Student (B2)" })
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Add lesson" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Choose at least one student");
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
