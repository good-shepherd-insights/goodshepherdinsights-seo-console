import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import {
  createGa4DataClient,
  type Ga4RealtimeRequest,
  type Ga4RunReportRequest,
} from "@/server/lib/ga4Client";
import { Ga4ReportError } from "@/server/lib/ga4Errors";
import type { Ga4BuilderReport } from "@/shared/ga4";
import { ga4DateInTimeZone, shiftGa4Date } from "./Ga4Dates";
import {
  normalizeGa4Response,
  type Ga4ReportMetadata,
} from "./Ga4ReportNormalization";
import { mapGa4ReportError } from "./Ga4ReportingService";

const LIVE_ROW_LIMIT = 10;
const REPORT_ROW_LIMIT = 250;

async function connectedClient(projectId: string) {
  const connection = await Ga4ConnectionRepository.getByProjectId(projectId);
  if (!connection) {
    throw new Ga4ReportError(
      "ga4_not_connected",
      "Google Analytics is not connected for this project.",
    );
  }
  const client = createGa4DataClient({
    userId: connection.connectedByUserId,
    ga4AccountId: connection.ga4AccountId,
    propertyId: connection.propertyId,
  });
  return { connection, client };
}

function realtimeRequest(dimension: string): Ga4RealtimeRequest {
  return {
    dimensions: [{ name: dimension }],
    metrics: [{ name: "activeUsers" }],
    minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }],
    limit: String(LIVE_ROW_LIMIT),
    returnPropertyQuota: true,
  };
}

function peopleRows(
  rows: Array<Record<string, string | number | null>>,
  dimension: string,
) {
  return rows.map((row) => ({
    name: String(row[dimension] ?? ""),
    people: typeof row.activeUsers === "number" ? row.activeUsers : 0,
  }));
}

/**
 * People on the site in the last 30 minutes, by page and by device. The
 * Realtime API has no pagePath: pages are their titles (unifiedScreenName).
 */
async function getLiveVisitors(input: { projectId: string }) {
  const { connection, client } = await connectedClient(input.projectId);
  const pagesRequest = realtimeRequest("unifiedScreenName");
  const devicesRequest = realtimeRequest("deviceCategory");
  try {
    const [pages, devices] = await Promise.all([
      client.runRealtimeReport(pagesRequest),
      client.runRealtimeReport(devicesRequest),
    ]);
    return {
      propertyDisplayName: connection.propertyDisplayName,
      minutes: 30,
      pages: peopleRows(
        normalizeGa4Response(pages, pagesRequest).rows,
        "unifiedScreenName",
      ),
      devices: peopleRows(
        normalizeGa4Response(devices, devicesRequest).rows,
        "deviceCategory",
      ),
      readAt: new Date().toISOString(),
      // One person can view several pages, so the page rows can add up to
      // more than the people on the site.
      methodNote:
        "Realtime counts people active in the last 30 minutes, before Google Analytics processes them, so it won't match the standard reports exactly.",
    };
  } catch (error) {
    mapGa4ReportError(error);
  }
}

/** Plain-words warnings for the limits GA4 reports on its own data. */
function reportWarnings(
  metadata: Ga4ReportMetadata,
  rowCount: number,
  totalRowCount: number,
): string[] {
  const warnings: string[] = [];
  if (metadata.sampling.length > 0) {
    warnings.push(
      "Google Analytics sampled this report: it read part of the data and scaled up. Treat the numbers as estimates, or pick fewer days.",
    );
  }
  if (metadata.subjectToThresholding) {
    warnings.push(
      "Google Analytics may have hidden rows with very few people, to protect their privacy. Small numbers can read low or be missing.",
    );
  }
  if (metadata.dataLossFromOtherRow) {
    warnings.push(
      'Google Analytics grouped some values into an "(other)" row because the report had too many different values.',
    );
  }
  if (totalRowCount > rowCount) {
    warnings.push(`Showing the top ${rowCount} of ${totalRowCount} rows.`);
  }
  return warnings;
}

/** "Build a report": the picked metrics split by one dimension, over the last
 *  7, 28 or 90 complete days in the property's time zone. */
async function runBuilderReport(
  input: { projectId: string } & Ga4BuilderReport,
  opts: { now?: Date } = {},
) {
  const { connection, client } = await connectedClient(input.projectId);
  const endDate = shiftGa4Date(
    ga4DateInTimeZone(opts.now ?? new Date(), connection.propertyTimeZone),
    -1,
  );
  const startDate = shiftGa4Date(endDate, -(input.days - 1));
  const byDay = input.splitBy === "date";
  const request: Ga4RunReportRequest = {
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: input.splitBy }],
    metrics: input.metrics.map((name) => ({ name })),
    offset: "0",
    limit: String(REPORT_ROW_LIMIT),
    orderBys: byDay
      ? [{ dimension: { dimensionName: "date" } }]
      : [{ metric: { metricName: input.metrics[0] }, desc: true }],
    keepEmptyRows: false,
    returnPropertyQuota: true,
  };
  try {
    const normalized = normalizeGa4Response(
      await client.runReport(request),
      request,
    );
    const rows = normalized.rows.map((row) => {
      const value = String(row[input.splitBy] ?? "");
      return {
        // GA4's date is YYYYMMDD.
        value: byDay
          ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
          : value,
        metrics: Object.fromEntries(
          input.metrics.map((metric) => [metric, row[metric] ?? null]),
        ),
      };
    });
    return {
      propertyDisplayName: connection.propertyDisplayName,
      propertyTimeZone: connection.propertyTimeZone,
      dateRange: { startDate, endDate },
      splitBy: input.splitBy,
      metrics: input.metrics,
      rows,
      totalRowCount: normalized.totalRowCount,
      warnings: reportWarnings(
        normalized.reportMetadata,
        rows.length,
        normalized.totalRowCount,
      ),
    };
  } catch (error) {
    mapGa4ReportError(error);
  }
}

export const Ga4VisitorsService = { getLiveVisitors, runBuilderReport };
export type Ga4LiveVisitors = Awaited<ReturnType<typeof getLiveVisitors>>;
export type Ga4BuilderResult = Awaited<ReturnType<typeof runBuilderReport>>;
