import type { Page } from "@playwright/test";

export const PASSWORD = "correct-horse-battery";

let counter = 0;
export function uniqueEmail(): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `teacher-${Date.now()}-${counter}-${rand}@example.com`;
}

// Creates an account through the API; the session cookie is stored in the
// page's browser context, so the next page.goto("/") is already logged in.
export async function signUpViaApi(page: Page): Promise<string> {
  const email = uniqueEmail();
  const res = await page.request.post("/api/auth/register", {
    data: { email, password: PASSWORD },
  });
  if (!res.ok()) throw new Error(`sign-up failed with status ${res.status()}`);
  return email;
}

// Click a week-navigation button and wait for that week's lessons to arrive.
export async function goToWeek(
  page: Page,
  name: "Previous week" | "Next week" | "Today"
) {
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/api/lessons?") && r.ok()
  );
  await page.getByRole("button", { name }).click();
  await loaded;
}
