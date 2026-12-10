import { useEffect, useMemo, useState } from "react";
import type { MouseEvent } from "react";
import LessonPanel from "./LessonPanel";
import ScheduleDialog from "./ScheduleDialog";
import { addDays, formatMinutes, mondayOf, todayLocal, toMinutes } from "./dates";
import { lessonNames, summarizeAttendance } from "./types";
import type { Lesson } from "./types";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PX_PER_MINUTE = 1;
const MINUTES_PER_DAY = 24 * 60;

const shortDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

export default function Calendar() {
  const [weekStart, setWeekStart] = useState(() => mondayOf(todayLocal()));
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [openLessonId, setOpenLessonId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<{ date: string; time: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const to = addDays(weekStart, 6);
    fetch(`/api/lessons?from=${weekStart}&to=${to}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? "Could not load lessons");
        return body as Lesson[];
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

  // Right-click on an empty part of a day: work out the time from the click position.
  function onDayContextMenu(e: MouseEvent<HTMLDivElement>, date: string) {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = startMin + (e.clientY - rect.top) / PX_PER_MINUTE;
    const snapped = Math.min(
      Math.max(Math.floor(minutes / 15) * 15, 0),
      MINUTES_PER_DAY - 15
    );
    setDialog({ date, time: formatMinutes(snapped) });
  }

  function handleCreated(date: string) {
    setDialog(null);
    setWeekStart(mondayOf(date));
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
        <button type="button" onClick={() => setDialog({ date: todayLocal(), time: "09:00" })}>
          Add lesson
        </button>
        <h2 aria-live="polite">
          {days[0]} to {days[6]}
        </h2>
      </div>
      <p className="cal-hint">
        Right-click an empty slot to add a lesson. Click a lesson to mark attendance and
        write down what happened.
      </p>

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
              onContextMenu={(e) => onDayContextMenu(e, d)}
            >
              {lessons
                .filter((l) => l.date === d)
                .map((l) => {
                  const s = toMinutes(l.start_time);
                  const visibleMinutes = Math.min(l.duration_minutes, endMin - s);
                  const att = summarizeAttendance(l.students);
                  const selected = l.id === openLessonId ? " selected" : "";
                  return (
                    <button
                      key={l.id}
                      type="button"
                      className={`cal-lesson att-${att.kind}${selected}`}
                      style={{
                        top: (s - startMin) * PX_PER_MINUTE,
                        height: Math.max(24, visibleMinutes * PX_PER_MINUTE),
                      }}
                      aria-label={`${lessonNames(l.students)}, ${l.date} ${l.start_time}`}
                      onClick={() => setOpenLessonId(l.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpenLessonId(l.id);
                      }}
                    >
                      <strong>{l.students.map((st) => st.name).join(", ")}</strong>
                      <span>
                        {l.start_time}-{formatMinutes(s + l.duration_minutes)}
                      </span>
                      {l.planned_topic && <span>{l.planned_topic}</span>}
                      {att.text && <span>{att.text}</span>}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>
      </div>

      {openLessonId !== null && (
        <LessonPanel
          key={openLessonId}
          lessonId={openLessonId}
          onChanged={(movedToDate) => {
            if (movedToDate) setWeekStart(mondayOf(movedToDate));
            setReloadKey((k) => k + 1);
          }}
          onDeleted={() => {
            setOpenLessonId(null);
            setReloadKey((k) => k + 1);
          }}
          onClose={() => setOpenLessonId(null)}
        />
      )}

      {dialog && (
        <ScheduleDialog
          initialDate={dialog.date}
          initialTime={dialog.time}
          onClose={() => setDialog(null)}
          onCreated={handleCreated}
        />
      )}
    </main>
  );
}
