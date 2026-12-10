import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import { addDays } from "./dates";
import type { Student } from "./types";

type Props = {
  initialDate: string;
  initialTime: string;
  onClose: () => void;
  onCreated: (date: string) => void;
};

type NewRow = {
  key: number;
  name: string;
  level: string;
  notes: string;
  createdId: number | null;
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
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [newRows, setNewRows] = useState<NewRow[]>([]);
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [duration, setDuration] = useState(60);
  const [topic, setTopic] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [totalLessons, setTotalLessons] = useState(10);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(1);
  const ref = useRef<HTMLDivElement>(null);

  function addRow() {
    setNewRows((rows) => [
      ...rows,
      { key: nextKey.current++, name: "", level: "", notes: "", createdId: null },
    ]);
  }

  function updateRow(key: number, patch: Partial<NewRow>) {
    setNewRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function removeRow(key: number) {
    setNewRows((rows) => rows.filter((r) => r.key !== key));
  }

  function toggle(id: number) {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
    );
  }

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<Student[]>("/students")
      .then((list) => {
        if (cancelled) return;
        setStudents(list);
        if (list.length === 0) addRow();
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
      if (selectedIds.length + newRows.length === 0) {
        throw new Error("Choose at least one student");
      }
      if (
        repeat &&
        (!Number.isInteger(totalLessons) || totalLessons < 2 || totalLessons > 53)
      ) {
        throw new Error("Total lessons must be a whole number from 2 to 53");
      }

      // New students are saved first. Each one that succeeds is remembered,
      // so retrying after a failed lesson never creates a duplicate.
      const rows = [...newRows];
      const ids = [...selectedIds];
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].createdId === null) {
          const created = await api<{ id: number }>("/students", {
            method: "POST",
            body: JSON.stringify({
              name: rows[i].name,
              level: rows[i].level || undefined,
              notes: rows[i].notes || undefined,
            }),
          });
          rows[i] = { ...rows[i], createdId: created.id };
          setNewRows([...rows]);
        }
        ids.push(rows[i].createdId as number);
      }

      await api("/lessons", {
        method: "POST",
        body: JSON.stringify({
          student_ids: ids,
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
          <fieldset className="students-field">
            <legend>Students</legend>
            {students.length === 0 && (
              <p className="hint">No students yet. Add one below.</p>
            )}
            {students.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(s.id)}
                  onChange={() => toggle(s.id)}
                />{" "}
                {s.name}
                {s.level ? ` (${s.level})` : ""}
              </label>
            ))}
          </fieldset>

          {newRows.map((row, i) => {
            const n = i + 1;
            const locked = row.createdId !== null;
            return (
              <fieldset key={row.key} className="new-student">
                <legend>New student {n}</legend>
                <label htmlFor={`ns-name-${row.key}`}>New student {n} name</label>
                <input
                  id={`ns-name-${row.key}`}
                  value={row.name}
                  disabled={locked}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                />
                <label htmlFor={`ns-level-${row.key}`}>New student {n} level</label>
                <input
                  id={`ns-level-${row.key}`}
                  placeholder="e.g. B2"
                  value={row.level}
                  disabled={locked}
                  onChange={(e) => updateRow(row.key, { level: e.target.value })}
                />
                <label htmlFor={`ns-notes-${row.key}`}>New student {n} notes</label>
                <textarea
                  id={`ns-notes-${row.key}`}
                  placeholder="Goals, interests, anything worth remembering"
                  value={row.notes}
                  disabled={locked}
                  onChange={(e) => updateRow(row.key, { notes: e.target.value })}
                />
                {locked ? (
                  <p className="hint">Student saved.</p>
                ) : (
                  <button
                    type="button"
                    aria-label={`Remove new student ${n}`}
                    onClick={() => removeRow(row.key)}
                  >
                    Remove
                  </button>
                )}
              </fieldset>
            );
          })}
          <button type="button" onClick={addRow}>
            Add a new student
          </button>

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
