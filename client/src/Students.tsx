import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import StudentDetail from "./StudentDetail";

type Student = {
  id: number;
  name: string;
  level: string | null;
  notes: string | null;
};

export default function Students() {
  const [students, setStudents] = useState<Student[]>([]);
  const [selected, setSelected] = useState<Student | null>(null);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const res = await fetch("/api/students");
      if (!res.ok) throw new Error("bad response");
      setStudents(await res.json());
    } catch {
      setError("Could not load students. Is the server running?");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function addStudent(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, level: level || undefined }),
      });
      if (!res.ok) {
        const body = await res.json();
        setError(body.error ?? "Could not add student");
        return;
      }
      setName("");
      setLevel("");
      setError("");
      await load();
    } catch {
      setError("Could not reach the server.");
    }
  }

  return (
    <main>
      <h1>LessonTrack</h1>

      <form onSubmit={addStudent}>
        <input
          placeholder="Student name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          placeholder="Level (e.g. B2)"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        />
        <button type="submit">Add student</button>
      </form>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <h2>Students</h2>
      {students.length === 0 ? (
        <p>No students yet.</p>
      ) : (
        <ul className="plain">
          {students.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className={selected?.id === s.id ? "link active" : "link"}
                onClick={() => setSelected(s)}
              >
                {s.name}
                {s.level ? ` (${s.level})` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <>
          <h2>{selected.name}</h2>
          <StudentDetail key={selected.id} studentId={selected.id} />
        </>
      )}
    </main>
  );
}
