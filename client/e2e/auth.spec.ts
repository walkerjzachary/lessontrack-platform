import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { PASSWORD, uniqueEmail } from "./helpers";

async function registerViaUi(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account instead" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
}

async function logOut(page: Page) {
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(
    page.getByRole("button", { name: "Log in", exact: true })
  ).toBeVisible();
}

async function logInViaUi(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

test("shows the login form to a visitor who is not logged in", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Log in", exact: true })
  ).toBeVisible();
  await expect(page.getByPlaceholder("Student name")).toHaveCount(0);
});

test("registers, stays logged in after reload, and logs out", async ({
  page,
}) => {
  const email = uniqueEmail();
  await registerViaUi(page, email);
  await expect(page.getByText(email)).toBeVisible();

  await page.reload();
  await expect(page.getByText(email)).toBeVisible();

  await logOut(page);
});

test("logs back in with the same credentials", async ({ page }) => {
  const email = uniqueEmail();
  await registerViaUi(page, email);
  await logOut(page);

  await logInViaUi(page, email, PASSWORD);
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
});

test("shows an error for a wrong password", async ({ page }) => {
  const email = uniqueEmail();
  await registerViaUi(page, email);
  await logOut(page);

  await logInViaUi(page, email, "wrong-password-123");
  await expect(page.getByRole("alert")).toContainText(
    "invalid email or password"
  );
});

test("shows an error when the password is too short", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account instead" }).click();
  await page.getByLabel("Email").fill(uniqueEmail());
  await page.getByLabel("Password").fill("short");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "password must be between 8 and 128 characters"
  );
});

test("a second teacher cannot see the first teacher's students", async ({
  page,
}) => {
  await registerViaUi(page, uniqueEmail());
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await page.getByPlaceholder("Student name").fill("Private Student X");
  await page.getByRole("button", { name: "Add student" }).click();
  await expect(page.getByText("Private Student X")).toBeVisible();
  await logOut(page);

  await registerViaUi(page, uniqueEmail());
  await page.getByRole("button", { name: "Students", exact: true }).click();
  await expect(page.getByText("No students yet.")).toBeVisible();
  await expect(page.getByText("Private Student X")).toHaveCount(0);
});

test("the API refuses requests that have no session", async ({ request }) => {
  const res = await request.get("/api/students");
  expect(res.status()).toBe(401);
});
