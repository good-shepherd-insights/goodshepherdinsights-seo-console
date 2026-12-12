import type { CreditFeature } from "@/shared/billing-credit-features";
import { prices, type PaidAction } from "@/shared/prices";
import { charge } from "@/server/billing/charge";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { DataforseoApiResponse } from "@/server/lib/dataforseo/envelope";
import { inDataforseoSlot } from "@/server/lib/dataforseo/request-slots";
import {
  fetchBusinessListingsSearch,
  fetchMyBusinessInfo,
  fetchQuestionsAnswers,
  postGoogleReviewsTask,
  postMyBusinessUpdatesTask,
} from "@/server/lib/dataforseo/business";
import {
  fetchBacklinksHistory,
  fetchBacklinksRows,
  fetchBacklinksSummary,
  fetchDomainPagesSummary,
  fetchReferringDomains,
} from "@/server/lib/dataforseo/backlinks";
import {
  fetchDomainRankOverview,
  fetchKeywordIdeas,
  fetchKeywordOverview,
  fetchKeywordSuggestions,
  fetchRankedKeywords,
  fetchRelatedKeywords,
  fetchRelevantPages,
  fetchSerpCompetitors,
} from "@/server/lib/dataforseo/labs";
import {
  fetchAdsKeywordIdeas,
  fetchAdsSearchVolume,
} from "@/server/lib/dataforseo/google-ads";
import {
  fetchLocalSerp,
  postLocalSerpTasks,
  postSerpTask,
  postRankCheckTasks,
} from "@/server/lib/dataforseo/serp";
import { fetchLighthouseResult } from "@/server/lib/dataforseo/lighthouse";
import { resolveGotoUrls } from "@/server/lib/dataforseo/appendix";
import {
  fetchLlmAggregatedMetrics,
  fetchLlmCrossAggregatedMetrics,
  fetchLlmMentionsSearch,
  fetchLlmResponse,
  fetchLlmTopPages,
} from "@/server/lib/dataforseo/ai";
import { fetchAiTrackingLiveAnswer } from "@/server/lib/dataforseo/ai-tracking";
import {
  keepAdsKeywords,
  keepDomainOverview,
  keepLabsKeywords,
  keepRankedKeywords,
  keepRelatedKeywords,
  keepSerpCompetitors,
  keepTopPages,
} from "@/server/features/history/keywordHistory";
import {
  keepBacklinkHistory,
  keepBacklinkPages,
  keepBacklinks,
  keepReferringDomains,
} from "@/server/features/history/backlinkHistory";
import {
  keepBusinessProfiles,
  keepBusinessQuestions,
} from "@/server/features/history/businessHistory";
import { keepLocalSerp } from "@/server/features/history/serpHistory";
import {
  keepAiCitedPages,
  keepAiMentionAnswers,
  keepAiMentions,
  keepAiResponse,
  keepCrossAiMentions,
} from "@/server/features/history/aiHistory";

/**
 * One paid DataForSEO call, charged at `action`'s price (see charge). Callers
 * can attribute the spend to their own feature with `creditFeature` in the
 * input (fetchers ignore it). `keep` saves the paid result to its history
 * table (features/history).
 */
function meter<I, T>(
  customer: BillingCustomerContext,
  fetcher: (input: I) => Promise<DataforseoApiResponse<T>>,
  action: PaidAction<NoInfer<I>>,
  keep?: (projectId: string, input: I, data: T) => Promise<void>,
): (input: I & { creditFeature?: CreditFeature }) => Promise<T> {
  return async (input) => {
    // Cap how many calls run at once per request (request-slots.ts), so a
    // settle always has a connection.
    const data = await charge(
      customer,
      action,
      input,
      () => inDataforseoSlot(() => fetcher(input)),
      { creditFeature: input.creditFeature },
    );
    // The result is paid for: a failed history write must not fail it.
    if (keep && customer.projectId)
      await keep(customer.projectId, input, data).catch((error: unknown) => {
        console.error("history.write failed:", error);
      });
    return data;
  };
}

/**
 * A batch of calls as one charge, resolving per call, in order. The batch is
 * held whole, and settles on the calls that succeeded. Batches skip the
 * request slots: the live ones run only in Workflows, and the batch a request
 * makes posts quick tasks.
 */
function meterBatch<I, T>(
  customer: BillingCustomerContext,
  fetcher: (input: I) => Promise<DataforseoApiResponse<T>>,
  action: PaidAction<readonly NoInfer<I>[]>,
  /** What the succeeded calls used; their provider cost by default. */
  used?: (inputs: I[]) => { credits: number },
) {
  return async (inputs: I[]): Promise<PromiseSettledResult<T>[]> => {
    if (inputs.length === 0) return [];
    return charge(customer, action, inputs, async () => {
      const settled = await Promise.allSettled(inputs.map(fetcher));
      let costUsd = 0;
      const succeeded: I[] = [];
      const data = settled.map((result, index) => {
        if (result.status === "rejected") return result;
        costUsd += result.value.billing.costUsd;
        succeeded.push(inputs[index]);
        return { status: "fulfilled" as const, value: result.value.data };
      });
      return { data, billing: used ? used(succeeded) : { costUsd } };
    });
  };
}

export function createDataforseoClient(customer: BillingCustomerContext) {
  return {
    business: {
      businessListings: meter(
        customer,
        fetchBusinessListingsSearch,
        prices.businessListings,
        keepBusinessProfiles,
      ),
      questionsAnswers: meter(
        customer,
        fetchQuestionsAnswers,
        prices.businessQuestions,
        keepBusinessQuestions,
      ),
      myBusinessInfo: meter(
        customer,
        fetchMyBusinessInfo,
        prices.businessInfo,
        keepBusinessProfiles,
      ),
      // task_post is where DataForSEO charges; collection runs unmetered
      // through fetchBusinessDataTaskResult (see index.ts).
      reviewsTaskPost: meter(
        customer,
        postGoogleReviewsTask,
        prices.businessReviews,
      ),
      updatesTaskPost: meter(
        customer,
        postMyBusinessUpdatesTask,
        prices.businessUpdates,
      ),
    },
    backlinks: {
      summary: meter(customer, fetchBacklinksSummary, prices.backlinksSummary),
      rows: meter(
        customer,
        fetchBacklinksRows,
        prices.backlinks,
        keepBacklinks,
      ),
      referringDomains: meter(
        customer,
        fetchReferringDomains,
        prices.referringDomains,
        keepReferringDomains,
      ),
      domainPages: meter(
        customer,
        fetchDomainPagesSummary,
        prices.backlinkPages,
        keepBacklinkPages,
      ),
      history: meter(
        customer,
        fetchBacklinksHistory,
        prices.backlinksHistory,
        keepBacklinkHistory,
      ),
    },
    keywords: {
      related: meter(
        customer,
        fetchRelatedKeywords,
        prices.relatedKeywords,
        keepRelatedKeywords,
      ),
      suggestions: meter(
        customer,
        fetchKeywordSuggestions,
        prices.keywordSuggestions,
        keepLabsKeywords,
      ),
      ideas: meter(
        customer,
        fetchKeywordIdeas,
        prices.keywordIdeas,
        keepLabsKeywords,
      ),
      // Google Ads endpoints for countries Labs doesn't support.
      adsIdeas: meter(
        customer,
        fetchAdsKeywordIdeas,
        prices.adsKeywordIdeas,
        keepAdsKeywords,
      ),
      adsSearchVolume: meter(
        customer,
        fetchAdsSearchVolume,
        prices.adsSearchVolume,
        keepAdsKeywords,
      ),
    },
    domain: {
      rankOverview: meter(
        customer,
        fetchDomainRankOverview,
        prices.domainOverview,
        keepDomainOverview,
      ),
      rankedKeywords: meter(
        customer,
        fetchRankedKeywords,
        prices.rankedKeywords,
        keepRankedKeywords,
      ),
      relevantPages: meter(
        customer,
        fetchRelevantPages,
        prices.topPages,
        keepTopPages,
      ),
    },
    serp: {
      // Posts each query's search as one charge. DataForSEO bills task_post,
      // collection is free.
      taskPostBatch: meterBatch(customer, postSerpTask, prices.serpSearches),
      // Posts up to 100 queued rank check tasks; one metered charge covers the
      // whole batch (DataForSEO bills task_post at post time, collection is
      // free).
      rankCheckTaskPost: meter(customer, postRankCheckTasks, prices.rankCheck),
      // Replaces a rank check's google.com/goto result URLs with the pages
      // they lead to; billed per request of up to 100 URLs.
      gotoUrls: meter(customer, resolveGotoUrls, prices.gotoUrls),
      local: meter(customer, fetchLocalSerp, prices.localSerp, keepLocalSerp),
      // Live Maps searches for a Local SEO check, one per grid point; one
      // credit hold covers the batch.
      localBatch: meterBatch(customer, fetchLocalSerp, prices.localSerps),
      // One queued Maps task per rank grid point; one metered charge covers
      // them all (DataForSEO bills task_post, collection is free).
      localTaskPost: meter(customer, postLocalSerpTasks, prices.localRankCheck),
    },
    labs: {
      // Callers (e.g. the keyword-metrics MCP tool) can attribute the spend to
      // their own feature by passing `creditFeature` in the input; defaults to
      // rank_tracking when omitted.
      keywordOverview: meter(
        customer,
        fetchKeywordOverview,
        prices.keywordOverview,
        keepLabsKeywords,
      ),
      serpCompetitors: meter(
        customer,
        fetchSerpCompetitors,
        prices.serpCompetitors,
        keepSerpCompetitors,
      ),
    },
    lighthouse: {
      live: meter(customer, fetchLighthouseResult, prices.lighthouse),
    },
    aiSearch: {
      mentionsSearch: meter(
        customer,
        fetchLlmMentionsSearch,
        prices.aiMentions,
        keepAiMentionAnswers,
      ),
      aggregatedMetrics: meter(
        customer,
        fetchLlmAggregatedMetrics,
        prices.aiMentionMetrics,
        keepAiMentions,
      ),
      topPages: meter(
        customer,
        fetchLlmTopPages,
        prices.aiCitedPages,
        keepAiCitedPages,
      ),
      crossAggregatedMetrics: meter(
        customer,
        fetchLlmCrossAggregatedMetrics,
        prices.aiCrossMentionMetrics,
        keepCrossAiMentions,
      ),
      llmResponse: meter(
        customer,
        fetchLlmResponse,
        prices.llmResponse,
        keepAiResponse,
      ),
      // A manual run's live answers, as one charge.
      trackingLiveBatch: meterBatch(
        customer,
        fetchAiTrackingLiveAnswer,
        prices.aiAnswers,
        // One price per answer, live or queued (prices.ts).
        (answered) => ({ credits: prices.aiAnswers.credits(answered) }),
      ),
    },
  } as const;
}
