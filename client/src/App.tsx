import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Calendar from "./Calendar";
import Students from "./Students";

type User = { id: number; email: string };
type Mode = "login" | "register";
type View = "calendar" | "students";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<Mode>("login");
  const [view, setView] = useState<View>("calendar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (res.ok) setUser(await res.json());
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Something went wrong");
        return;
      }
      setUser(body);
      setPassword("");
      setError("");
    } catch {
      setError("Could not reach the server.");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setEmail("");
    setPassword("");
    setError("");
    setMode("login");
    setView("calendar");
  }

  if (checking) {
    return (
      <main>
        <p>Loading...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main>
        <h1>LessonTrack</h1>
        <h2>{mode === "login" ? "Log in" : "Create account"}</h2>
        <form onSubmit={submit} className="stack">
          <input
            type="email"
            aria-label="Email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            type="password"
            aria-label="Password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit">
            {mode === "login" ? "Log in" : "Create account"}
          </button>
        </form>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <p>
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError("");
            }}
          >
            {mode === "login"
              ? "Create an account instead"
              : "I already have an account"}
          </button>
        </p>
      </main>
    );
  }

  return (
    <>
      <div className="topbar">
        <nav>
          <button
            type="button"
            className={view === "calendar" ? "tab active" : "tab"}
            aria-pressed={view === "calendar"}
            onClick={() => setView("calendar")}
          >
            Calendar
          </button>
          <button
            type="button"
            className={view === "students" ? "tab active" : "tab"}
            aria-pressed={view === "students"}
            onClick={() => setView("students")}
          >
            Students
          </button>
        </nav>
        <div className="topbar-right">
          <span>{user.email}</span>
          <button type="button" onClick={logout}>
            Log out
          </button>
        </div>
      </div>
      {view === "calendar" ? <Calendar /> : <Students />}
    </>
  );
}
