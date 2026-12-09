import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  packageManager: string;
  scripts: Record<string, string>;
};
const docs = ["AGENTS.md", "README.md", ".agents/skills/verify-home/SKILL.md"];

describe("documented commands", () => {
  test("package.json pins pnpm", () => {
    expect(pkg.packageManager).toMatch(/^pnpm@/);
  });

  test.each(docs)("%s uses pnpm and names only existing scripts", (path) => {
    const text = readFileSync(path, "utf8");
    expect(text).not.toMatch(/\b(bun|npm|yarn) run\b/);
    const scripts = [...text.matchAll(/`pnpm run ([\w:-]+)/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(pkg.scripts).toHaveProperty([script]);
  });

  test("scripts do not call bun", () => {
    for (const command of Object.values(pkg.scripts)) {
      expect(command).not.toMatch(/\bbun\b/);
    }
  });
});
