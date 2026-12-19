# TickTick habit viewer

The viewer at `/tools/ticktick-habits/` reads a user-selected Excel workbook
in the browser. The following describes the supported **input contract**,
tested with synthetic workbooks. A current sanitized TickTick export is still
needed to verify the app's sheet names, header layout, cell types and codes.
Do not add a personal export to the repository.

## Reading a sheet

- Select a visible sheet with a header in its first nonempty row. Each
  subsequent nonempty row should represent one check-in. Select columns for
  the habit name, date and result. If each sheet covers a single habit, choose
  **Use sheet name**. The viewer groups identical names within that sheet.
- Use numeric Excel dates (1900 or 1904 calendar) or year-first text in
  `YYYY-MM-DD`, `YYYY/MM/DD` or `YYYYMMDD` format. Time of day is ignored.
  Both filter boundaries include the selected day. Rows without a name or
  readable date are excluded and counted in a warning.
- Review each distinct result before opening the history. Completed, skipped,
  unsuccessful and missing labels match without regard to case. Blank results
  stay missing. Other values, including numbers, remain unclassified unless
  you assign a meaning. The history shows the original value alongside it.
- A day with no row contributes nothing. The chart counts completed rows in
  each month with entries, including repeated dates. There is no inferred
  schedule, completion rate or streak.

The reader accepts unencrypted `.xlsx` files up to 5 MiB, with up to 8 MiB
of expanded workbook XML, 128 columns and 24 distinct nonblank status values.
It reads cell values locally and never evaluates formulas or follows links.
**Clear data** removes the selected sheets, mappings and results from the
viewer. Reloading also starts a fresh session.
