import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import { addDays } from "./dates";

type StudentOption = { id: number; name: string; level: string | null };

type Props = {
  initialDate: string;
  initialTime: string;
  onClose: () => void;
  onCreated: (date: string) => void;
};

const DURATIONS = [30, 45, 60, 90, 120];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function lastLessonDate(date: string, total: number): string | null {
  if (!DATE_RE.test(date) || !Number.isInteger(total) || total < 2) return null;
  try {
    return addDays(date, 7 * (total - 1));
  } catch {
    return null;
  }
}

export default function ScheduleDialog({
  initialDate,
  initialTime,
  onClose,
  onCreated,
}: Props) {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [studentId, setStudentId] = useState("");
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [notes, setNotes] = useState("");
  const [createdStudentId, setCreatedStudentId] = useState<number | null>(null);
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(60);
  const [topic, setTopic] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [totalLessons, setTotalLessons] = useState(10);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<StudentOption[]>("/students")
      .then((list) => {
        if (cancelled) return;
        setStudents(list);
        if (list.length === 0) setMode("new");
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      let id: number;
      if (mode === "existing") {
        if (!studentId) throw new Error("Choose a student");
        id = Number(studentId);
      } else if (createdStudentId !== null) {
        id = createdStudentId;
      } else {
        const student = await api<{ id: number }>("/students", {
          method: "POST",
          body: JSON.stringify({
            name,
            level: level || undefined,
            notes: notes || undefined,
          }),
        });
        id = student.id;
        setCreatedStudentId(student.id);
      }

      if (repeat && (!Number.isInteger(totalLessons) || totalLessons < 2 || totalLessons > 53)) {
        throw new Error("Total lessons must be a whole number from 2 to 53");
      }

      await api(`/students/${id}/lessons`, {
        method: "POST",
        body: JSON.stringify({
          date,
          start_time: time,
          duration_minutes: duration,
          planned_topic: topic || undefined,
          repeat_weeks: repeat ? totalLessons - 1 : undefined,
        }),
      });
      onCreated(date);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const locked = createdStudentId !== null;
  const last = repeat ? lastLessonDate(date, totalLessons) : null;

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-title"
        className="dialog"
        ref={ref}
        tabIndex={-1}
      >
        <h2 id="schedule-title">Add lesson</h2>
        <form onSubmit={submit} className="stack">
          <fieldset>
            <legend>Student</legend>
            <label>
              <input
                type="radio"
                name="student-mode"
                checked={mode === "existing"}
                disabled={locked}
                onChange={() => setMode("existing")}
              />{" "}
              Existing student
            </label>
            <label>
              <input
                type="radio"
                name="student-mode"
                checked={mode === "new"}
                disabled={locked}
                onChange={() => setMode("new")}
              />{" "}
              New student
            </label>
          </fieldset>

          {mode === "existing" ? (
            <>
              <label htmlFor="sched-student">Choose student</label>
              <select
                id="sched-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
              >
                <option value="">Select a student</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.level ? ` (${s.level})` : ""}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <label htmlFor="sched-name">Student name</label>
              <input
                id="sched-name"
                value={name}
                disabled={locked}
                onChange={(e) => setName(e.target.value)}
              />
              <label htmlFor="sched-level">Level</label>
              <input
                id="sched-level"
                placeholder="e.g. B2"
                value={level}
                disabled={locked}
                onChange={(e) => setLevel(e.target.value)}
              />
              <label htmlFor="sched-notes">Notes</label>
              <textarea
                id="sched-notes"
                placeholder="Goals, interests, anything worth remembering"
                value={notes}
                disabled={locked}
                onChange={(e) => setNotes(e.target.value)}
              />
              {locked && (
                <p className="hint">
                  Student saved. Fix the problem below and try again.
                </p>
              )}
            </>
          )}

          <label htmlFor="sched-date">Date</label>
          <input
            id="sched-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <label htmlFor="sched-time">Start time</label>
          <input
            id="sched-time"
            type="time"
            step={900}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
          <label htmlFor="sched-duration">Duration (minutes)</label>
          <select
            id="sched-duration"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <label htmlFor="sched-topic">Planned topic</label>
          <input
            id="sched-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />

          <label htmlFor="sched-repeat">Repeat</label>
          <select
            id="sched-repeat"
            value={repeat ? "weekly" : "none"}
            onChange={(e) => setRepeat(e.target.value === "weekly")}
          >
            <option value="none">Does not repeat</option>
            <option value="weekly">Repeats weekly</option>
          </select>
          {repeat && (
            <>
              <label htmlFor="sched-total">Total lessons</label>
              <input
                id="sched-total"
                type="number"
                min={2}
                max={53}
                value={totalLessons}
                onChange={(e) => setTotalLessons(Number(e.target.value))}
              />
              {last && <p className="hint">Last lesson: {last}</p>}
            </>
          )}

          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}

          <div className="dialog-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              Add lesson
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
