import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type GoalStatus = "active" | "achieved" | "dropped";
type Attendance = "attended" | "absent" | "late" | "cancelled";

type Goal = {
  id: number;
  text: string;
  target_date: string | null;
  status: GoalStatus;
};

type Lesson = {
  id: number;
  date: string;
  planned_topic: string | null;
  summary: string | null;
  homework: string | null;
  attendance: Attendance | null;
};

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Request failed");
  return body as T;
}

function LessonCard({
  lesson,
  onSaved,
  onError,
}: {
  lesson: Lesson;
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const [attendance, setAttendance] = useState<string>(lesson.attendance ?? "");
  const [summary, setSummary] = useState(lesson.summary ?? "");
  const [homework, setHomework] = useState(lesson.homework ?? "");

  async function save() {
    try {
      await api(`/lessons/${lesson.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          attendance: attendance || null,
          summary,
          homework,
        }),
      });
      onSaved();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <li className="card">
      <strong>{lesson.date}</strong>
      {lesson.planned_topic ? ` - ${lesson.planned_topic}` : ""}
      <div className="stack">
        <select
          aria-label={`Attendance for ${lesson.date}`}
          value={attendance}
          onChange={(e) => setAttendance(e.target.value)}
        >
          <option value="">Attendance not marked</option>
          <option value="attended">Attended</option>
          <option value="absent">Absent</option>
          <option value="late">Late</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <textarea
          aria-label={`Summary for ${lesson.date}`}
          placeholder="What happened in the lesson"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
        <input
          aria-label={`Homework for ${lesson.date}`}
          placeholder="Homework"
          value={homework}
          onChange={(e) => setHomework(e.target.value)}
        />
        <button type="button" onClick={save}>
          Save lesson
        </button>
      </div>
    </li>
  );
}

export default function StudentDetail({ studentId }: { studentId: number }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [error, setError] = useState("");

  const [goalText, setGoalText] = useState("");
  const [goalDate, setGoalDate] = useState("");
  const [lessonDate, setLessonDate] = useState("");
  const [lessonTopic, setLessonTopic] = useState("");

  const load = useCallback(async () => {
    try {
      const [g, l] = await Promise.all([
        api<Goal[]>(`/students/${studentId}/goals`),
        api<Lesson[]>(`/students/${studentId}/lessons`),
      ]);
      setGoals(g);
      setLessons(l);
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

  async function addLesson(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/students/${studentId}/lessons`, {
        method: "POST",
        body: JSON.stringify({
          date: lessonDate,
          planned_topic: lessonTopic || undefined,
        }),
      });
      setLessonDate("");
      setLessonTopic("");
      setError("");
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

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

      <h3>Lessons</h3>
      <form onSubmit={addLesson}>
        <input
          type="date"
          aria-label="Lesson date"
          value={lessonDate}
          onChange={(e) => setLessonDate(e.target.value)}
        />
        <input
          placeholder="Planned topic"
          value={lessonTopic}
          onChange={(e) => setLessonTopic(e.target.value)}
        />
        <button type="submit">Add lesson</button>
      </form>
      {lessons.length === 0 ? (
        <p>No lessons yet.</p>
      ) : (
        <ul className="plain">
          {lessons.map((l) => (
            <LessonCard
              key={`${l.id}-${l.attendance}-${l.summary}-${l.homework}`}
              lesson={l}
              onSaved={load}
              onError={setError}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
