import JSZip from "jszip";
import { ImportError, type Cell, type Sheet } from "./history";

const MiB = 1024 * 1024;
const invalid = () =>
  new ImportError(
    "Could not read this workbook. Choose an unencrypted .xlsx file.",
  );
const tooLarge = () =>
  new ImportError("This workbook is too large. Export fewer dates or habits.");

// JSZip 3 exposes the stream at runtime but omits it from JSZipObject's
// declarations. Count bytes as they inflate, before allocating a full XML tree.
type StreamEntry = JSZip.JSZipObject & {
  internalStream(type: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array>;
};

function readXml(entry: JSZip.JSZipObject, budget: { remaining: number }) {
  return new Promise<Document>((resolve, reject) => {
    const decoder = new TextDecoder();
    let xml = "";
    const stream = (entry as StreamEntry).internalStream("uint8array");
    stream
      .on("data", (chunk) => {
        budget.remaining -= chunk.length;
        if (budget.remaining < 0) {
          stream.pause();
          reject(tooLarge());
          return;
        }
        xml += decoder.decode(chunk, { stream: true });
      })
      .on("error", reject)
      .on("end", () => {
        xml += decoder.decode();
        if (/<!DOCTYPE/i.test(xml)) return reject(invalid());
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        if (doc.querySelector("parsererror")) return reject(invalid());
        resolve(doc);
      })
      .resume();
  });
}

function elements(root: Document | Element, tag: string) {
  return Array.from(root.getElementsByTagNameNS("*", tag));
}

function cellValue(cell: Element, shared: string[]): Cell {
  const type = cell.getAttribute("t");
  if (type === "inlineStr") return cell.textContent?.trim() ?? "";
  const value =
    cell.getElementsByTagNameNS("*", "v")[0]?.textContent?.trim() ?? "";
  if (!value) return "";
  if (type === "s") {
    const text = shared[Number(value)];
    if (text === undefined) throw invalid();
    return text;
  }
  if (!type || type === "n") {
    const number = Number(value);
    if (!Number.isFinite(number)) throw invalid();
    return number;
  }
  return value;
}

function readRows(doc: Document, shared: string[]) {
  const rows: Cell[][] = [];
  for (const row of elements(doc, "row")) {
    const values: Cell[] = [];
    for (const cell of elements(row, "c")) {
      const ref = cell.getAttribute("r");
      let index = values.length;
      if (ref) {
        const match = /^([A-Z]+)\d+$/.exec(ref);
        if (!match) throw invalid();
        index = 0;
        for (const letter of match[1])
          index = index * 26 + letter.charCodeAt(0) - 64;
        index--;
      }
      if (index >= 128) throw tooLarge();
      values[index] = cellValue(cell, shared);
    }
    if (values.some((value) => value !== "")) rows.push(values);
  }
  return rows;
}

export async function readWorkbook(file: File): Promise<Sheet[]> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) throw invalid();
  if (file.size > 5 * MiB) throw tooLarge();
  try {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const budget = { remaining: 8 * MiB };
    const xml = async (path: string) => {
      const entry = zip.file(path);
      if (!entry) throw invalid();
      return readXml(entry, budget);
    };
    const book = await xml("xl/workbook.xml");
    const epoch = elements(book, "workbookPr")[0]?.getAttribute("date1904");
    const date1904 = epoch === "1" || epoch === "true";
    const rels = await xml("xl/_rels/workbook.xml.rels");
    const paths = new Map<string, string>();
    for (const rel of elements(rels, "Relationship")) {
      if (rel.getAttribute("TargetMode") === "External") continue;
      const path = rel.getAttribute("Target")?.replace(/^\/xl\//, "");
      if (path?.startsWith("worksheets/"))
        paths.set(rel.getAttribute("Id")!, "xl/" + path);
    }
    const shared = zip.file("xl/sharedStrings.xml")
      ? elements(await xml("xl/sharedStrings.xml"), "si").map(
          (item) => item.textContent?.trim() ?? "",
        )
      : [];

    const sheets: Sheet[] = [];
    for (const sheet of elements(book, "sheet")) {
      if (
        sheet.hasAttribute("state") &&
        sheet.getAttribute("state") !== "visible"
      )
        continue;
      const id = sheet.getAttribute("r:id");
      const name = sheet.getAttribute("name");
      const path = id && paths.get(id);
      if (!path || !name) continue;
      const rows = readRows(await xml(path), shared);
      if (rows.length >= 2) sheets.push({ name, date1904, rows });
    }
    if (!sheets.length)
      throw new ImportError(
        "No visible sheet contains both a header and data rows.",
      );
    return sheets;
  } catch (error) {
    throw error instanceof ImportError ? error : invalid();
  }
}
