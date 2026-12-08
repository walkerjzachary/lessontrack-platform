import { test, expect } from "@playwright/test";
import { signUpViaApi } from "./helpers";

test.beforeEach(async ({ page }) => {
  await signUpViaApi(page);
});

test("adds a student and shows them in the list", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByPlaceholder("Student name").fill("E2E Student A");
  await page.getByPlaceholder("Level (e.g. B2)").fill("B2");
  await page.getByRole("button", { name: "Add student" }).click();

  await expect(
    page.getByRole("listitem").filter({ hasText: "E2E Student A (B2)" })
  ).toBeVisible();
});

test("shows an error when the name is blank", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByRole("button", { name: "Add student" }).click();

  await expect(page.getByRole("alert")).toContainText("name is required");
});
