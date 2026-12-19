import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });

describe("ignore rules", () => {
  test("no tracked file matches an ignore rule", () => {
    expect(git("ls-files", "-ci", "--exclude-standard")).toBe("");
  });

  test.each([
    "scripts/__pycache__/controller.cpython-312.pyc",
    "state.sqlite3",
    "state.sqlite3-wal",
    "state.sqlite3-shm",
    ".agents/scratch/notes.md",
    ".agents/sessions/notes.md",
    ".agents/artifacts/report.html",
  ])("ignores local script state: %s", (path) => {
    expect(git("check-ignore", "--no-index", path).trim()).toBe(path);
  });
});
