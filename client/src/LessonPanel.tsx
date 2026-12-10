import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { api } from "./api";
import { formatMinutes, toMinutes } from "./dates";
import { ATTENDANCE_OPTIONS, lessonNames } from "./types";
import type { Attendance, Lesson, Student } from "./types";

type Scope = "one" | "following";

type Props = {
  lessonId: number;
  onChanged: (movedToDate?: string) => void;
  onDeleted: () => void;
  onClose: () => void;
};

export default function LessonPanel({ lessonId, onChanged, onDeleted, onClose }: Props) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [topic, setTopic] = useState("");
  const [summary, setSummary] = useState("");
  const [homework, setHomework] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState(60);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState<Scope | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);

  function fill(l: Lesson) {
    setTopic(l.planned_topic ?? "");
    setSummary(l.summary ?? "");
    setHomework(l.homework ?? "");
    setDate(l.date);
    setTime(l.start_time);
    setDuration(l.duration_minutes);
    setSelectedIds(l.students.map((s) => s.id));
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<Lesson>(`/lessons/${lessonId}`), api<Student[]>("/students")])
      .then(([l, students]) => {
        if (cancelled) return;
        setLesson(l);
        setAllStudents(students);
        fill(l);
        ref.current?.scrollIntoView({ block: "nearest" });
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const edit =
    (set: (value: string) => void) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      set(e.target.value);
      setSaved(false);
    };

  function toggleStudent(id: number) {
    setSelectedIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
    );
    setSaved(false);
  }

  async function mark(studentId: number, value: Attendance | null) {
    setError("");
    try {
      const updated = await api<Lesson>(`/lessons/${lessonId}/students/${studentId}`, {
        method: "PATCH",
        body: JSON.stringify({ attendance: value }),
      });
      setLesson(updated);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (selectedIds.length === 0) {
      setError("A lesson needs at least one student");
      return;
    }
    const previousDate = lesson?.date;
    try {
      const updated = await api<Lesson>(`/lessons/${lessonId}`, {
        method: "PATCH",
        body: JSON.stringify({
          planned_topic: topic.trim() === "" ? null : topic,
          summary: summary.trim() === "" ? null : summary,
          homework: homework.trim() === "" ? null : homework,
          date,
          start_time: time,
          duration_minutes: duration,
          student_ids: selectedIds,
        }),
      });
      setLesson(updated);
      fill(updated);
      setError("");
      setSaved(true);
      onChanged(updated.date !== previousDate ? updated.date : undefined);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(scope: Scope) {
    setBusy(true);
    setError("");
    try {
      await api(`/lessons/${lessonId}?scope=${scope}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  if (!lesson) {
    return (
      <section className="lesson-panel" aria-label="Lesson details" ref={ref}>
        {error ? (
          <>
            <p role="alert" className="error">
              {error}
            </p>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <p>Loading lesson...</p>
        )}
      </section>
    );
  }

  const end = formatMinutes(toMinutes(lesson.start_time) + lesson.duration_minutes);

  return (
    <section className="lesson-panel" aria-label="Lesson details" ref={ref}>
      <div className="panel-head">
        <h2>{lessonNames(lesson.students)}</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <p>
        {lesson.date}, {lesson.start_time}-{end}
        {lesson.series_id !== null ? " (weekly series)" : ""}
      </p>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <h3>Attendance</h3>
      {lesson.students.map((s) => (
        <div key={s.id} className="att-row">
          <span>{s.name}</span>
          <div
            role="group"
            aria-label={`Attendance for ${s.name}`}
            className="att-buttons"
          >
            {ATTENDANCE_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={
                  s.attendance === o.value ? `att-btn on att-${o.value}` : "att-btn"
                }
                aria-pressed={s.attendance === o.value}
                onClick={() => mark(s.id, s.attendance === o.value ? null : o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}

      <h3>Lesson notes</h3>
      <form onSubmit={save} className="stack">
        <label htmlFor="lp-topic">Planned topic</label>
        <input id="lp-topic" value={topic} onChange={edit(setTopic)} />
        <label htmlFor="lp-summary">What happened</label>
        <textarea id="lp-summary" value={summary} onChange={edit(setSummary)} />
        <label htmlFor="lp-homework">Homework</label>
        <input id="lp-homework" value={homework} onChange={edit(setHomework)} />
        <label htmlFor="lp-date">Date</label>
        <input id="lp-date" type="date" value={date} onChange={edit(setDate)} />
        <label htmlFor="lp-time">Start time</label>
        <input id="lp-time" type="time" step={900} value={time} onChange={edit(setTime)} />
        <label htmlFor="lp-duration">Duration (minutes)</label>
        <input
          id="lp-duration"
          type="number"
          min={15}
          max={480}
          step={5}
          value={duration}
          onChange={(e) => {
            setDuration(Number(e.target.value));
            setSaved(false);
          }}
        />
        <fieldset className="students-field">
          <legend>Students in this lesson</legend>
          {allStudents.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={selectedIds.includes(s.id)}
                onChange={() => toggleStudent(s.id)}
              />{" "}
              {s.name}
              {s.level ? ` (${s.level})` : ""}
            </label>
          ))}
        </fieldset>
        {saved && (
          <p role="status" className="hint">
            Saved
          </p>
        )}
        <button type="submit">Save lesson details</button>
      </form>

      <h3>Delete</h3>
      {confirm === null ? (
        <div className="stack">
          <button type="button" onClick={() => setConfirm("one")}>
            Delete this lesson
          </button>
          {lesson.series_id !== null && (
            <button type="button" onClick={() => setConfirm("following")}>
              Delete this and all following lessons
            </button>
          )}
        </div>
      ) : (
        <div className="stack">
          <p>
            {confirm === "one"
              ? "Delete this lesson? This can't be undone."
              : "Delete this lesson and every later lesson in the series? This can't be undone."}
          </p>
          <div className="dialog-actions">
            <button type="button" onClick={() => setConfirm(null)}>
              Keep lesson
            </button>
            <button type="button" disabled={busy} onClick={() => remove(confirm)}>
              Yes, delete
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
