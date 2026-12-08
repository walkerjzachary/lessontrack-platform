function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function todayLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function mondayOfThisWeek(): string {
  const today = todayLocal();
  const d = new Date(`${today}T00:00:00Z`);
  return addDays(today, -((d.getUTCDay() + 6) % 7));
}
