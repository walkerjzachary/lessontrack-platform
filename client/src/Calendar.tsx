import { useEffect, useMemo, useState } from "react";
import StudentDetail from "./StudentDetail";

type Attendance = "attended" | "absent" | "late" | "cancelled";

type CalendarLesson = {
  id: number;
  student_id: number;
  student_name: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  planned_topic: string | null;
  attendance: Attendance | null;
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PX_PER_MINUTE = 1;
const MINUTES_PER_DAY = 24 * 60;

const pad = (n: number) => String(n).padStart(2, "0");

function todayLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

// Calendar arithmetic on YYYY-MM-DD strings, so daylight saving can't shift a day.
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function formatMinutes(total: number): string {
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

const shortDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

export default function Calendar() {
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayLocal()));
  const [lessons, setLessons] = useState<CalendarLesson[]>([]);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<{
    studentId: number;
    name: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const to = addDays(weekStart, 6);
    fetch(`/api/lessons?from=${weekStart}&to=${to}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not load lessons");
        return body as CalendarLesson[];
      })
      .then((data) => {
        if (!cancelled) {
          setLessons(data);
          setError("");
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [weekStart, reloadKey]);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = todayLocal();

  // Show 07:00-21:00 by default, and stretch if a lesson falls outside that.
  const { startMin, endMin } = useMemo(() => {
    let start = 7 * 60;
    let end = 21 * 60;
    for (const l of lessons) {
      const s = toMinutes(l.start_time);
      start = Math.min(start, Math.floor(s / 60) * 60);
      end = Math.max(end, Math.ceil((s + l.duration_minutes) / 60) * 60);
    }
    return { startMin: start, endMin: Math.min(end, MINUTES_PER_DAY) };
  }, [lessons]);

  const hours: number[] = [];
  for (let m = startMin; m < endMin; m += 60) hours.push(m);
  const bodyHeight = (endMin - startMin) * PX_PER_MINUTE;

  function openLesson(lesson: CalendarLesson) {
    setSelected({ studentId: lesson.student_id, name: lesson.student_name });
    setReloadKey((k) => k + 1);
  }

  function closePanel() {
    setSelected(null);
    setReloadKey((k) => k + 1);
  }

  return (
    <main className="wide">
      <h1>LessonTrack</h1>

      <div className="cal-toolbar">
        <button type="button" onClick={() => setWeekStart(addDays(weekStart, -7))}>
          Previous week
        </button>
        <button type="button" onClick={() => setWeekStart(mondayOf(todayLocal()))}>
          Today
        </button>
        <button type="button" onClick={() => setWeekStart(addDays(weekStart, 7))}>
          Next week
        </button>
        <h2 aria-live="polite">
          {days[0]} to {days[6]}
        </h2>
      </div>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <div className="cal-scroll">
        <div className="cal-grid">
          <div className="cal-corner" />
          {days.map((d, i) => (
            <div key={d} className={d === today ? "cal-dayhead today" : "cal-dayhead"}>
              {DAY_NAMES[i]} {shortDate(d)}
            </div>
          ))}

          <div className="cal-times" style={{ height: bodyHeight }}>
            {hours.map((m) => (
              <div
                key={m}
                className="cal-hour"
                style={{ top: (m - startMin) * PX_PER_MINUTE }}
              >
                {formatMinutes(m)}
              </div>
            ))}
          </div>

          {days.map((d) => (
            <div
              key={d}
              data-date={d}
              className={d === today ? "cal-day today" : "cal-day"}
              style={{ height: bodyHeight }}
            >
              {lessons
                .filter((l) => l.date === d)
                .map((l) => {
                  const s = toMinutes(l.start_time);
                  const visibleMinutes = Math.min(l.duration_minutes, endMin - s);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      className={`cal-lesson att-${l.attendance ?? "none"}`}
                      style={{
                        top: (s - startMin) * PX_PER_MINUTE,
                        height: Math.max(24, visibleMinutes * PX_PER_MINUTE),
                      }}
                      aria-label={`${l.student_name}, ${l.date} ${l.start_time}`}
                      onClick={() => openLesson(l)}
                    >
                      <strong>{l.student_name}</strong>
                      <span>
                        {l.start_time}-{formatMinutes(s + l.duration_minutes)}
                      </span>
                      {l.planned_topic && <span>{l.planned_topic}</span>}
                      {l.attendance && <span>{l.attendance}</span>}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </div>

      {selected && (
        <section className="profile-panel">
          <div className="panel-head">
            <h2>{selected.name}</h2>
            <button type="button" onClick={closePanel}>
              Close
            </button>
          </div>
          <StudentDetail key={selected.studentId} studentId={selected.studentId} />
        </section>
      )}
    </main>
  );
}
