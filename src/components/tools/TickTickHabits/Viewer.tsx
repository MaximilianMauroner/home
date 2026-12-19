import { useEffect, useRef, useState } from "react";
import { ArrowRight, FileSpreadsheet, LockKeyhole, X } from "lucide-react";
import {
  defaultOutcome,
  ImportError,
  outcomes,
  readHistory,
  SHEET_NAME,
  suggestColumns,
  type Outcome,
  type Sheet,
} from "./history";
import { History } from "./HabitHistory";
import { readWorkbook } from "./workbook";

const fields = ["habit", "date", "status"] as const;

function Review({
  sheet,
  onView,
}: {
  sheet: Sheet;
  onView: (data: ReturnType<typeof readHistory>) => void;
}) {
  const [columns, setColumns] = useState(() => suggestColumns(sheet.rows[0]));
  const [meanings, setMeanings] = useState(new Map<string, Outcome>());
  const [error, setError] = useState("");
  const values = new Set(
    sheet.rows.slice(1).map((row) => String(row[columns.status] ?? "")),
  );
  values.delete("");

  function view() {
    try {
      onView(readHistory(sheet, columns, meanings));
    } catch (error) {
      setError(
        error instanceof ImportError
          ? error.message
          : "Could not read the selected columns.",
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map((field) => (
          <label key={field} className="tool-label min-w-0">
            <span className="capitalize">{field}</span> column
            <select
              className="tool-field mt-1 block w-full"
              value={columns[field]}
              onChange={(event) => {
                setError("");
                if (field === "status") setMeanings(new Map());
                setColumns({ ...columns, [field]: Number(event.target.value) });
              }}
            >
              <option value={-1}>Choose a column</option>
              {field === "habit" && (
                <option value={SHEET_NAME}>Use sheet name</option>
              )}
              {sheet.rows[0].map(
                (cell, index) =>
                  cell !== "" && (
                    <option key={index} value={index}>
                      {cell}
                    </option>
                  ),
              )}
            </select>
          </label>
        ))}
      </div>
      {columns.status >= 0 && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="font-semibold">
            How should these results count?
          </legend>
          <p className="text-sm text-muted-foreground">
            Blank results count as missing. Leave unfamiliar values
            unclassified.
          </p>
          {values.size > 24 ? (
            <p role="alert">
              This column contains more than 24 different values. Choose a
              status column.
            </p>
          ) : (
            <div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
              {[...values].map((value) => (
                <label
                  key={value}
                  className="flex min-w-0 flex-col gap-2 text-sm min-[380px]:flex-row min-[380px]:items-center min-[380px]:justify-between"
                >
                  <span className="min-w-0 break-words">{value}</span>
                  <select
                    className="tool-field shrink-0 min-[380px]:w-40"
                    value={meanings.get(value) ?? defaultOutcome(value)}
                    onChange={(event) =>
                      setMeanings(
                        new Map(meanings).set(
                          value,
                          event.target.value as Outcome,
                        ),
                      )
                    }
                  >
                    {outcomes.map((outcome) => (
                      <option key={outcome}>{outcome}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <button
        className="tool-button"
        disabled={values.size > 24}
        onClick={view}
      >
        View history <ArrowRight size={16} aria-hidden />
      </button>
    </div>
  );
}

export default function Viewer() {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<ReturnType<typeof readHistory>>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const sheet = sheets[index];

  useEffect(() => {
    heading.current?.focus();
  }, [sheets, data]);

  async function open(file: File) {
    setLoading(true);
    setError("");
    try {
      setSheets(await readWorkbook(file));
    } catch (error) {
      setError(
        error instanceof ImportError
          ? error.message
          : "Unable to open the file.",
      );
    } finally {
      setLoading(false);
    }
  }

  function clear() {
    setSheets([]);
    setData(undefined);
    setIndex(0);
    requestAnimationFrame(() => choose.current?.focus());
  }

  return (
    <div className="space-y-4">
      {!sheet ? (
        <div className="tool-panel grid items-center gap-8 sm:p-8 md:grid-cols-2">
          <div className="space-y-4">
            <FileSpreadsheet
              aria-hidden
              size={36}
              className="text-blue-700 dark:text-blue-300"
            />
            <h2 className="text-xl font-semibold">Open a habit workbook</h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Choose an Excel file (.xlsx) up to 5 MB. You can review the
              columns and result labels before viewing your history.
            </p>
            <input
              hidden
              ref={fileInput}
              type="file"
              accept=".xlsx"
              aria-label="Habit workbook"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void open(file);
              }}
            />
            <button
              ref={choose}
              className="tool-button"
              disabled={loading}
              onClick={() => fileInput.current?.click()}
            >
              {loading ? "Reading workbook…" : "Choose Excel file"}
            </button>
            {error && (
              <p
                role="alert"
                className="text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </p>
            )}
          </div>
          <div className="space-y-3 border-t pt-6 text-sm leading-6 md:border-l md:border-t-0 md:pl-8 md:pt-0">
            <h2 className="font-semibold">Get your export</h2>
            <p>
              In TickTick, open <strong>Habit</strong>, choose{" "}
              <strong>More</strong>, then <strong>Export</strong> and select
              Excel.
            </p>
            <p className="text-muted-foreground">
              This experimental viewer reads one sheet at a time. It needs a
              header row and one row per check-in with a date and result. Use a
              habit column or the sheet name.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 tabIndex={-1} ref={heading} className="text-xl font-semibold">
              {data ? "Habit history" : "Check your import"}
            </h2>
            <div className="flex flex-wrap gap-3 text-sm">
              {data && (
                <button
                  className="underline underline-offset-4"
                  onClick={() => setData(undefined)}
                >
                  Edit import
                </button>
              )}
              <button className="tool-button-secondary" onClick={clear}>
                <X size={16} aria-hidden />
                Clear data
              </button>
            </div>
          </div>
          <div className="tool-panel space-y-4" hidden={!!data}>
            <label className="tool-label block">
              Worksheet
              <select
                className="tool-field mt-1 block w-full"
                value={index}
                onChange={(event) => setIndex(Number(event.target.value))}
              >
                {sheets.map((item, i) => (
                  <option key={i} value={i}>
                    {item.name} · {item.rows.length - 1}{" "}
                    {item.rows.length === 2 ? "row" : "rows"}
                  </option>
                ))}
              </select>
            </label>
            <Review key={index} sheet={sheet} onView={setData} />
          </div>
          {data && <History {...data} />}
        </>
      )}
      <p className="flex items-start gap-2 text-sm leading-5 text-muted-foreground">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden />
        Your workbook stays in this tab. Clear the data or reload the page to
        remove it.
      </p>
    </div>
  );
}
