import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowStep } from "cloudflare:workers";
import type { runAuditPhases } from "./siteAuditWorkflowPhases";

const mocks = vi.hoisted(() => ({
  runAuditPhases: vi.fn<typeof runAuditPhases>(),
  settle: vi.fn(),
  release: vi.fn(),
  failAudit: vi.fn(),
  runLighthousePages: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ WorkflowEntrypoint: vi.fn() }));
vi.mock("@/db", () => ({ withPgClient: (fn: () => unknown) => fn() }));
vi.mock("@/server/workflows/pgStep", () => ({
  pgStep: (
    _step: unknown,
    _name: string,
    _config: unknown,
    fn: () => unknown,
  ) => fn(),
}));
vi.mock("@/server/workflows/siteAuditWorkflowPhases", () => ({
  runAuditPhases: mocks.runAuditPhases,
}));
vi.mock("@/server/workflows/lighthousePagesRun", () => ({
  runLighthousePages: mocks.runLighthousePages,
}));
vi.mock("@/server/billing/charge", () => ({
  settle: mocks.settle,
  release: mocks.release,
}));
vi.mock("@/server/features/audit/repositories/AuditRepository", () => ({
  AuditRepository: {
    getAuditForWorkflow: vi.fn().mockResolvedValue({
      projectId: "project",
      status: "running",
      currentPhase: "crawling",
    }),
    failAudit: mocks.failAudit,
  },
}));
vi.mock("@/server/workflows/siteAuditStart", () => ({
  resolveAuditStart: async (input: object) => ({ ...input, access: null }),
}));
vi.mock("@/server/features/audit/services/CrawlerCredentialService", () => ({
  CrawlerCredentialService: { openCrawlerAccess: vi.fn() },
}));
vi.mock("@/server/lib/posthog", () => ({
  captureServerError: vi.fn(),
  captureServerEvent: vi.fn(),
}));

import { SiteAuditWorkflow } from "./SiteAuditWorkflow";
import { renderUsageCredits } from "@/shared/prices";

const reservation = {
  action: "auditRendering",
  label: "Rendered audit",
  creditFeature: "site_audit" as const,
  credits: 350,
  holds: [
    { lockId: "lock", featureId: "usage_credits" as const, credits: 350 },
  ],
  x402: false,
};
const step = {
  do: (_name: string, _config: unknown, fn: () => unknown) => fn(),
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only step.do is reached; pgStep is mocked
} as unknown as WorkflowStep;

function run() {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the mocked base class does not inspect Worker constructor context
  const workflow = new SiteAuditWorkflow({} as ExecutionContext, {} as Env);
  return workflow.run(
    {
      instanceId: "audit",
      timestamp: new Date(),
      payload: {
        auditId: "audit",
        billingCustomer: {
          userId: "user",
          userEmail: "user@example.com",
          organizationId: "org",
        },
        projectId: "project",
        startUrl: "https://example.com/",
        config: { maxPages: 100, lighthouseStrategy: "none" },
        renderReservation: reservation,
      },
    },
    step,
  );
}

describe("rendered audit settlement", () => {
  beforeEach(() => {
    mocks.runAuditPhases.mockImplementation(async (_step, params) => {
      params.renderUsage.usd += 0.0024;
    });
  });

  it("settles the hold once with what the audit rendered", async () => {
    await run();
    expect(mocks.settle).toHaveBeenCalledTimes(1);
    expect(mocks.settle).toHaveBeenCalledWith(expect.anything(), reservation, {
      credits: renderUsageCredits({ usd: 0.0024 }),
    });
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it("refunds the whole hold when the audit fails", async () => {
    mocks.runAuditPhases.mockImplementation(async (_step, params) => {
      params.renderUsage.usd += 0.0015;
      throw new Error("crawl failed");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(run()).rejects.toThrow("crawl failed");
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledWith(expect.anything(), reservation);
    expect(mocks.settle).not.toHaveBeenCalled();
  });

  it("does not mark a completed audit failed when settlement fails", async () => {
    mocks.settle.mockRejectedValue(new Error("settle step timed out"));
    await expect(run()).rejects.toThrow("settle step timed out");
    expect(mocks.settle).toHaveBeenCalledTimes(1);
    expect(mocks.failAudit).not.toHaveBeenCalled();
  });
});

it("runs chosen Lighthouse pages without the crawl or any charge", async () => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the mocked base class does not inspect Worker constructor context
  const workflow = new SiteAuditWorkflow({} as ExecutionContext, {} as Env);
  const payload = {
    kind: "lighthouse-pages" as const,
    auditId: "audit",
    projectId: "project",
    pageIds: ["page"],
    base: { completed: 20, failed: 0 },
  };
  await workflow.run(
    { instanceId: "audit-lighthouse-22", timestamp: new Date(), payload },
    step,
  );
  expect(mocks.runLighthousePages).toHaveBeenCalledWith(
    expect.anything(),
    payload,
  );
  expect(mocks.runAuditPhases).not.toHaveBeenCalled();
  expect(mocks.settle).not.toHaveBeenCalled();
  expect(mocks.release).not.toHaveBeenCalled();
});
