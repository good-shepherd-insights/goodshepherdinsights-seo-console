/* eslint-disable max-lines -- the action plan's rules live in one service */
import { sortBy } from "remeda";
import type { EnsuredProject } from "@/middleware/ensure-user/types";
import { z } from "zod";
import { ActionPlanRepository } from "@/server/features/action-plan/ActionPlanRepository";
import { AiVisibilityRepository } from "@/server/features/ai-visibility/repositories/AiVisibilityRepository";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { Ga4Service } from "@/server/features/ga4/services/Ga4Service";
import { GscService } from "@/server/features/gsc/services/GscService";
import { KeywordResearchRepository } from "@/server/features/keywords/repositories/KeywordResearchRepository";
import { LocalSeoService } from "@/server/features/local-seo/services/LocalSeoService";
import { ProjectContextRepository } from "@/server/features/project-context/repositories/ProjectContextRepository";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import { AuditStatus } from "@/shared/audit-status";
import { LOCATIONS } from "@/shared/keyword-locations";
import { safeHostname } from "@/shared/safe-url";
import type {
  ActionPlan,
  ActionPlanLater,
  ActionPlanSource,
  ActionPlanStanding,
  ActionPlanStep,
} from "@/shared/action-plan";

/*
 * The Action plan is built from what the project already has: its Context
 * answers and the latest saved result of each tool. Search Console is read
 * from Google, which is free. Nothing here calls a paid provider or bills.
 *
 * Text marks the numbers to stress with **double asterisks**.
 */

const STEP_LIMIT = 6;
const THIN_WORDS = 200;

const hostKey = (domain: string) =>
  (safeHostname(`https://${domain.trim()}`) ?? domain)
    .toLowerCase()
    .replace(/^www\./, "");

const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

const pathOf = (url: string) => {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
};

type Project = Pick<EnsuredProject, "id" | "name" | "domain" | "locationCode">;

// oxlint-disable-next-line complexity, max-lines-per-function -- one pass builds every plan step from the same fetched sources
async function buildPlan(project: Project): Promise<ActionPlan> {
  const [sections, competitors, audit, gsc, local, backlinks, ai, ga4] =
    await Promise.all([
      ProjectContextRepository.listSections(project.id),
      ProjectContextRepository.listCompetitors(project.id),
      readAudit(project),
      readSearchConsole(project),
      readLocal(project.id),
      readBacklinks(project),
      readAi(project.id),
      Ga4Service.getConnection(project.id).catch(() => null),
    ]);

  const section = (key: string) =>
    sections.find((entry) => entry.key === key)?.content.trim() ?? "";
  const goals = section("current_goal")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const competitorNames = competitors.map(
    (competitor) => competitor.name?.trim() || competitor.domain,
  );
  const goalSet = new Set(goals);

  const standing: ActionPlanStanding[] = [];
  const steps: (ActionPlanStep & { priority: number })[] = [];
  const later: ActionPlanLater[] = [];
  const sources: ActionPlanSource[] = [];

  const contextDate = sortBy(sections, [(entry) => entry.updatedAt, "desc"])[0]
    ?.updatedAt;
  sources.push({
    label: "Your Getting Started answers",
    detail: day(contextDate),
  });

  // Google Maps and reviews, from the latest Local SEO check.
  if (local) {
    const source = `Local SEO · ${day(local.completedAt)}`;
    const leader = local.leader;
    standing.push({
      key: "maps",
      label: "Google Maps",
      status:
        leader && leader.top3 > local.ownTop3 * 1.5
          ? "room"
          : local.ownTop3 >= local.points / 2
            ? "close"
            : "opportunity",
      text:
        `You show in the top 3 at **${local.ownTop3} of ${local.points}** spots around your business for “${local.keyword}”.` +
        (leader ? ` ${leader.title} does at ${leader.top3}.` : ""),
      source,
    });
    if (local.ownReviews !== null) {
      const rivals = local.rivals.filter((rival) => rival.reviews !== null);
      const most = Math.max(0, ...rivals.map((rival) => rival.reviews ?? 0));
      standing.push({
        key: "reviews",
        label: "Reviews",
        status: most > local.ownReviews * 2 ? "room" : "close",
        text:
          `You have **${local.ownReviews}** Google reviews${local.ownRating ? ` at ${local.ownRating} stars` : ""}.` +
          (rivals.length
            ? ` ${rivals
                .slice(0, 2)
                .map((rival) => `${rival.title} has ${rival.reviews}`)
                .join(" and ")}.`
            : ""),
        source,
      });
      if (most > local.ownReviews * 2) {
        steps.push({
          key: "reviews",
          priority: goalSet.has("Grow in my local area") ? 15 : 25,
          title: "Ask recent customers for a Google review",
          why: `Google says more reviews and positive ratings can help a business’s local ranking. You have **${local.ownReviews}** reviews. The businesses that show most on Google Maps near you have ${rivals
            .slice(0, 2)
            .map((rival) => rival.reviews)
            .join(" and ")}.`,
          change: `A steady flow of new reviews helps you climb on Google Maps around your business, where you now reach the top 3 at ${local.ownTop3} of ${local.points} spots.`,
          who: "You. Send the request to each customer after the job is done.",
          detail: null,
          link: { tool: "local-seo", label: "Open in Local SEO" },
          ask: "Write a short review request I can send customers",
          track: "Local SEO",
          source,
          reference: {
            label: "Google: how local ranking works",
            url: "https://support.google.com/business/answer/7091",
          },
        });
      }
    }
    sources.push({
      label: "Local SEO",
      detail: `${plural(local.points, "spot")} · ${plural(local.keywords, "search", "searches")} · ${day(local.completedAt)}`,
    });
  }

  // Google search, from Search Console.
  if (gsc) {
    const source = `Search Console · ${day(gsc.startDate)} to ${day(gsc.endDate)}`;
    standing.push({
      key: "search",
      label: "Google search",
      status: gsc.position !== null && gsc.position <= 20 ? "close" : "room",
      text: `You were shown **${gsc.impressions.toLocaleString("en-US")}** times and clicked **${gsc.clicks.toLocaleString("en-US")}** times in the last 28 days.${gsc.position !== null ? ` Your average position was ${gsc.position.toFixed(1)}.` : ""}`,
      source,
    });
    const target = gsc.nearPageOne;
    if (target) {
      steps.push({
        key: `page_one:${target.query}`,
        priority: goalSet.has("Rank for specific keywords") ? 15 : 30,
        title: `Get “${target.query}” onto page 1`,
        why: `This search showed your site **${target.impressions.toLocaleString("en-US")}** times in 28 days, at an average position of **${target.position.toFixed(1)}**, just past page 1. It brought ${plural(target.clicks, "click")}.`,
        change:
          "A page that answers this search plainly, with the words people search for in its title and headings, gives Google a clear match. Page 1 is where searchers look.",
        who: "SAM drafts the changes. You read them and publish them.",
        detail: null,
        link: {
          tool: "search-performance",
          label: "Open in Search performance",
        },
        ask: `Draft changes to get “${target.query}” onto page 1`,
        track: "Rank tracking",
        source,
        reference: null,
      });
    }
    sources.push({
      label: "Search Console",
      detail: `${day(gsc.startDate)} to ${day(gsc.endDate)}`,
    });
  } else {
    later.push({
      key: "connect_gsc",
      title: "Connect Search Console",
      text: "Your next plan can then use the Google searches that already show your site.",
      link: { tool: "integrations", label: "Connect" },
    });
  }

  // Your website, from the latest site audit.
  if (audit) {
    const source = `Site audit · ${plural(audit.pagesCrawled, "page")} · ${day(audit.completedAt)}`;
    const problems = [
      audit.broken.length
        ? `Google can’t open **${audit.broken.length}** of your pages`
        : null,
      audit.duplicateTitlePages
        ? `**${audit.duplicateTitlePages}** pages share a title with another page`
        : null,
    ].filter(Boolean);
    standing.push({
      key: "website",
      label: "Your website",
      status: problems.length ? "fix" : "close",
      text: problems.length
        ? `${problems.join(", and ")}.`
        : "No broken pages or repeated titles were found.",
      source,
    });
    if (audit.broken.length) {
      steps.push({
        key: "broken_pages",
        priority: 10,
        title: `Fix the ${audit.broken.length === 1 ? "page" : `${audit.broken.length} pages`} Google can’t open`,
        why: `${audit.broken.length === 1 ? "This page returns" : "These pages return"} an error instead of the page.${audit.linkedFrom ? ` ${plural(audit.linkedFrom, "page")} on your site link to ${audit.broken.length === 1 ? "it" : "them"}, so visitors who click hit a dead end.` : ""} Google drops pages it can’t open.`,
        change:
          "Google can list these pages again, and visitors who click get your page instead of an error.",
        who: "Your web person. Share the links below with them.",
        detail: audit.broken
          .slice(0, 4)
          .map(
            (page) =>
              `${pathOf(page.url)}${page.status ? ` (error ${page.status})` : ""}`,
          )
          .join(" · "),
        link: { tool: "audit", label: "Open in Site audit" },
        ask: "How do I fix the pages Google can’t open?",
        track: "Site health",
        source,
        reference: null,
      });
    }
    if (audit.duplicateTitlePages >= 2) {
      steps.push({
        key: "titles",
        priority: 40,
        title: "Give each page its own title",
        why: `**${audit.duplicateTitlePages}** pages share a title with another page${audit.sampleTitle ? `, such as “${audit.sampleTitle}”` : ""}. Google can’t tell them apart, and searchers can’t tell what each page offers.`,
        change:
          "Each page can show up for its own service, and your search results say what the page is about.",
        who: "SAM writes the titles. You or your web person paste them in.",
        detail: null,
        link: { tool: "audit", label: "See the pages" },
        ask: "Write a unique title for each page that shares one",
        track: "Site health",
        source,
        reference: null,
      });
    }
    if (audit.thin.length) {
      later.push({
        key: "thin_pages",
        title: `Add more words to ${plural(audit.thin.length, "thin page")}`,
        text: `${audit.thin
          .slice(0, 3)
          .map((page) => page.title || pathOf(page.url))
          .join(
            ", ",
          )}${audit.thin.length > 3 ? " and others" : ""} have under ${THIN_WORDS} words each.`,
        link: { tool: "audit", label: "See the pages" },
      });
    }
    if (audit.imagesMissingAlt) {
      later.push({
        key: "alt_text",
        title: "Describe your photos",
        text: `${plural(audit.imagesMissingAlt, "image")} have no description (alt text), so Google and screen readers can’t tell what they show.`,
        link: { tool: "audit", label: "See the images" },
      });
    }
    sources.push({
      label: "Site audit",
      detail: `${plural(audit.pagesCrawled, "page")} · ${day(audit.completedAt)}`,
    });
  }

  // Sites that link to you, from Backlinks.
  if (backlinks) {
    const source = `Backlinks · ${day(backlinks.fetchedAt)}`;
    const rivals = backlinks.rivals;
    const fewest = rivals.length
      ? Math.min(...rivals.map((rival) => rival.referringDomains))
      : null;
    const most = rivals.length
      ? Math.max(...rivals.map((rival) => rival.referringDomains))
      : null;
    const roomToGrow = fewest !== null && backlinks.own < fewest;
    standing.push({
      key: "links",
      label: "Sites that link to you",
      status: fewest === null ? "opportunity" : roomToGrow ? "room" : "close",
      text:
        `**${backlinks.own.toLocaleString("en-US")}** websites link to yours.` +
        (fewest !== null && most !== null
          ? rivals.length === 1
            ? ` ${rivals[0].domain} has ${most.toLocaleString("en-US")}.`
            : ` Your competitors have between ${fewest.toLocaleString("en-US")} and ${most.toLocaleString("en-US")}.`
          : ""),
      source,
    });
    if (roomToGrow) {
      steps.push({
        key: "links",
        priority: 50,
        title: "Get listed where your competitors are",
        why: `**${backlinks.own}** websites link to yours, and your competitors have between ${fewest} and ${most}. Local directories, suppliers and neighborhood guides often list businesses on request.`,
        change:
          "Google counts the websites that link to a business when it ranks results. Each listing is also one more place customers can find you.",
        who: "You. Each site has its own form or contact.",
        detail: null,
        link: { tool: "backlinks", label: "Open in Backlinks" },
        ask: "Which sites link to my competitors but not to me?",
        track: "Backlinks",
        source,
        reference: null,
      });
    }
    sources.push({
      label: "Backlinks",
      detail: `${rivals.length ? `You and ${plural(rivals.length, "competitor")}` : "Your site"} · ${day(backlinks.fetchedAt)}`,
    });
  }

  // AI answers, from the latest AI visibility run.
  if (ai) {
    const source = `AI visibility · ${plural(ai.answers, "answer")} · ${day(ai.completedAt)}`;
    standing.push({
      key: "ai",
      label: "AI answers",
      status:
        ai.ownAnswers === 0
          ? "opportunity"
          : ai.ownAnswers * 2 < ai.answers
            ? "opportunity"
            : "close",
      text:
        `You were named in **${ai.ownAnswers} of ${ai.answers}** answers we track.` +
        (ai.leaders.length
          ? ` The answers named ${ai.leaders.join(" and ")} most.`
          : ""),
      source,
    });
    if (ai.ownAnswers * 2 < ai.answers) {
      steps.push({
        key: "ai",
        priority: goalSet.has("Show up in AI answers") ? 15 : 60,
        title: "Show up when people ask AI about what you sell",
        why: `You were named in ${ai.ownAnswers} of ${ai.answers} AI answers we track.${ai.leaders.length ? ` ${ai.leaders.join(" and ")} ${ai.leaders.length === 1 ? "was" : "were"} named more.` : ""}`,
        change:
          "AI answers draw on pages and listings that name a business plainly. Getting onto the sources they cite puts you in front of people who ask.",
        who: "You, with notes SAM drafts for the sites the answers cite.",
        detail: null,
        link: { tool: "ai-visibility", label: "See the answers" },
        ask: "Which sources do AI answers cite for my prompts, and how do I get onto them?",
        track: "AI visibility",
        source,
        reference: null,
      });
    }
    sources.push({
      label: "AI visibility",
      detail: `${plural(ai.answers, "answer")} · ${day(ai.completedAt)}`,
    });
  }

  if (!ga4) {
    later.push({
      key: "connect_ga4",
      title: "Connect Google Analytics",
      text: "Your next plan can then count the calls and form fills that come from Google.",
      link: { tool: "integrations", label: "Connect" },
    });
  }

  const ordered = sortBy(steps, (step) => step.priority)
    .slice(0, STEP_LIMIT)
    .map(({ priority: _priority, ...step }) => step);
  const compared = competitorNames.length
    ? competitorNames
    : local?.leader
      ? [local.leader.title]
      : [];

  const area = local?.address
    ? local.address
    : project.locationCode !== null
      ? (LOCATIONS[project.locationCode] ?? null)
      : null;

  return {
    business: {
      name: project.name,
      domain: project.domain,
      goals,
      area,
      sells: section("business_overview"),
      apart: section("positioning"),
      competitors: competitorNames,
    },
    summary: [
      goals.length
        ? `You want to ${goals.map((goal) => goal.charAt(0).toLowerCase() + goal.slice(1)).join(" and ")}.`
        : null,
      compared.length
        ? `The plan measures your starting point next to ${compared.slice(0, 3).join(", ")}.`
        : null,
      ordered.length
        ? `The ${ordered.length === 1 ? "step" : `${ordered.length} steps`} below ${ordered.length === 1 ? "is" : "are"} in the order we expect to help you soonest.`
        : "Your saved results don’t point to a clear next step yet. Run the tools below, then update the plan.",
    ]
      .filter(Boolean)
      .join(" "),
    standing,
    steps: ordered,
    later,
    sources,
    contextUpdatedAt: contextDate ?? null,
    fetchedAt: new Date().toISOString(),
  };
}

async function readAudit(project: Project) {
  const hostname = project.domain ? hostKey(project.domain) : null;
  if (!hostname) return null;
  const audit = (await AuditRepository.getAuditsByProject(project.id)).find(
    (candidate) =>
      candidate.status === AuditStatus.Completed &&
      hostKey(candidate.startUrl.replace(/^https?:\/\//, "")) === hostname,
  );
  if (!audit) return null;
  const [issues, pages] = await Promise.all([
    ActionPlanRepository.listAuditIssues(audit.id, [
      "broken-page",
      "broken-internal-link",
      "duplicate-title",
    ]),
    ActionPlanRepository.listAuditPages(audit.id),
  ]);
  const details = (json: string | null) => {
    const parsed = z
      .object({
        statusCode: z.number().optional(),
        targetUrl: z.string().optional(),
      })
      .safeParse(json ? JSON.parse(json) : {});
    return parsed.success ? parsed.data : {};
  };
  const broken = issues
    .filter((issue) => issue.issueType === "broken-page")
    .map((issue) => ({
      url: issue.pageUrl,
      status: details(issue.detailsJson).statusCode ?? null,
    }));
  const brokenUrls = new Set(broken.map((page) => page.url));
  const linkedFrom = new Set(
    issues
      .filter(
        (issue) =>
          issue.issueType === "broken-internal-link" &&
          brokenUrls.has(details(issue.detailsJson).targetUrl ?? ""),
      )
      .map((issue) => issue.pageUrl),
  ).size;
  const duplicates = issues.filter(
    (issue) => issue.issueType === "duplicate-title",
  );
  const sampleTitle =
    pages.find((page) => page.url === duplicates[0]?.pageUrl)?.title ?? null;
  const thin = pages.filter(
    (page) =>
      page.statusCode === 200 &&
      page.isIndexable &&
      page.wordCount !== null &&
      page.wordCount < THIN_WORDS,
  );
  return {
    pagesCrawled: audit.pagesCrawled,
    completedAt: audit.completedAt ?? audit.startedAt,
    broken,
    linkedFrom,
    duplicateTitlePages: duplicates.length,
    sampleTitle,
    thin,
    imagesMissingAlt: pages.reduce(
      (total, page) => total + (page.imagesMissingAlt ?? 0),
      0,
    ),
  };
}

// Common words and generic web words: sharing one of these says nothing
// about the business.
const STOP_WORDS = new Set(
  "the and for you your with this that are how what from near best page information available site website online free info about get".split(
    " ",
  ),
);
const wordsOf = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(
    (word) => !STOP_WORDS.has(word),
  );

/** Words from the business's topics, saved keywords, name and domain. */
async function businessWords(project: Project) {
  const [topics, saved] = await Promise.all([
    AiVisibilityRepository.listResearchKeywords(project.id),
    KeywordResearchRepository.listSavedKeywordsByProject({
      projectId: project.id,
    }),
  ]);
  return new Set(
    wordsOf(
      [
        project.name,
        project.domain?.split(".")[0] ?? "",
        ...topics,
        ...saved.rows.map(({ row }) => row.keyword),
      ].join(" "),
    ),
  );
}

/**
 * Whether a Search Console query is something a person typed. Google also
 * reports its own snippet text ("No information is available for this
 * page."), which ends like a sentence.
 */
export const isTypedSearch = (query: string) => !/[.!?]$/.test(query.trim());

/** Drops page-one steps built for a query that isn't a typed search, as in plans saved before the check. */
export const withoutSnippetSteps = <S extends { key: string }>(steps: S[]) =>
  steps.filter(
    ({ key }) =>
      !key.startsWith("page_one:") ||
      isTypedSearch(key.slice("page_one:".length)),
  );

/** A search the plan may suggest: it shares a word with the business. */
export const relatesToBusiness = (query: string, words: Set<string>) =>
  wordsOf(query).some((word) => words.has(word));

async function readSearchConsole(project: Project) {
  const projectId = project.id;
  const connection = await GscService.getConnection(projectId).catch(
    () => null,
  );
  if (!connection) return null;
  try {
    const [totals, queries, words] = await Promise.all([
      GscService.getPerformance({ projectId, dateRange: "last_28_days" }),
      GscService.getPerformance({
        projectId,
        dateRange: "last_28_days",
        dimensions: ["query"],
        rowLimit: 1000,
      }),
      businessWords(project),
    ]);
    const total = totals.rows[0];
    // Just past page 1, with the most searches: the quickest search to move.
    const nearPageOne = sortBy(
      queries.rows.flatMap((row) => {
        const query = row.keys?.[0];
        // Searches unrelated to the business (e.g. Google's own snippet text) never become a step.
        return query &&
          isTypedSearch(query) &&
          relatesToBusiness(query, words) &&
          row.position !== undefined &&
          row.position > 8 &&
          row.position <= 20 &&
          row.impressions >= 50
          ? [{ query, ...row, position: row.position }]
          : [];
      }),
      [(row) => row.impressions, "desc"],
    )[0];
    return {
      startDate: totals.request.startDate,
      endDate: totals.request.endDate,
      impressions: total?.impressions ?? 0,
      clicks: total?.clicks ?? 0,
      position: total?.position ?? null,
      nearPageOne: nearPageOne ?? null,
    };
  } catch (error) {
    // A lapsed Google grant leaves Search Console out of this plan.
    console.error("action-plan.search-console failed:", error);
    return null;
  }
}

async function readLocal(projectId: string) {
  const latest = await DashboardToolRunService.getLatestLocalSeo(projectId);
  const first = latest?.keywords[0];
  if (!latest || !first) return null;
  const [detail, scan] = await Promise.all([
    LocalSeoService.getTracker(projectId, latest.trackerId),
    LocalSeoService.getScan(projectId, first.scanId),
  ]);
  const own = (result: { cid: string | null; placeId: string | null }) =>
    (detail.tracker.cid && result.cid === detail.tracker.cid) ||
    (detail.tracker.placeId && result.placeId === detail.tracker.placeId);
  const businesses = new Map<
    string,
    {
      title: string;
      top3: number;
      reviews: number | null;
      rating: number | null;
      own: boolean;
    }
  >();
  for (const result of scan.results) {
    const entry = businesses.get(result.id) ?? {
      title: result.title,
      top3: 0,
      reviews: result.reviews,
      rating: result.rating,
      own: Boolean(own(result)),
    };
    if (result.rank !== null && result.rank <= 3) entry.top3 += 1;
    businesses.set(result.id, entry);
  }
  const all = [...businesses.values()];
  const mine = all.find((business) => business.own);
  const rivals = sortBy(
    all.filter((business) => !business.own),
    [(business) => business.top3, "desc"],
  );
  return {
    keyword: first.keyword,
    keywords: latest.keywords.length,
    completedAt: latest.completedAt,
    address: latest.address,
    points: scan.points.length,
    ownTop3: mine?.top3 ?? 0,
    ownReviews: mine?.reviews ?? null,
    ownRating: mine?.rating ?? null,
    leader: rivals[0] && rivals[0].top3 > 0 ? rivals[0] : null,
    rivals: rivals.slice(0, 3),
  };
}

const backlinksSummary = z.object({
  displayTarget: z.string(),
  fetchedAt: z.string(),
  summary: z.object({ referringDomains: z.number().nullable() }),
});

async function readBacklinks(project: Project) {
  if (!project.domain) return null;
  const [rows, competitors] = await Promise.all([
    SavedResultRepository.listByKind(project.id, "backlinks_overview"),
    ProjectContextRepository.listCompetitors(project.id),
  ]);
  const newest = new Map<string, z.infer<typeof backlinksSummary>>();
  for (const row of rows) {
    const parsed = backlinksSummary.safeParse(row.payload);
    if (!parsed.success) continue;
    const key = hostKey(parsed.data.displayTarget);
    if (!newest.has(key)) newest.set(key, parsed.data);
  }
  const own = newest.get(hostKey(project.domain));
  if (!own || own.summary.referringDomains === null) return null;
  const rivals = competitors.flatMap((competitor) => {
    const saved = newest.get(hostKey(competitor.domain));
    const count = saved?.summary.referringDomains;
    return typeof count === "number"
      ? [
          {
            domain: competitor.name?.trim() || competitor.domain,
            referringDomains: count,
          },
        ]
      : [];
  });
  return {
    own: own.summary.referringDomains,
    fetchedAt: own.fetchedAt,
    rivals,
  };
}

async function readAi(projectId: string) {
  const run = await ActionPlanRepository.getLatestAiRun(projectId);
  if (!run || run.observations.length === 0) return null;
  const ownAnswers = new Set(
    run.matches
      .filter((match) => match.own && (match.mentioned || match.cited))
      .map((match) => match.observationId),
  ).size;
  const counts = new Map<string, Set<string>>();
  for (const match of run.matches) {
    if (match.own || !match.mentioned) continue;
    const seen = counts.get(match.name) ?? new Set<string>();
    seen.add(match.observationId);
    counts.set(match.name, seen);
  }
  const leaders = sortBy(
    [...counts.entries()].filter(([, seen]) => seen.size > ownAnswers),
    [([, seen]) => seen.size, "desc"],
  )
    .slice(0, 2)
    .map(([name]) => name);
  return {
    answers: run.observations.length,
    ownAnswers,
    leaders,
    completedAt: run.completedAt,
  };
}

async function listDone(projectId: string) {
  return ActionPlanRepository.listDone(projectId);
}

export const ActionPlanService = {
  buildPlan,
  listDone,
  setDone: ActionPlanRepository.setDone,
};
