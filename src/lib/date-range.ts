export type Period = "day" | "week" | "month" | "all";
export type DateRange = { period: Period; start: Date | null; end: Date | null; label: string };
const IST = "+05:30";
function todayIST() { return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); }
function validDate(value: string | null, fallback: string) {
  const candidate = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
  return Number.isNaN(new Date(candidate + "T00:00:00" + IST).getTime()) ? fallback : candidate;
}
function istStart(date: string) { return new Date(date + "T00:00:00" + IST); }
function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function isoWeekNumber(dateText: string) {
  const date = new Date(dateText + "T00:00:00Z");
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const firstDay = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDay + 3);
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86400000));
}
function isoWeekMonday(year: number, week: number) {
  const fourth = new Date(Date.UTC(year, 0, 4));
  const day = fourth.getUTCDay() || 7;
  return new Date(Date.UTC(year, 0, 4 - day + 1 + (week - 1) * 7)).toISOString().slice(0, 10);
}
export function getDateRange(url: URL): DateRange {
  const period = (url.searchParams.get("period") || "all") as Period;
  const today = todayIST();
  if (period === "day") {
    const d = validDate(url.searchParams.get("date"), today);
    return { period, start: istStart(d), end: istStart(addDays(d, 1)), label: d };
  }
  if (period === "week") {
    const year = Number(url.searchParams.get("year")) || Number(today.slice(0, 4));
    const weekParam = url.searchParams.get("week");
    const week = Math.max(1, Math.min(53, weekParam ? Number(weekParam) || isoWeekNumber(today) : isoWeekNumber(today)));
    const d = isoWeekMonday(year, week);
    return { period, start: istStart(d), end: istStart(addDays(d, 7)), label: "Week " + week + ", " + year };
  }
  if (period === "month") {
    const year = Number(url.searchParams.get("year")) || Number(today.slice(0, 4));
    const month = Math.max(1, Math.min(12, Number(url.searchParams.get("month")) || Number(today.slice(5, 7))));
    const d = year + "-" + String(month).padStart(2, "0") + "-01";
    const next = month === 12 ? (year + 1) + "-01-01" : year + "-" + String(month + 1).padStart(2, "0") + "-01";
    return { period, start: istStart(d), end: istStart(next), label: new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) };
  }
  return { period: "all", start: null, end: null, label: "All time" };
}
