import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import { ATTENDANCE_OPTIONS } from "./types";
import type { Attendance, Lesson, Student } from "./types";

type GoalStatus = "active" | "achieved" | "dropped";

type Goal = {
  id: number;
  text: string;
  target_date: string | null;
  status: GoalStatus;
};

// A lesson from this student's point of view: "attendance" is theirs.
type HistoryLesson = Lesson & { attendance: Attendance | null };

export default function StudentDetail({ studentId }: { studentId: number }) {
  const [student, setStudent] = useState<Student | null>(null);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [history, setHistory] = useState<HistoryLesson[]>([]);
  const [error, setError] = useState("");
  const [goalText, setGoalText] = useState("");
  const [goalDate, setGoalDate] = useState("");

  const load = useCallback(async () => {
    try {
      const [students, g, h] = await Promise.all([
        api<Student[]>("/students"),
        api<Goal[]>(`/students/${studentId}/goals`),
        api<HistoryLesson[]>(`/students/${studentId}/lessons`),
      ]);
      setStudent(students.find((s) => s.id === studentId) ?? null);
      setGoals(g);
      setHistory(h);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [studentId]);

  useEffect(() => {
    load();
  }, [load]);

  async function addGoal(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/students/${studentId}/goals`, {
        method: "POST",
        body: JSON.stringify({
          text: goalText,
          target_date: goalDate || undefined,
        }),
      });
      setGoalText("");
      setGoalDate("");
      setError("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function setGoalStatus(goalId: number, status: string) {
    try {
      await api(`/goals/${goalId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setError("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const unmarked = history.filter((l) => l.attendance === null).length;

  return (
    <section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {student && (
        <div>
          {student.level && <p>Level: {student.level}</p>}
          {student.notes && <p>Notes: {student.notes}</p>}
        </div>
      )}

      <h3>Attendance</h3>
      <p className="att-counts">
        {ATTENDANCE_OPTIONS.map((o) => (
          <span key={o.value}>
            {o.label}: {history.filter((l) => l.attendance === o.value).length}
          </span>
        ))}
        <span>Not marked: {unmarked}</span>
      </p>

      <h3>Goals</h3>
      <form onSubmit={addGoal}>
        <input
          placeholder="New goal"
          value={goalText}
          onChange={(e) => setGoalText(e.target.value)}
        />
        <input
          type="date"
          aria-label="Goal target date"
          value={goalDate}
          onChange={(e) => setGoalDate(e.target.value)}
        />
        <button type="submit">Add goal</button>
      </form>
      {goals.length === 0 ? (
        <p>No goals yet.</p>
      ) : (
        <ul className="plain">
          {goals.map((g) => (
            <li key={g.id} className="card">
              {g.text}
              {g.target_date ? ` (by ${g.target_date})` : ""}
              <select
                aria-label={`Status for goal ${g.text}`}
                value={g.status}
                onChange={(e) => setGoalStatus(g.id, e.target.value)}
              >
                <option value="active">Active</option>
                <option value="achieved">Achieved</option>
                <option value="dropped">Dropped</option>
              </select>
            </li>
          ))}
        </ul>
      )}

      <h3>Lesson history</h3>
      {history.length === 0 ? (
        <p>No lessons yet.</p>
      ) : (
        <ul className="plain">
          {history.map((l) => {
            const others = l.students.filter((s) => s.id !== studentId);
            return (
              <li key={l.id} className="card">
                <strong>
                  {l.date} {l.start_time}
                </strong>
                {l.planned_topic ? ` - ${l.planned_topic}` : ""}
                <div>Attendance: {l.attendance ?? "not marked"}</div>
                {others.length > 0 && (
                  <div>With: {others.map((s) => s.name).join(", ")}</div>
                )}
                {l.summary && <div>What happened: {l.summary}</div>}
                {l.homework && <div>Homework: {l.homework}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
