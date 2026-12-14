import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAudit: vi.fn(),
  loaded: vi.fn(),
  tested: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  failUnfinished: vi.fn(),
  status: vi.fn(),
  start: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: { SITE_AUDIT_WORKFLOW: {} } }));
vi.mock("@/server/lib/r2", () => ({}));
vi.mock("@/server/features/audit/repositories/AuditRepository", () => ({
  AuditRepository: { getAuditForProject: mocks.getAudit },
}));
vi.mock("@/server/features/audit/repositories/lighthousePagesQueries", () => ({
  listLoadedPages: mocks.loaded,
  listTestedPageIds: mocks.tested,
  claimLighthouseRun: mocks.claim,
  releaseLighthouseRun: mocks.release,
  failUnfinishedLighthouseChecks: mocks.failUnfinished,
}));
vi.mock("@/server/lib/startWorkflow", () => ({
  readWorkflowStatus: mocks.status,
  isWorkflowActive: ({ status }: { status: string }) => status === "running",
  startWorkflow: mocks.start,
}));

import { LighthousePagesService } from "./LighthousePagesService";

const audit = {
  id: "audit-1",
  status: "completed",
  startUrl: "https://example.com/",
  lighthouseTotal: 20,
  lighthouseCompleted: 18,
  lighthouseFailed: 2,
};
const page = (id: string) => ({
  id,
  url: `https://example.com/${id}`,
  statusCode: 200,
  fetchClass: "ok",
});
const start = (pageIds: string[]) =>
  LighthousePagesService.start({
    auditId: "audit-1",
    projectId: "project-1",
    pageIds,
  });

describe("LighthousePagesService.start", () => {
  beforeEach(() => {
    mocks.getAudit.mockResolvedValue(audit);
    mocks.loaded.mockResolvedValue(["a", "b", "c"].map(page));
    mocks.tested.mockResolvedValue(["a"]);
    mocks.claim.mockResolvedValue(true);
  });

  it("claims two checks per new page and starts a run on those pages only", async () => {
    await expect(start(["a", "b", "c", "b"])).resolves.toEqual({ pages: 2 });

    expect(mocks.claim).toHaveBeenCalledWith("audit-1", 20, 24);
    expect(mocks.start).toHaveBeenCalledWith(
      {},
      {
        id: "audit-1-lighthouse-24",
        params: {
          kind: "lighthouse-pages",
          auditId: "audit-1",
          projectId: "project-1",
          pageIds: ["b", "c"],
          base: { completed: 18, failed: 2 },
        },
      },
      "lighthouse pages",
    );
  });

  it("refuses a page this audit did not load", async () => {
    await expect(start(["b", "elsewhere"])).rejects.toThrow(
      "Lighthouse can only test pages this audit loaded.",
    );
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("refuses pages past the 200-page limit, counting tested ones", async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `p${i}`);
    mocks.loaded.mockResolvedValue(ids.map(page));
    mocks.tested.mockResolvedValue(ids.slice(0, 2));

    await expect(start(ids.slice(2))).rejects.toThrow(
      "Your plan allows 200 pages per audit. 2 are already tested.",
    );
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("refuses while an earlier run is still going", async () => {
    mocks.getAudit.mockResolvedValue({ ...audit, lighthouseFailed: 0 });
    mocks.status.mockResolvedValue({ status: "running" });

    await expect(start(["b"])).rejects.toThrow("already running");
    expect(mocks.status).toHaveBeenCalledWith({}, "audit-1-lighthouse-20");
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("closes a run whose workflow is gone, then starts the new one", async () => {
    mocks.getAudit.mockResolvedValue({ ...audit, lighthouseFailed: 0 });
    mocks.status.mockResolvedValue("missing");

    await start(["b"]);
    expect(mocks.failUnfinished).toHaveBeenCalledWith("audit-1");
    expect(mocks.start).toHaveBeenCalled();
  });

  it("gives the claim back when the run can't start", async () => {
    mocks.start.mockRejectedValue(new Error("engine down"));

    await expect(start(["b"])).rejects.toThrow("engine down");
    expect(mocks.release).toHaveBeenCalledWith("audit-1", 22, 20);
  });
});
