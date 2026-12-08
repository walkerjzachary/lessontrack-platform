import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

async function addStudent(page: Page, name: string, level: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByPlaceholder("Student name").fill(name);
  await page.getByPlaceholder("Level (e.g. B2)").fill(level);
  await page.getByRole("button", { name: "Add student" }).click();
  await expect(
    page.getByRole("button", { name: `${name} (${level})` })
  ).toBeVisible();
}

async function openStudent(page: Page, name: string, level: string) {
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByRole("button", { name: `${name} (${level})` }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("adds a goal and marks it achieved", async ({ page }) => {
  await addStudent(page, "Goal Student", "B1");
  await openStudent(page, "Goal Student", "B1");

  await page.getByPlaceholder("New goal").fill("Pass the IELTS exam");
  await page.getByLabel("Goal target date").fill("2027-03-01");
  await page.getByRole("button", { name: "Add goal" }).click();

  await expect(
    page.getByRole("listitem").filter({ hasText: "Pass the IELTS exam" })
  ).toContainText("(by 2027-03-01)");

  const status = page.getByLabel("Status for goal Pass the IELTS exam");
  await status.selectOption("achieved");
  await expect(status).toHaveValue("achieved");
});

test("records attendance, summary and homework, and keeps them after reload", async ({
  page,
}) => {
  await addStudent(page, "Lesson Student", "B2");
  await openStudent(page, "Lesson Student", "B2");

  await page.getByLabel("Lesson date").fill("2026-12-10");
  await page.getByPlaceholder("Planned topic").fill("Conditionals");
  await page.getByRole("button", { name: "Add lesson" }).click();

  await page.getByLabel("Attendance for 2026-12-10").selectOption("attended");
  await page
    .getByLabel("Summary for 2026-12-10")
    .fill("Practiced second conditional");
  await page.getByLabel("Homework for 2026-12-10").fill("Write 5 sentences");
  await page.getByRole("button", { name: "Save lesson" }).click();

  await page.reload();
  await openStudent(page, "Lesson Student", "B2");

  await expect(page.getByLabel("Attendance for 2026-12-10")).toHaveValue(
    "attended"
  );
  await expect(page.getByLabel("Summary for 2026-12-10")).toHaveValue(
    "Practiced second conditional"
  );
  await expect(page.getByLabel("Homework for 2026-12-10")).toHaveValue(
    "Write 5 sentences"
  );
});

test("shows each student's own goals only", async ({ page }) => {
  await addStudent(page, "Isolation A", "A2");
  await addStudent(page, "Isolation B", "C1");

  await openStudent(page, "Isolation A", "A2");
  await page.getByPlaceholder("New goal").fill("Goal for A");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByText("Goal for A")).toBeVisible();

  await openStudent(page, "Isolation B", "C1");
  await expect(page.getByText("No goals yet.")).toBeVisible();
  await expect(page.getByText("Goal for A")).toHaveCount(0);
});

test("shows an error when a lesson has no date", async ({ page }) => {
  await addStudent(page, "Error Student A", "B2");
  await openStudent(page, "Error Student A", "B2");

  await page.getByRole("button", { name: "Add lesson" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "date must be a real date"
  );
});

test("shows an error when a goal has no text", async ({ page }) => {
  await addStudent(page, "Error Student B", "B2");
  await openStudent(page, "Error Student B", "B2");

  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByRole("alert")).toContainText("text is required");
});
