import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { byDate, capturedAt, projectId } from "./history-columns";

// History of what is said about a site elsewhere: links, its Google Business
// Profile and AI answers. Same rules as ./history.schema.ts. Keep in step
// with ../history-offsite.schema.ts.

// Each backlink seen for a target, one row per link per fetch.
// first_seen and last_seen are DataForSEO's crawl dates.
export const backlinks = pgTable(
  "backlinks",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    urlFrom: text("url_from").notNull(),
    urlTo: text("url_to").notNull(),
    domainFrom: text("domain_from"),
    anchor: text("anchor"),
    dofollow: boolean("dofollow"),
    domainFromRank: integer("domain_from_rank"),
    pageFromRank: integer("page_from_rank"),
    spamScore: integer("spam_score"),
    firstSeen: text("first_seen"),
    lastSeen: text("last_seen"),
    lostDate: text("lost_date"),
    isLost: boolean("is_lost"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({
      columns: [t.projectId, t.target, t.urlFrom, t.urlTo, t.capturedAt],
    }),
    byDate("backlinks", t),
  ],
);

// Each domain linking to a target, one row per domain per fetch.
export const referringDomains = pgTable(
  "referring_domains",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    domain: text("domain").notNull(),
    backlinks: integer("backlinks"),
    rank: integer("rank"),
    spamScore: integer("spam_score"),
    firstSeen: text("first_seen"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.target, t.domain, t.capturedAt] }),
    byDate("referring_domains", t),
  ],
);

// A target's pages by the links they get, one row per page per fetch.
export const backlinkPages = pgTable(
  "backlink_pages",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    url: text("url").notNull(),
    capturedAt: capturedAt(),
    backlinks: integer("backlinks"),
    referringDomains: integer("referring_domains"),
    rank: integer("rank"),
    brokenBacklinks: integer("broken_backlinks"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.target, t.url, t.capturedAt] }),
    byDate("backlink_pages", t),
  ],
);

// A target's link profile per month, as DataForSEO reports it: one row per
// month, updated by later fetches (the current month is still moving).
export const backlinkHistory = pgTable(
  "backlink_history",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    month: text("month").notNull(),
    rank: integer("rank"),
    backlinks: integer("backlinks"),
    referringDomains: integer("referring_domains"),
    newBacklinks: integer("new_backlinks"),
    lostBacklinks: integer("lost_backlinks"),
    newReferringDomains: integer("new_referring_domains"),
    lostReferringDomains: integer("lost_referring_domains"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.target, t.month] }),
    byDate("backlink_history", t),
  ],
);

// A Google Business Profile as fetched.
export const businessProfileSnapshots = pgTable(
  "business_profile_snapshots",
  {
    projectId: projectId(),
    cid: text("cid").notNull(),
    capturedAt: capturedAt(),
    placeId: text("place_id"),
    title: text("title"),
    category: text("category"),
    rating: doublePrecision("rating"),
    reviewCount: integer("review_count"),
    isClaimed: boolean("is_claimed"),
    phone: text("phone"),
    website: text("website"),
    address: text("address"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.cid, t.capturedAt] }),
    byDate("business_profile_snapshots", t),
  ],
);

// Each question on a business profile, with its answer, per fetch.
export const businessQuestions = pgTable(
  "business_questions",
  {
    projectId: projectId(),
    questionId: text("question_id").notNull(),
    cid: text("cid"),
    question: text("question"),
    author: text("author"),
    askedAt: text("asked_at"),
    answer: text("answer"),
    answeredAt: text("answered_at"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.questionId, t.capturedAt] }),
    byDate("business_questions", t),
  ],
);

// Each post (update, offer, event) on a business profile, per fetch.
export const businessPosts = pgTable(
  "business_posts",
  {
    projectId: projectId(),
    postKey: text("post_key").notNull(),
    cid: text("cid"),
    postedAt: text("posted_at"),
    text: text("text"),
    url: text("url"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.postKey, t.capturedAt] }),
    byDate("business_posts", t),
  ],
);

// AI answer mentions of a brand or domain per AI platform, per fetch.
export const aiMentionSnapshots = pgTable(
  "ai_mention_snapshots",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    platform: text("platform").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    mentions: integer("mentions"),
    aiSearchVolume: integer("ai_search_volume"),
    impressions: integer("impressions"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.target,
        t.platform,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("ai_mention_snapshots", t),
  ],
);

// The pages AI answers cite for a brand or domain, per platform, per fetch.
export const aiCitedPages = pgTable(
  "ai_cited_pages",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    url: text("url").notNull(),
    platform: text("platform").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    mentions: integer("mentions"),
    aiSearchVolume: integer("ai_search_volume"),
    impressions: integer("impressions"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.target,
        t.url,
        t.platform,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("ai_cited_pages", t),
  ],
);

// Each AI answer that mentions a brand or domain, per fetch. source_urls is
// the answer's cited links, one per line.
export const aiMentions = pgTable(
  "ai_mentions",
  {
    projectId: projectId(),
    target: text("target").notNull(),
    platform: text("platform").notNull(),
    question: text("question").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    answer: text("answer"),
    aiSearchVolume: integer("ai_search_volume"),
    sourceUrls: text("source_urls"),
    firstResponseAt: text("first_response_at"),
    lastResponseAt: text("last_response_at"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.target,
        t.platform,
        t.question,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("ai_mentions", t),
  ],
);

// One AI model's answer to a prompt, per fetch. cited_urls and
// fan_out_queries hold one entry per line.
export const aiResponses = pgTable(
  "ai_responses",
  {
    projectId: projectId(),
    model: text("model").notNull(),
    prompt: text("prompt").notNull(),
    capturedAt: capturedAt(),
    answer: text("answer"),
    citedUrls: text("cited_urls"),
    fanOutQueries: text("fan_out_queries"),
    webSearch: boolean("web_search"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.model, t.prompt, t.capturedAt] }),
    byDate("ai_responses", t),
  ],
);
