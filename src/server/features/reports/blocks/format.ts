// Number and date words shared by the report blocks. Dates are UTC so a
// report reads the same wherever it is opened.

export const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "";

export const fullDay = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

export const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export const num = (value: number, digits = 0) =>
  value.toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });

/** 18,900 → 18.9K; small numbers stay whole. */
export const compact = (value: number) =>
  Math.abs(value) >= 10_000
    ? value.toLocaleString("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      })
    : num(value);

export const pct = (value: number, digits = 1) =>
  `${num(value * 100, digits)}%`;

export const pathOf = (url: string) => {
  try {
    const parsed = new URL(url);
    return parsed.pathname || "/";
  } catch {
    return url;
  }
};

export const hostOf = (value: string) => {
  try {
    return new URL(value.includes("://") ? value : `https://${value}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return value.toLowerCase().replace(/^www\./, "");
  }
};

/** Days between two ISO dates, rounded down. */
export const daysBetween = (from: string, to: string) =>
  Math.floor((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const average = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
