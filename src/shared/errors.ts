/**
 * Centralized error catalog.
 *
 * Every user-facing error message lives here. Server code imports the needed
 * error def and uses AppError(code, message) so text can be changed in one place.
 *
 * Rules:
 * - Codes are stable identifiers (never change after ship)
 * - Messages name the actual thing that failed, in plain language
 * - No provider names, no env vars, no jargon, no ALL CAPS
 * - If the user can't fix it themselves, include ${ERROR_SUPPORT_EMAIL}
 */

import type { ErrorCode } from "@/shared/error-codes";
import { ERROR_SUPPORT_EMAIL } from "./branding";
interface ErrorDef {
  code: ErrorCode;
  message: string;
}

// ── Billing ──────────────────────────────────────────────────────────────────

export const paymentRequired: ErrorDef = {
  code: "PAYMENT_REQUIRED",
  message:
    "This feature needs a paid plan. Go to Billing to upgrade and unlock it.",
};

export const authConfigMissing: ErrorDef = {
  code: "AUTH_CONFIG_MISSING",
  message: `Sign-in isn't set up right now. Email ${ERROR_SUPPORT_EMAIL} and we'll get it working.`,
};

// ── Validation ───────────────────────────────────────────────────────────────

export const domainRequired: ErrorDef = {
  code: "VALIDATION_ERROR",
  message: "Enter a domain to scan — like example.com.",
};

export const domainInvalid: ErrorDef = {
  code: "VALIDATION_ERROR",
  message: "That domain doesn't look right. Try something like example.com.",
};

export const urlInvalid: ErrorDef = {
  code: "VALIDATION_ERROR",
  message:
    "That link doesn't look right. Try a full URL like https://example.com/page.",
};

export const rankTrackerDuplicate = (hasLocationName: boolean): ErrorDef => ({
  code: "VALIDATION_ERROR",
  message: hasLocationName
    ? "This domain + city + language combination is already being tracked"
    : "This domain + country + language combination is already being tracked",
});

export const rankKeywordCostApproval = (detail: string): ErrorDef => ({
  code: "VALIDATION_ERROR",
  message: detail,
});

export const jsonRequired: ErrorDef = {
  code: "VALIDATION_ERROR",
  message: "Something got mixed up with that request. Please try again.",
};

// ── Not found ────────────────────────────────────────────────────────────────

export const auditNotFound: ErrorDef = {
  code: "NOT_FOUND",
  message:
    "We couldn't find that audit in this project. It may have been deleted.",
};

export const rankConfigNotFound: ErrorDef = {
  code: "NOT_FOUND",
  message:
    "Rank tracking isn't set up for this project yet. Add keywords to get started.",
};

export const notFound: ErrorDef = {
  code: "NOT_FOUND",
  message: "We couldn't find that. It may have been moved or deleted.",
};

// ── Auth ─────────────────────────────────────────────────────────────────────

export const unauthenticated: ErrorDef = {
  code: "UNAUTHENTICATED",
  message: "Your session expired. Sign back in to continue.",
};

// ── Audit ────────────────────────────────────────────────────────────────────

export const auditAlreadyRunning: ErrorDef = {
  code: "AUDIT_ALREADY_RUNNING",
  message:
    "An audit is already running on this project. Wait for it to finish or stop it first.",
};

export const auditCapacityReached: ErrorDef = {
  code: "AUDIT_CAPACITY_REACHED",
  message: "We're running at full capacity. Try again in a few minutes.",
};

export const auditPageLimitExceeded: ErrorDef = {
  code: "AUDIT_PAGE_LIMIT_EXCEEDED",
  message:
    "This audit would scan more pages than your plan allows. Upgrade to cover the whole site.",
};

// ── Upstream / service ───────────────────────────────────────────────────────

export const serviceUnavailable: ErrorDef = {
  code: "UPSTREAM_UNAVAILABLE",
  message: "We're having a moment. Please try again in a minute.",
};

export const rateLimited: ErrorDef = {
  code: "RATE_LIMITED",
  message: "You're moving fast. Slow down a moment and try again.",
};

// ── Crawl ────────────────────────────────────────────────────────────────────

export const crawlTargetBlocked: ErrorDef = {
  code: "CRAWL_TARGET_BLOCKED",
  message: "This site won't let us scan it. Try a different site.",
};

// ── Rendering ────────────────────────────────────────────────────────────────

export const renderInvalidTarget: ErrorDef = {
  code: "INTERNAL_ERROR",
  message: "We couldn't process that page. Please try again.",
};

export const renderEmptyResponse: ErrorDef = {
  code: "INTERNAL_ERROR",
  message:
    "That page came back blank. It may be blocking us — try a different URL.",
};

export const renderFailed: ErrorDef = {
  code: "INTERNAL_ERROR",
  message: `We couldn't load that page. Please try again — email ${ERROR_SUPPORT_EMAIL} if it keeps happening.`,
};

// ── Rank tracking ────────────────────────────────────────────────────────────

export const rankNoKeywords: ErrorDef = {
  code: "INTERNAL_ERROR",
  message: "Add at least one keyword to start tracking your rankings.",
};

// ── Project ──────────────────────────────────────────────────────────────────

export const projectArchiveOnly: ErrorDef = {
  code: "CONFLICT",
  message:
    "You need at least one project. Create a new one before archiving this.",
};

export const projectStopAudit: ErrorDef = {
  code: "CONFLICT",
  message: `We couldn't stop that audit. Refresh and try again — email ${ERROR_SUPPORT_EMAIL} if it keeps happening.`,
};

export const projectDefault: ErrorDef = {
  code: "CONFLICT",
  message: "We couldn't save that change. Please try again.",
};

// ── Permission ───────────────────────────────────────────────────────────────

export const forbidden: ErrorDef = {
  code: "FORBIDDEN",
  message: "Only the project owner can do that. Ask them to make the change.",
};

// ── Stub ─────────────────────────────────────────────────────────────────────
