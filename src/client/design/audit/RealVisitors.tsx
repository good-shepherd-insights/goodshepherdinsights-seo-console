import { useQuery } from "@tanstack/react-query";
import { QueryState } from "@/client/components/QueryState";
import { cn } from "cn";
import { getAuditSpeedCauses } from "@/serverFunctions/auditReport";
import {
  pagePath,
  plural,
  SPEED_MEASURES,
  TONE_CLASS,
} from "./auditReportFormat";
import { Section } from "./parts";

type Timings = {
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
};

// Google's Core Web Vitals, judged at the 75th percentile of visits.
const MEASURES = SPEED_MEASURES.filter(
  (
    measure,
  ): measure is (typeof SPEED_MEASURES)[number] & {
    field: keyof Timings;
  } => ["lcpMs", "inpMs", "cls"].includes(measure.field),
);
const LIMITS: Record<keyof Timings, [string, string, string]> = {
  lcpMs: ["2.5 s or less", "2.5 to 4 s", "over 4 s"],
  inpMs: ["200 ms or less", "200 to 500 ms", "over 500 ms"],
  cls: ["0.1 or less", "0.1 to 0.25", "over 0.25"],
};

/**
 * How fast pages felt for real Chrome visitors, from the Chrome UX Report data
 * PageSpeed Insights returns with each phone test. Reads stored tests only.
 */
export function RealVisitors({
  auditRef,
  canonicalHost,
}: {
  auditRef: { projectId: string; auditId: string };
  canonicalHost: string;
}) {
  const query = useQuery({
    queryKey: ["audit-speed-causes", auditRef],
    queryFn: () => getAuditSpeedCauses({ data: auditRef }),
  });
  return (
    <Section
      title="Real visitors (last 28 days)"
      note="From Google's Chrome data, for visits on phones."
    >
      <QueryState
        query={query}
        errorFallback="Could not read Google's Chrome data"
      >
        {({ realVisitors }) => (
          <>
            {realVisitors.read === 0 ? (
              <p className="text-muted-foreground">
                This audit was tested before Waypoint read Google&apos;s
                real-visitor data. The next audit shows it.
              </p>
            ) : realVisitors.pages.length > 0 || realVisitors.origin ? (
              <>
                {realVisitors.origin ? (
                  <Row
                    label={`Whole site · ${canonicalHost}`}
                    timings={realVisitors.origin}
                  />
                ) : null}
                {realVisitors.pages.map((page) => (
                  <Row
                    key={page.url}
                    label={pagePath(page.url, canonicalHost)}
                    timings={page}
                  />
                ))}
                <p className="text-sm text-muted-foreground">
                  Each value is what 3 in 4 visits were this fast or faster.
                  {realVisitors.pages.length === 0
                    ? " The tested pages don't have enough Chrome visitors on their own, so Google reports the whole site together."
                    : ""}
                </p>
              </>
            ) : (
              <>
                <div role="status">
                  <p className="font-medium">Not enough visitors yet</p>
                  <p className="text-muted-foreground">
                    Google only publishes real-visitor speed once enough people
                    visit a page in Chrome. Smaller sites often don&apos;t reach
                    that point, and that&apos;s normal.
                  </p>
                </div>
                <dl className="divide-y divide-border">
                  <div className="flex justify-between gap-3 py-2">
                    <dt>The {plural(realVisitors.read, "tested page")}</dt>
                    <dd className="text-muted-foreground">
                      Not enough visitors
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt>Whole site</dt>
                    <dd className="text-muted-foreground">
                      Not enough visitors either
                    </dd>
                  </div>
                </dl>
                <p className="text-sm text-muted-foreground">
                  The lab test is still a good guide to how fast your pages
                  feel. Google&apos;s data is read again with every audit.
                </p>
              </>
            )}
            <details className="text-sm">
              <summary className="cursor-pointer">What counts as good</summary>
              <table className="mt-2 w-full text-left">
                <thead className="text-muted-foreground">
                  <tr>
                    <th className="py-1 font-normal">Measure</th>
                    <th className="py-1 font-normal">Good</th>
                    <th className="py-1 font-normal">Needs work</th>
                    <th className="py-1 font-normal">Poor</th>
                  </tr>
                </thead>
                <tbody>
                  {MEASURES.map((measure) => (
                    <tr key={measure.field} className="border-t border-border">
                      <td className="py-1">{measure.name}</td>
                      {LIMITS[measure.field].map((limit) => (
                        <td key={limit} className="py-1">
                          {limit}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-muted-foreground">
                Google&apos;s thresholds. A page passes when 3 in 4 visits are
                in the good range.
              </p>
            </details>
          </>
        )}
      </QueryState>
    </Section>
  );
}

function Row({ label, timings }: { label: string; timings: Timings }) {
  return (
    <div className="border-t border-border py-2.5 first:border-t-0">
      <p className="font-medium wrap-anywhere">{label}</p>
      <dl className="mt-1 grid grid-cols-3 gap-3 text-sm">
        {MEASURES.map((measure) => {
          const value = timings[measure.field];
          return (
            <div key={measure.field}>
              <dt className="text-muted-foreground">{measure.name}</dt>
              <dd
                className={cn(
                  "tabular-nums",
                  TONE_CLASS[value === null ? "muted" : measure.tone(value)],
                )}
              >
                {value === null ? "Not enough visits" : measure.format(value)}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
