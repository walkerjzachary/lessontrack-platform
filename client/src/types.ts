export type Attendance = "attended" | "absent" | "late" | "cancelled";

export const ATTENDANCE_OPTIONS: Array<{ value: Attendance; label: string }> = [
  { value: "attended", label: "Attended" },
  { value: "absent", label: "Absent" },
  { value: "late", label: "Late" },
  { value: "cancelled", label: "Cancelled" },
];

export type Participant = {
  id: number;
  name: string;
  attendance: Attendance | null;
};

export type Lesson = {
  id: number;
  date: string;
  start_time: string;
  duration_minutes: number;
  series_id: number | null;
  planned_topic: string | null;
  summary: string | null;
  homework: string | null;
  students: Participant[];
};

export type Student = {
  id: number;
  name: string;
  level: string | null;
  notes: string | null;
};

export type AttendanceKind = Attendance | "mixed" | "none";

// A short text and colour class for a lesson block on the calendar.
export function summarizeAttendance(students: Participant[]): {
  text: string;
  kind: AttendanceKind;
} {
  const counts: Record<Attendance, number> = {
    attended: 0,
    absent: 0,
    late: 0,
    cancelled: 0,
  };
  let marked = 0;
  for (const s of students) {
    if (s.attendance) {
      counts[s.attendance] += 1;
      marked += 1;
    }
  }
  if (marked === 0) return { text: "", kind: "none" };
  const used = ATTENDANCE_OPTIONS.filter((o) => counts[o.value] > 0);
  const text =
    students.length === 1
      ? used[0].value
      : used.map((o) => `${counts[o.value]} ${o.value}`).join(", ");
  const kind: AttendanceKind =
    used.length === 1 && marked === students.length ? used[0].value : "mixed";
  return { text, kind };
}

export const lessonNames = (students: Participant[]) =>
  students.map((s) => s.name).join(" & ");
