// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import ReadwiseTagsMapper from "../src/components/tools/ReadwiseTagsMapper/ReadwiseTagsMapper";
import { getDocumentPage } from "../src/components/tools/ReadwiseTagsMapper/utils/readwise";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("continues each filter pair independently and skips finished pairs", async () => {
  const calls: string[][] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const params = new URL(url).searchParams;
    const location = params.get("location")!;
    const category = params.get("category")!;
    const cursor = params.get("pageCursor") ?? "";
    calls.push([location, category, cursor]);
    const nextPageCursor = !cursor && location === "later" ? category + "+/=" : null;
    return Response.json({ count: 0, results: [], nextPageCursor });
  });
  const locations = ["archive", "later"];
  const categories = ["article", "pdf"];
  const first = await getDocumentPage("test", locations, categories);
  expect(first.nextPageCursor).toBeTruthy();
  expect(calls).toHaveLength(4);
  const last = await getDocumentPage("test", locations, categories, first.nextPageCursor);
  expect(calls.slice(4)).toEqual([
    ["later", "article", "article+/="],
    ["later", "pdf", "pdf+/="],
  ]);
  expect(last.nextPageCursor).toBeNull();
});

test("single filter pages still use the original opaque cursor", async () => {
  vi.stubGlobal("fetch", async (url: string) => {
    expect(new URL(url).searchParams.get("pageCursor")).toBe("previous");
    return Response.json({ count: 0, results: [], nextPageCursor: "next" });
  });
  expect((await getDocumentPage("test", [], [], "previous")).nextPageCursor).toBe("next");
});

test("single fetch replaces existing tags when changing documents", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async (url: string | URL) => {
    if (String(url).endsWith("/session")) return Response.json({ authenticated: true });
    const id = String(url).split("/").pop()!;
    return Response.json({ doc: { id, tags: { [id + "-tag"]: {} } }, tags: ["suggested"] });
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(ReadwiseTagsMapper)));
    act(() => container.querySelector<HTMLInputElement>('#readwise-mode-single')!.click());
    const field = container.querySelector<HTMLInputElement>("#readwise-document-id")!;
    for (const id of ["first", "second"]) {
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, id);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const fetchButton = Array.from(container.querySelectorAll("button")).find(
        (button) => button.textContent === "Fetch document",
      )!;
      await act(async () => fetchButton.click());
      expect(container.textContent).toContain("suggested");
      expect(container.textContent).toContain(id + "-tag");
    }
    expect(container.textContent).not.toContain("first-tag");
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
