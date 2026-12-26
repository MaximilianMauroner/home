// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import JSZip from "jszip";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import SpotifyStats from "../src/components/tools/SpotifyStats";

let root: Root;
const input = (id: string) => document.querySelector<HTMLInputElement>(id)!;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 2, 1, 0, 1));
  root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => root.render(createElement(SpotifyStats)));
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function interact(action: () => void) {
  await act(async () => action());
  await act(async () => { await vi.runAllTimersAsync(); });
}

async function upload(...timestamps: string[]) {
  const plays = timestamps.map((ts, i) => ({
    ts,
    skipped: false,
    ms_played: 20000,
    spotify_track_uri: `spotify:track:${i}`,
    master_metadata_track_name: `Song ${i}`,
  }));
  const zip = new JSZip().file("Streaming_History_Audio.json", JSON.stringify(plays));
  vi.spyOn(zip.files["Streaming_History_Audio.json"], "async").mockResolvedValue(JSON.stringify(plays));
  vi.spyOn(JSZip.prototype, "loadAsync").mockResolvedValue(zip);
  const file = input("#spotify-data-export");
  Object.defineProperty(file, "files", { value: [new File([], "history.zip")] });
  await interact(() => { file.dispatchEvent(new Event("change", { bubbles: true })); });
}

async function applyDay(day: string) {
  await interact(() => input("#spotify-timeframe-custom").click());
  for (const id of ["#spotify-start-date", "#spotify-end-date"]) {
    const field = input(id);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, day);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  const apply = Array.from(document.querySelectorAll("button")).find(
    (button) => button.textContent === "Apply Range",
  )!;
  await interact(() => apply.click());
}

test("older archives can switch from an empty year to All Time", async () => {
  await upload("2022-01-01T14:00:00Z");
  expect(document.body.textContent).not.toContain("Song 0");
  expect(document.body.textContent).toContain("Reset");
  const preset = input("#spotify-timeframe");
  await interact(() => {
    preset.value = "all";
    preset.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(document.body.textContent).toContain("Song 0");
});

test("one Apply uses the chosen day and switching back restores the preset", async () => {
  await upload(new Date(2025, 11, 1).toISOString(), new Date(2025, 11, 2).toISOString());
  await applyDay("2025-12-01");
  expect(document.body.textContent).toContain("Song 0");
  expect(document.body.textContent).not.toContain("Song 1");
  await interact(() => input("#spotify-timeframe-preset").click());
  expect(document.body.textContent).toContain("Song 1");
});

test.each([
  "2025-12-01",
  "2025-03-30", // European spring and autumn transitions
  "2025-10-26",
  "2025-03-09", // US spring and autumn transitions
  "2025-11-02",
])("includes exactly the local calendar day %s", async (day) => {
  const [year, month, date] = day.split("-").map(Number);
  const midnight = new Date(year, month - 1, date);
  const next = new Date(year, month - 1, date + 1);
  await upload(
    new Date(midnight.getTime() - 1).toISOString(),
    midnight.toISOString(),
    new Date(year, month - 1, date, 14).toISOString(),
    new Date(next.getTime() - 1).toISOString(),
    next.toISOString(),
  );
  await applyDay(day);
  expect(document.body.textContent?.match(/Song \d/g)).toEqual([
    "Song 1", "Song 2", "Song 3",
  ]);
});

test.each([0, 23])("defaults to the local date at hour %i", async (hour) => {
  vi.setSystemTime(new Date(2026, 2, 1, hour, 30));
  act(() => root.render(createElement(SpotifyStats, { key: hour })));
  await upload("2025-12-01T14:00:00Z");
  await interact(() => input("#spotify-timeframe-custom").click());
  expect(input("#spotify-start-date").value).toBe("2025-03-01");
  expect(input("#spotify-end-date").value).toBe("2026-03-01");
});

test("year preset includes the whole first local day", async () => {
  await upload(
    new Date(2025, 1, 28, 23, 59).toISOString(),
    new Date(2025, 2, 1, 0, 0).toISOString(),
  );
  expect(document.body.textContent).not.toContain("Song 0");
  expect(document.body.textContent).toContain("Song 1");
});
