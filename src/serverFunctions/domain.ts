import { createServerFn } from "@tanstack/react-start";
import { requireProjectContext } from "@/serverFunctions/middleware";
import {
  domainOverviewSchema,
  domainKeywordSuggestionsSchema,
  domainKeywordsPageRequestSchema,
  domainPagesPageRequestSchema,
} from "@/types/schemas/domain";
import { DomainService } from "@/server/features/domain/services/DomainService";
import { recordResearchStep } from "@/server/features/activation/researchActivation";
import { resolveLabsMarket } from "@/shared/keyword-locations";
import { savedResult } from "@/server/features/saved-results/savedResult";
import { overviewRequestKey } from "@/server/features/domain/services/DomainService";
import { keywordsPageKey } from "@/server/features/domain/services/domainKeywordsPage";
import { pagesPageKey } from "@/server/features/domain/services/domainPagesPage";
import { parseResearchTargetOrThrow } from "@/server/lib/domainUtils";
import {
  getDomainOverviewReport,
  saveDomainOverviewReport,
} from "@/server/features/domain/services/domainOverviewReport";

function shouldUseDomainE2eFixtures() {
  return import.meta.env.VITE_E2E_DOMAIN_FIXTURES === "1";
}

async function getDomainE2eFixtures() {
  return import("../../tests/fixtures/domain-overview-fixtures");
}

export const getDomainOverview = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(domainOverviewSchema)
  .handler(async ({ data, context }) => {
    const input = {
      ...data,
      ...resolveLabsMarket(data, context.project),
      projectId: context.projectId,
    };
    if (shouldUseDomainE2eFixtures()) {
      const fixtures = await getDomainE2eFixtures();
      return fixtures.getFixtureOverview(input.domain);
    }

    const target = parseResearchTargetOrThrow(input.domain, input.scope);
    const saved = await savedResult({
      kind: "overview",
      context,
      target: target.hostname,
      // One entry per hostname: every scope shares the overview.
      request: await overviewRequestKey({
        organizationId: context.organizationId,
        projectId: context.projectId,
        domain: target.hostname,
        locationCode: input.locationCode,
        languageCode: input.languageCode,
      }),
      market: input,
      fetch: () => DomainService.getOverview(input, context),
      // A domain with no data now may have it later: fetch again next time.
      keep: (result) => result.hasData,
    });
    const overview = {
      ...saved,
      scope: target.scope,
      displayTarget: target.display,
    };
    await recordResearchStep(context.projectId, "competitor");
    return overview;
  });

export const getDomainKeywordSuggestions = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(domainKeywordSuggestionsSchema)
  .handler(async ({ data, context }) =>
    DomainService.getSuggestedKeywords(
      {
        ...data,
        ...resolveLabsMarket(data, context.project),
        organizationId: context.organizationId,
        projectId: context.projectId,
      },
      context,
    ),
  );

export const getDomainKeywordsPage = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(domainKeywordsPageRequestSchema)
  .handler(async ({ data, context }) => {
    const input = {
      ...data,
      ...resolveLabsMarket(data, context.project),
      projectId: context.projectId,
    };
    if (shouldUseDomainE2eFixtures()) {
      const fixtures = await getDomainE2eFixtures();
      return fixtures.getFixtureKeywordsPage(input);
    }

    return savedResult({
      kind: "keywords",
      context,
      target: input.domain,
      request: await keywordsPageKey(input, context.organizationId),
      market: input,
      fetch: () => DomainService.getKeywordsPage(input, context),
    });
  });

export const getDomainPagesPage = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(domainPagesPageRequestSchema)
  .handler(async ({ data, context }) => {
    const input = {
      ...data,
      ...resolveLabsMarket(data, context.project),
      projectId: context.projectId,
    };
    if (shouldUseDomainE2eFixtures()) {
      const fixtures = await getDomainE2eFixtures();
      return fixtures.getFixturePagesPage(input);
    }

    return savedResult({
      kind: "pages",
      context,
      target: input.domain,
      request: await pagesPageKey(input, context.organizationId),
      fetch: () => DomainService.getPagesPage(input, context),
    });
  });

/** The Domain Overview report: saved results only, nothing is billed. */
export const getDomainOverviewReportDocument = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(domainOverviewSchema)
  .handler(({ data, context }) =>
    getDomainOverviewReport({
      organizationId: context.organizationId,
      projectId: context.projectId,
      domain: data.domain,
      ...resolveLabsMarket(data, context.project),
    }),
  );

/**
 * The report behind the Domain Overview report's Share dialog: the report
 * saved to the Reports page (again, if it was saved before).
 */
export const prepareDomainOverviewShare = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(domainOverviewSchema)
  .handler(({ data, context }) =>
    saveDomainOverviewReport({
      organizationId: context.organizationId,
      projectId: context.projectId,
      userId: context.userId,
      domain: data.domain,
      ...resolveLabsMarket(data, context.project),
    }),
  );
