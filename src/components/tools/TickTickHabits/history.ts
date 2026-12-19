export type Cell = string | number;
export type Sheet = {
  name: string;
  rows: Cell[][];
  date1904: boolean;
};

export const outcomes = [
  "Completed",
  "Skipped",
  "Unsuccessful",
  "Missing",
  "Unclassified",
] as const;
export type Outcome = (typeof outcomes)[number];
export type CheckIn = { date: string; outcome: Outcome; value: string };
export type Columns = { habit: number; date: number; status: number };

export class ImportError extends Error {}

// Keep calendar dates independent of the browser's time zone. Excel's 1900
// calendar includes a nonexistent February 29 at serial number 60.
export function calendarDate(cell: Cell, date1904: boolean) {
  if (typeof cell === "number" && cell < 3_000_000) {
    const day = Math.floor(cell);
    if (day < 0 || (!date1904 && (day === 0 || day === 60))) return;
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
    const offset = !date1904 && day > 60 ? day - 1 : day;
    const iso = new Date(epoch + offset * 86400000).toISOString();
    if (!iso.startsWith("+")) return iso.slice(0, 10);
    return;
  }
  const match =
    /^(\d{4})([-/]?)(\d{2})\2(\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(
      String(cell),
    );
  if (!match) return;
  const iso = `${match[1]}-${match[3]}-${match[4]}`;
  const date = new Date(iso);
  if (
    Number.isFinite(date.getTime()) &&
    date.toISOString().startsWith(iso) &&
    match[1] !== "0000"
  )
    return iso;
}

export function suggestColumns(header: Cell[]): Columns {
  const names = header.map((cell) =>
    String(cell)
      .toLowerCase()
      .replace(/[\s_-]/g, ""),
  );
  return {
    habit: names.findIndex((name) => ["habit", "habitname"].includes(name)),
    date: names.findIndex((name) => ["date", "checkindate"].includes(name)),
    status: names.findIndex((name) =>
      ["status", "result", "checkinstatus"].includes(name),
    ),
  };
}

export function defaultOutcome(value: string): Outcome {
  if (!value) return "Missing";
  return (
    outcomes.find((status) => status.toLowerCase() === value.toLowerCase()) ??
    "Unclassified"
  );
}

// The sheet name is only used as a habit when explicitly selected.
export const SHEET_NAME = -2;

export function readHistory(
  sheet: Sheet,
  columns: Columns,
  meanings: Map<string, Outcome>,
) {
  const { date, habit, status } = columns;
  if (
    date < 0 ||
    status < 0 ||
    habit === -1 ||
    new Set([date, habit, status]).size !== 3
  ) {
    throw new ImportError("Choose a different column for each field.");
  }

  const habits = new Map<string, CheckIn[]>();
  let invalid = 0;
  for (const row of sheet.rows.slice(1)) {
    const name = habit === SHEET_NAME ? sheet.name : String(row[habit] ?? "");
    const day = calendarDate(row[date], sheet.date1904);
    if (!day || !name) {
      invalid++;
      continue;
    }
    const value = String(row[status] ?? "");
    const outcome = meanings.get(value) ?? defaultOutcome(value);
    const entries = habits.get(name) ?? [];
    entries.push({ date: day, outcome, value });
    habits.set(name, entries);
  }
  if (!habits.size) {
    throw new ImportError(
      "No dated entries found. Check the columns and use Excel dates or YYYY-MM-DD.",
    );
  }
  for (const entries of habits.values()) {
    entries.sort((a, b) => b.date.localeCompare(a.date));
  }
  return { habits, invalid };
}

export function summarize(entries: CheckIn[], from: string, to: string) {
  const history = entries.filter(
    ({ date }) => (!from || date >= from) && (!to || date <= to),
  );
  const counts = {
    Completed: 0,
    Skipped: 0,
    Unsuccessful: 0,
    Missing: 0,
    Unclassified: 0,
  };
  const months = new Map<string, number>();
  for (const { date, outcome } of history) {
    counts[outcome]++;
    const month = date.slice(0, 7);
    months.set(
      month,
      (months.get(month) ?? 0) + Number(outcome === "Completed"),
    );
  }
  return { history, counts, months: [...months] };
}
