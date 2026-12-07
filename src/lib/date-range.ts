export type Period = "day" | "week" | "month" | "all";
export type DateRange = { period: Period; start: Date | null; end: Date | null; label: string };
const IST = "+05:30";

function todayIST() {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

function validDate(value: string | null, fallback: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? value
    : fallback;
}

function validYear(value: string | null, fallback: number) {
  const year = value ? Number(value) : fallback;
  return Number.isInteger(year) && year >= 1000 && year <= 9999 ? year : fallback;
}

function istStart(date: string) {
  return new Date(date + "T00:00:00" + IST);
}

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
  const currentYear = Number(today.slice(0, 4));

  if (period === "day") {
    const d = validDate(url.searchParams.get("date"), today);
    return { period, start: istStart(d), end: istStart(addDays(d, 1)), label: d };
  }

  if (period === "week") {
    const year = validYear(url.searchParams.get("year"), currentYear);
    const currentWeek = isoWeekNumber(today);
    const rawWeek = url.searchParams.get("week");
    const parsedWeek = rawWeek ? Number(rawWeek) : currentWeek;
    const requestedWeek = Number.isInteger(parsedWeek) ? parsedWeek : currentWeek;
    // ISO week-year always contains either 52 or 53 weeks; Dec 28 belongs to its final week.
    const weeksInYear = isoWeekNumber(year + "-12-28");
    const week = Math.max(1, Math.min(weeksInYear, requestedWeek));
    const d = isoWeekMonday(year, week);
    return { period, start: istStart(d), end: istStart(addDays(d, 7)), label: "Week " + week + ", " + year };
  }

  if (period === "month") {
    const year = validYear(url.searchParams.get("year"), currentYear);
    const currentMonth = Number(today.slice(5, 7));
    const rawMonth = url.searchParams.get("month");
    const parsedMonth = rawMonth ? Number(rawMonth) : currentMonth;
    const requestedMonth = Number.isInteger(parsedMonth) ? parsedMonth : currentMonth;
    const month = Math.max(1, Math.min(12, requestedMonth));
    const d = year + "-" + String(month).padStart(2, "0") + "-01";
    const next = month === 12 ? (year + 1) + "-01-01" : year + "-" + String(month + 1).padStart(2, "0") + "-01";
    return {
      period,
      start: istStart(d),
      end: istStart(next),
      label: new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    };
  }

  return { period: "all", start: null, end: null, label: "All time" };
}
