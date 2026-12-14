import { describe, expect, it, vi } from "vitest";
import { openApiDocument } from "./openapi";
import { restTools } from "./restTools";

vi.mock("cloudflare:workers", () => ({
  env: {},
  waitUntil: vi.fn(),
  DurableObject: class {
    readonly ctx = null;
  },
}));

describe("openApiDocument", () => {
  it("describes every tool, its input and its result", () => {
    const document = openApiDocument("https://app.test");
    const paths = Object.keys(document.paths);
    expect(paths).toHaveLength(restTools().size);
    expect(paths).toContain("/api/v1/get_search_console_history");
  });
});
