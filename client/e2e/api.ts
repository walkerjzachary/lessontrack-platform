import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export async function createStudent(
  page: Page,
  name: string,
  level = "B2"
): Promise<number> {
  const res = await page.request.post("/api/students", { data: { name, level } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).id;
}

export async function createLesson(
  page: Page,
  studentIds: number[],
  data: object
): Promise<{ id: number }> {
  const res = await page.request.post("/api/lessons", {
    data: { student_ids: studentIds, ...data },
  });
  expect(res.ok()).toBeTruthy();
  return res.json();
}

export async function markAttendance(
  page: Page,
  lessonId: number,
  studentId: number,
  attendance: string | null
) {
  const res = await page.request.patch(
    `/api/lessons/${lessonId}/students/${studentId}`,
    { data: { attendance } }
  );
  expect(res.ok()).toBeTruthy();
}
