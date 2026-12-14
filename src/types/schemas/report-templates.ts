import type { ReportBlock } from "@/shared/report-blocks";

// Shared vocabulary for report templates. The caps are enforced in
// ReportTemplateService with actionable copy; Zod at each boundary validates
// shape only.

/**
 * Small on purpose: the list is read by agents inside the project-context
 * digest, and a long menu of near-identical formats makes the choice worse.
 */
export const REPORT_TEMPLATE_MAX_PER_PROJECT = 10;
export const REPORT_TEMPLATE_MAX_NAME_CHARS = 80;
export const REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS = 200;
/** A brief, not a document. Ten at the cap is the 30 KB list_report_templates worst case. */
export const REPORT_TEMPLATE_MAX_INSTRUCTIONS_CHARS = 3_000;

/** Whose brand the report shows. */
export const REPORT_TEMPLATE_BRANDING = {
  waypoint: "Waypoint only",
  client: "Client logo and color on the cover",
} as const;
export type ReportTemplateBranding = keyof typeof REPORT_TEMPLATE_BRANDING;

/** When Waypoint makes a report from the template by itself. */
export const REPORT_TEMPLATE_SCHEDULE = {
  manual: "Only when I ask",
  monthly: "Every month, after the rank check",
} as const;
export type ReportTemplateSchedule = keyof typeof REPORT_TEMPLATE_SCHEDULE;

/** A stored template. A plain type, as ReportMetadata: rows come from the repository's own column selection. */
export type ReportTemplate = {
  id: string;
  projectId: string;
  name: string;
  description: string;
  instructions: string;
  /** The ordered block list. */
  blocks: ReportBlock[];
  branding: ReportTemplateBranding;
  schedule: ReportTemplateSchedule;
  createdBy: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};
