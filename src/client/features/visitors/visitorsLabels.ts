import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import type { GA4_BUILDER_METRICS, GA4_BUILDER_SPLITS } from "@/shared/ga4";

type Metric = (typeof GA4_BUILDER_METRICS)[number];
type Split = (typeof GA4_BUILDER_SPLITS)[number];

export const METRIC_LABELS: Record<Metric, { label: string; detail: string }> =
  {
    totalUsers: { label: "Visitors", detail: "Different people who came" },
    sessions: { label: "Visits", detail: "Each time someone came" },
    engagedSessions: {
      label: "Engaged visits",
      detail: "Stayed, clicked or read on",
    },
    keyEvents: {
      label: "Key events",
      detail: "Calls, forms and other goals (conversions)",
    },
    screenPageViews: { label: "Page views", detail: "Every page opened" },
  };

/** The button label, and the word for one row. */
export const SPLIT_LABELS: Record<Split, { label: string; row: string }> = {
  date: { label: "Day", row: "day" },
  pagePath: { label: "Page", row: "page" },
  sessionDefaultChannelGroup: {
    label: "Traffic source",
    row: "traffic source",
  },
  deviceCategory: { label: "Device", row: "device" },
  city: { label: "City", row: "city" },
};

const DEVICE_LABELS: Record<string, string> = {
  mobile: "Phone",
  desktop: "Computer",
  tablet: "Tablet",
  "smart tv": "TV",
};

export function deviceLabel(value: string): string {
  return DEVICE_LABELS[value] ?? value;
}

/** A lost or revoked connection reaches the client as FORBIDDEN. */
export function ga4ErrorMessage(error: unknown): string {
  return getErrorCode(error) === "FORBIDDEN"
    ? "Google Analytics can't be read with this connection. Use Change, at the top of the page, to reconnect it."
    : getStandardErrorMessage(error, "Couldn't read Google Analytics.");
}
