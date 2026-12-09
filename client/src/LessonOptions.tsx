import { useEffect, useRef, useState } from "react";
import { api } from "./api";

type Scope = "one" | "following";

type Props = {
  lesson: {
    id: number;
    student_name: string;
    date: string;
    start_time: string;
    series_id: number | null;
  };
  onClose: () => void;
  onDeleted: () => void;
};

export default function LessonOptions({ lesson, onClose, onDeleted }: Props) {
  const [confirm, setConfirm] = useState<Scope | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function doDelete(scope: Scope) {
    setBusy(true);
    setError("");
    try {
      await api(`/lessons/${lesson.id}?scope=${scope}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        className="dialog"
        ref={ref}
        tabIndex={-1}
      >
        <h2 id="options-title">Lesson options</h2>
        <p>
          {lesson.student_name}, {lesson.date} {lesson.start_time}
          {lesson.series_id !== null ? " (part of a weekly series)" : ""}
        </p>

        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}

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
            <button type="button" onClick={onClose}>
              Close
            </button>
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
              <button type="button" disabled={busy} onClick={() => doDelete(confirm)}>
                Yes, delete
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
