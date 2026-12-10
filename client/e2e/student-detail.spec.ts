import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { signUpViaApi } from "./helpers";
import { createStudent, createLesson, markAttendance } from "./api";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

async function openStudent(page: Page, name: string, level = "B2") {
  await page.goto("/");
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByRole("button", { name: `${name} (${level})` }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test("adds a goal and marks it achieved", async ({ page }) => {
  await createStudent(page, "Goal Student", "B1");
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

test("shows each student's own goals only", async ({ page }) => {
  await createStudent(page, "Isolation A", "A2");
  await createStudent(page, "Isolation B", "C1");

  await openStudent(page, "Isolation A", "A2");
  await page.getByPlaceholder("New goal").fill("Goal for A");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByText("Goal for A")).toBeVisible();

  await page.getByRole("button", { name: "Isolation B (C1)" }).click();
  await expect(page.getByRole("heading", { name: "Isolation B" })).toBeVisible();
  await expect(page.getByText("No goals yet.")).toBeVisible();
  await expect(page.getByText("Goal for A")).toHaveCount(0);
});

test("shows an error when a goal has no text", async ({ page }) => {
  await createStudent(page, "Error Student B");
  await openStudent(page, "Error Student B");

  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.getByRole("alert")).toContainText("text is required");
});

test("shows lesson history with attendance counts and notes", async ({ page }) => {
  const id = await createStudent(page, "History Student");
  const first = await createLesson(page, [id], {
    date: "2026-11-02",
    start_time: "10:00",
    planned_topic: "Past simple",
  });
  await markAttendance(page, first.id, id, "attended");
  await page.request.patch(`/api/lessons/${first.id}`, {
    data: { summary: "Practiced irregular verbs", homework: "Write 5 sentences" },
  });
  await createLesson(page, [id], { date: "2026-11-09", start_time: "10:00" });

  await openStudent(page, "History Student");
  await expect(page.getByText("Attended: 1")).toBeVisible();
  await expect(page.getByText("Not marked: 1")).toBeVisible();

  const card = page.getByRole("listitem").filter({ hasText: "2026-11-02" });
  await expect(card).toContainText("Attendance: attended");
  await expect(card).toContainText("What happened: Practiced irregular verbs");
  await expect(card).toContainText("Homework: Write 5 sentences");
});
