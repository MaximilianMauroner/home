import { JSDOM } from "jsdom";
import JSZip from "jszip";
import { describe, expect, test } from "vitest";
import {
  calendarDate,
  readHistory,
  SHEET_NAME,
  suggestColumns,
  summarize,
} from "../src/components/tools/TickTickHabits/history";
import { readWorkbook } from "../src/components/tools/TickTickHabits/workbook";

globalThis.DOMParser = new JSDOM().window.DOMParser;

// Only fabricated cells. Workbook order deliberately differs from part numbering.
async function workbook(rows: string, date1904 = false) {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns:r="urn:relationships">
    <workbookPr date1904="${Number(date1904)}"/>
    <sheets><sheet name="Example" r:id="rId3"/></sheets>
  </workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<Relationships><Relationship Id="rId3" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
  );
  zip.file(
    "xl/sharedStrings.xml",
    "<sst><si><r><t>Example </t></r><r><t>A</t></r></si></sst>",
  );
  zip.file(
    "xl/worksheets/sheet2.xml",
    `<worksheet><sheetData>${rows}</sheetData></worksheet>`,
  );
  const data = await zip.generateAsync({
    type: "arraybuffer",
    compression: "DEFLATE",
  });
  return new File([data], "test.xlsx");
}

const header = `<row>
  <c r="A1" t="inlineStr"><is><t>Habit Name</t></is></c>
  <c r="C1" t="inlineStr"><is><t>Check-in Date</t></is></c>
  <c r="D1" t="inlineStr"><is><t>Status</t></is></c>
</row>`;

describe("Excel import", () => {
  test("uses workbook relationships, sparse columns, rich text and the workbook epoch", async () => {
    const [sheet] = await readWorkbook(
      await workbook(
        header +
          `<row>
      <c r="A2" t="s"><v>0</v></c>
      <c r="C2"><v>0</v></c>
    </row>`,
        true,
      ),
    );
    const columns = suggestColumns(sheet.rows[0]);
    expect(columns).toEqual({ habit: 0, date: 2, status: 3 });
    const data = readHistory(sheet, columns, new Map());
    expect(data.habits.get("Example A")).toEqual([
      { date: "1904-01-01", value: "", outcome: "Missing" },
    ]);
  });

  test("rejects malformed, empty and oversized files without printing their contents", async () => {
    await expect(
      readWorkbook(new File(["secret"], "secret.xlsx")),
    ).rejects.toThrow(/^Could not read this workbook/);
    await expect(readWorkbook(await workbook(header))).rejects.toThrow(
      /No visible sheet/,
    );
    await expect(readWorkbook(await workbook("<row>"))).rejects.toThrow(
      /Could not read/,
    );
    await expect(
      readWorkbook(await workbook('<row><c r="XFD1"/></row>')),
    ).rejects.toThrow(/too large/);
    await expect(
      readWorkbook(
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "test.xlsx"),
      ),
    ).rejects.toThrow(/too large/);
  });

  test("limits the actual expanded XML size even for highly compressed files", async () => {
    const file = await workbook(" ".repeat(8 * 1024 * 1024));
    expect(file.size).toBeLessThan(20000);
    await expect(readWorkbook(file)).rejects.toThrow(/too large/);
  });
});

describe("calendar dates", () => {
  test.each([
    [1, "1900-01-01"],
    [59, "1900-02-28"],
    [60, undefined],
    [61, "1900-03-01"],
    [45351.99, "2024-02-29"],
    ["2024-03-31T00:05:00+02:00", "2024-03-31"],
    [20240229, "2024-02-29"],
    ["2024/12/31", "2024-12-31"],
    ["2023-02-29", undefined],
    ["12/04/2024", undefined],
    ["", undefined],
  ] as const)("reads %s without shifting days", (value, expected) => {
    expect(calendarDate(value, false)).toBe(expected);
  });
});

describe("habit history", () => {
  const sheet = {
    name: "One habit",
    date1904: false,
    rows: [
      ["Habit", "Date", "Result"],
      ["Example A", "2024-02-29", "Skipped"],
      ["Example A", "2024-02-01", "Completed"],
      ["Example B", "2024-02-29", "Completed"],
      ["Example A", "2024-03-04", "Unsuccessful"],
      ["Example A", "2024-03-05", 0],
      ["Example A", "2024-03-06", 1],
      ["Example A", "2024-03-07", ""],
      ["Example A", "invalid", "Completed"],
    ],
  };
  const columns = suggestColumns(sheet.rows[0]);
  test("separates habits, counts only recorded outcomes and surfaces omitted rows", () => {
    const { habits, invalid } = readHistory(
      sheet,
      columns,
      new Map([["1", "Completed"]]),
    );
    expect(invalid).toBe(1);
    expect(habits.size).toBe(2);
    const entries = habits.get("Example A")!;
    expect(entries[0].date).toBe("2024-03-07");
    expect(summarize(entries, "", "").counts).toEqual({
      Completed: 2,
      Skipped: 1,
      Unsuccessful: 1,
      Missing: 1,
      Unclassified: 1,
    });
    expect(summarize(entries, "2024-02-29", "2024-03-06").months).toEqual([
      ["2024-03", 1],
      ["2024-02", 0],
    ]);
    expect(summarize(entries, "2024-02-29", "2024-02-29").history).toHaveLength(
      1,
    );
    expect(summarize(entries, "2024-03-01", "2024-03-03").history).toEqual([]);
  });
  test("uses a sheet name only on request and does not infer a numeric result", () => {
    const { habits } = readHistory(
      sheet,
      { ...columns, habit: SHEET_NAME },
      new Map(),
    );
    expect(habits.get(sheet.name)?.[1]).toMatchObject({
      value: "1",
      outcome: "Unclassified",
    });
    expect(() =>
      readHistory(sheet, { ...columns, status: 1 }, new Map()),
    ).toThrow(/different column/);
  });
});
