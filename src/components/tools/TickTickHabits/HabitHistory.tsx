import { useState } from "react";
import { outcomes, summarize, type CheckIn } from "./history";

const colors = {
  Completed: "bg-emerald-600 dark:bg-emerald-400",
  Skipped: "bg-amber-500",
  Unsuccessful: "bg-rose-500",
  Missing: "bg-slate-400",
  Unclassified: "bg-violet-500",
};
const pageSize = 10;
const monthLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function History({
  habits,
  invalid,
}: {
  habits: Map<string, CheckIn[]>;
  invalid: number;
}) {
  const names = [...habits.keys()];
  const [name, setName] = useState(names[0]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const { history, counts, months } = summarize(habits.get(name)!, from, to);
  const max = months.reduce((peak, [, count]) => Math.max(peak, count), 1);
  const reversed = from && to && from > to;

  return (
    <div className="space-y-5">
      {invalid > 0 && (
        <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
          Excluded {invalid} {invalid === 1 ? "row" : "rows"} with no habit or
          an unreadable date. Use Excel dates or YYYY-MM-DD.
        </p>
      )}
      <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <label className="tool-label col-span-2 min-w-0 md:col-span-1">
          Habit
          <select
            className="tool-field mt-1 block w-full"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setPage(0);
            }}
          >
            {names.map((habit) => (
              <option key={habit} value={habit}>
                {habit}
              </option>
            ))}
          </select>
        </label>
        <label className="tool-label min-w-0">
          From
          <input
            type="date"
            className="tool-field mt-1 block w-full min-w-0"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <label className="tool-label min-w-0">
          Through
          <input
            type="date"
            className="tool-field mt-1 block w-full min-w-0"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <button
          className="tool-button-secondary col-span-2 md:col-span-1"
          disabled={!from && !to}
          onClick={() => {
            setFrom("");
            setTo("");
            setPage(0);
          }}
        >
          All dates
        </button>
      </div>
      {reversed ? (
        <p role="alert">The start date must be on or before the end date.</p>
      ) : !history.length ? (
        <p role="status">No entries for this habit in the selected dates.</p>
      ) : (
        <>
          <dl
            className="tool-panel grid grid-cols-2 gap-4 sm:grid-cols-5"
            aria-live="polite"
          >
            {outcomes.map((outcome) => (
              <div key={outcome}>
                <dt className="flex items-center gap-2 text-sm">
                  <span className={`size-2 rounded-full ${colors[outcome]}`} />
                  {outcome}
                </dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">
                  {counts[outcome]}
                </dd>
              </div>
            ))}
          </dl>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section>
              <h3 className="mb-3 text-lg font-semibold">
                Monthly completions
              </h3>
              <ul
                className="max-h-80 space-y-3 overflow-y-auto text-sm tabular-nums"
                tabIndex={months.length > 10 ? 0 : undefined}
                aria-label="Monthly completions"
              >
                {months.map(([month, count]) => (
                  <li key={month} className="flex items-center gap-3">
                    <time dateTime={month} className="w-20">
                      {monthLabel.format(new Date(month + "-01"))}
                    </time>
                    <div
                      aria-hidden
                      className="h-3 flex-1 overflow-hidden rounded-sm bg-muted"
                    >
                      <div
                        className={`h-full rounded-sm ${colors.Completed}`}
                        style={{ width: `${(100 * count) / max}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-medium">{count}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                Each completed row counts once. Only months with entries appear.
                Days without a row stay out of the totals.
              </p>
            </section>
            <section>
              <h3 className="mb-3 text-lg font-semibold">
                Check-ins{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  ({history.length})
                </span>
              </h3>
              <table className="w-full table-fixed text-left text-xs min-[370px]:text-sm">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="w-[32%] pb-2 font-medium">Date</th>
                    <th className="w-[38%] pb-2 font-medium">Result</th>
                    <th className="pb-2 font-medium">Original</th>
                  </tr>
                </thead>
                <tbody>
                  {history
                    .slice(page * pageSize, (page + 1) * pageSize)
                    .map(({ date, outcome, value }, i) => (
                      <tr className="border-t" key={i}>
                        <td className="py-2 tabular-nums">
                          <time dateTime={date}>{date}</time>
                        </td>
                        <td>
                          <span
                            className={`mr-2 inline-block size-2 rounded-full ${colors[outcome]}`}
                          />
                          {outcome}
                        </td>
                        <td className="break-words text-muted-foreground">
                          {value || "Blank"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {history.length > pageSize && (
                <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                  <button
                    className="tool-button-secondary"
                    disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span role="status">
                    {page + 1} / {Math.ceil(history.length / pageSize)}
                  </span>
                  <button
                    className="tool-button-secondary"
                    disabled={(page + 1) * pageSize >= history.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
